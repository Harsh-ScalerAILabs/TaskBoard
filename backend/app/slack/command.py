"""`/taskboard` in Slack: replies privately with the requester's tasks for a day.

It runs over Socket Mode (an outbound websocket), so it needs no public URL. Slack must get an
acknowledgement within three seconds; the handler acknowledges first, then looks the tasks up
and answers through the command's response URL as an ephemeral message only the requester sees.
"""

import logging
import re
from collections.abc import Callable
from datetime import date, datetime, timedelta

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..models import Assignment, Member, Team
from .client import escape, long_date

logger = logging.getLogger(__name__)

LEAVE = re.compile(r"(?:^|[^\w])leave(?=$|[^\w])", re.IGNORECASE)
USAGE = "Try `/taskboard`, `/taskboard tomorrow` or `/taskboard 2026-11-30`."
NOT_ENABLED = "TaskBoard isn't enabled for you yet."


def parse_day(text: str, today: date) -> date:
    """The day a command asks about: empty or "today", "tomorrow", "yesterday" or YYYY-MM-DD."""
    word = " ".join(text.split()).lower()
    if word in ("", "today"):
        return today
    if word == "tomorrow":
        return today + timedelta(days=1)
    if word == "yesterday":
        return today - timedelta(days=1)
    try:
        return date.fromisoformat(word)
    except ValueError:
        raise ValueError(word) from None


def task_rows(db: Session, email: str, day: str) -> list[dict]:
    """The person's cell for `day` in every category they appear in (copies included)."""
    rows = db.execute(
        select(Member.id, Team.section, Assignment.value)
        .join(Team, Team.id == Member.team_id)
        .outerjoin(Assignment, (Assignment.member_id == Member.id) & (Assignment.day == day))
        .where(Member.email != "")
        .where(Member.email.ilike(email))
        .order_by(Team.section, Member.id)
    )
    return [{"section": r.section, "value": r.value or ""} for r in rows]


def reply_blocks(day: str, rows: list[dict] | None, link: str = "") -> list[dict]:
    """The private reply, in the same style as the task-change DM: the date as the headline,
    then each category's tasks highlighted. No actor, priority or ids."""
    blocks: list[dict] = [
        {"type": "divider"},
        {
            "type": "header",
            "text": {
                "type": "plain_text",
                "text": f":spiral_calendar_pad:  {long_date(day)}",
                "emoji": True,
            },
        },
    ]
    if not rows:
        blocks.append(
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": "You're not on the TaskBoard sheet yet."},
            }
        )
    else:
        blocks.append(
            {"type": "section", "text": {"type": "mrkdwn", "text": "Your tasks for this day"}}
        )
        for row in rows:
            value = row["value"].strip()
            if not value:
                text = ">_Nothing assigned_"
            elif LEAVE.search(value):
                text = f">:palm_tree:  *{escape(value)}*"
            else:
                text = f">*{escape(value)}*"
            if len(rows) > 1:
                text = f"{escape(row['section'])}\n{text}"
            blocks.append({"type": "section", "text": {"type": "mrkdwn", "text": text}})
    if link:
        blocks += [
            {"type": "divider"},
            {
                "type": "context",
                "elements": [{"type": "mrkdwn", "text": f":link:  <{link}|Open TaskBoard>"}],
            },
        ]
    return blocks


def answer(
    text: str,
    email: str | None,
    allowed: frozenset[str] | None,
    find_rows: Callable[[str, str], list[dict]],
    link: str,
    today: date,
) -> dict:
    """The ephemeral response for one command. Pure apart from `find_rows`."""
    if not email or (allowed is not None and email.strip().lower() not in allowed):
        return {"response_type": "ephemeral", "text": NOT_ENABLED}
    try:
        day = parse_day(text, today).isoformat()
    except ValueError:
        return {"response_type": "ephemeral", "text": f"I didn't understand that date. {USAGE}"}
    rows = find_rows(email.strip().lower(), day)
    summary = (
        "; ".join(f"{r['section']}: {r['value'] or 'Nothing assigned'}" for r in rows)
        if rows
        else "You're not on the TaskBoard sheet yet."
    )
    return {
        "response_type": "ephemeral",
        "text": f"Your tasks for {long_date(day)}: {summary}",
        "blocks": reply_blocks(day, rows, link),
    }


def start_slack_commands(
    sessions: sessionmaker[Session],
    app_token: str,
    bot_token: str,
    allowed: frozenset[str] | None,
    link: str,
    client_factory: Callable | None = None,
) -> Callable[[], None]:
    """Connects to Slack over Socket Mode; returns a function that disconnects.

    Does nothing without both tokens. `client_factory` lets tests inject a fake client.
    """
    if not (app_token and bot_token):
        return lambda: None
    from slack_sdk import WebClient
    from slack_sdk.socket_mode import SocketModeClient
    from slack_sdk.socket_mode.response import SocketModeResponse

    make = client_factory or (
        lambda: SocketModeClient(app_token=app_token, web_client=WebClient(token=bot_token))
    )
    client = make()

    def requester_email(user_id: str) -> str | None:
        try:
            profile = client.web_client.users_info(user=user_id)["user"]["profile"]
        except Exception:
            logger.warning("Slack command: could not look up the requesting user.")
            return None
        return profile.get("email")

    def find_rows(email: str, day: str) -> list[dict]:
        with sessions() as db:
            return task_rows(db, email, day)

    def current_link() -> str:
        from ..services.settings import read

        with sessions() as db:
            return link if read(db)["slackLink"] else ""

    def on_request(socket, request) -> None:
        if request.type != "slash_commands":
            return
        # Acknowledge at once: Slack shows an error if this takes more than three seconds.
        socket.send_socket_mode_response(SocketModeResponse(envelope_id=request.envelope_id))
        payload = request.payload or {}
        try:
            body = answer(
                payload.get("text", ""),
                requester_email(payload.get("user_id", "")),
                allowed,
                find_rows,
                current_link(),
                datetime.now().date(),
            )
        except Exception:
            logger.exception("Slack command failed")
            body = {"response_type": "ephemeral", "text": "Something went wrong. Try again."}
        url = payload.get("response_url", "")
        if url.startswith("https://hooks.slack.com/"):
            try:
                httpx.post(url, json=body, timeout=10)
            except httpx.HTTPError:
                logger.warning("Slack command: could not send the reply.")

    client.socket_mode_request_listeners.append(on_request)
    client.connect()

    def stop() -> None:
        try:
            client.close()
        except Exception:
            pass

    return stop
