"""Delivers queued task-change DMs, one at a time, outside any request."""

import asyncio
import logging
import re
import time
from collections.abc import Callable
from datetime import datetime

from anyio import to_thread
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from ..models import Notification
from ..services.settings import in_working_hours
from .client import SlackError, slack_client

logger = logging.getLogger(__name__)

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
# Errors no retry can fix; the admin sees them as blocked and can retry after fixing the cause.
BLOCKED = {
    "users_not_found",
    "missing_scope",
    "invalid_auth",
    "token_revoked",
    "account_inactive",
    "not_authed",
    "cannot_dm_bot",
}
LEASE_MS = 60000
# Idle re-check; new messages wake the worker at once through wake().
IDLE_SECONDS = 10

_wake: asyncio.Event | None = None
_loop: asyncio.AbstractEventLoop | None = None


def wake() -> None:
    """Deliver new messages now. Safe to call from any thread; a no-op when not running."""
    if _wake is not None and _loop is not None and not _loop.is_closed():
        _loop.call_soon_threadsafe(_wake.set)


def deliver_next(
    sessions: sessionmaker[Session],
    send: Callable[[dict], str],
    now: int | None = None,
    allowed: frozenset[str] | None = None,
) -> bool:
    """Sends the oldest due message; False when nothing is due.

    The claim is a lease: a crashed sender's message becomes due again when the lease
    expires. SKIP LOCKED lets several servers share the queue without claiming the same
    row. Slack itself does not offer exactly-once delivery.
    """
    now = int(time.time() * 1000) if now is None else now
    due = (
        select(Notification.id)
        .where(
            or_(Notification.status == "pending", Notification.status == "sending"),
            Notification.next_attempt <= now,
        )
        .order_by(Notification.seq)
        .limit(1)
        .with_for_update(skip_locked=True)
        .scalar_subquery()
    )
    with sessions.begin() as db:
        job = db.execute(
            update(Notification)
            .where(Notification.id == due)
            .values(
                status="sending",
                next_attempt=now + LEASE_MS,
                attempts=Notification.attempts + 1,
            )
            .returning(
                Notification.id,
                Notification.email,
                Notification.day,
                Notification.old_value.label("oldValue"),
                Notification.new_value.label("newValue"),
                Notification.actor,
                Notification.attempts,
                Notification.old_priority.label("oldPriority"),
                Notification.new_priority.label("newPriority"),
            )
        ).first()
    if job is None:
        return False
    job = dict(job._mapping)

    def finish(**values) -> None:
        with sessions.begin() as db:
            db.execute(update(Notification).where(Notification.id == job["id"]).values(**values))

    if not EMAIL.fullmatch(job["email"]):
        finish(status="blocked", error="missing_email")
        return True
    # Recipient allowlist: anyone not on it is never messaged or looked up in Slack.
    if allowed is not None and job["email"].strip().lower() not in allowed:
        finish(status="blocked", error="recipient_not_allowed")
        return True
    try:
        ts = send(job)
    except Exception as error:
        code = error.code if isinstance(error, SlackError) else getattr(error, "code", None)
        code = code or "delivery_error"
        retry_after = getattr(error, "retry_after", 0) or 0
        status = "blocked" if code in BLOCKED else "failed" if job["attempts"] >= 8 else "pending"
        delay = max(retry_after, min(3600000, 15000 * 2 ** min(job["attempts"], 8)))
        finish(status=status, error=code, next_attempt=now + delay)
        return True
    finish(status="sent", slack_ts=ts, error=None)
    return True


def start_slack_worker(
    sessions: sessionmaker[Session],
    token: str,
    allowed: frozenset[str] | None = None,
    link: str = "",
) -> Callable[[], None]:
    """Runs delivery in the background; returns a function that stops it."""
    if not token:
        return lambda: None

    def prefs() -> dict:
        from ..services.settings import read

        with sessions() as db:
            return read(db)

    global _wake, _loop
    _wake, _loop = asyncio.Event(), asyncio.get_running_loop()
    event = _wake

    async def run() -> None:
        while True:
            event.clear()
            try:
                settings = await to_thread.run_sync(prefs)
                # Quiet hours: messages wait and go out when the working window opens.
                if not in_working_hours(settings, datetime.now()):
                    try:
                        await asyncio.wait_for(event.wait(), 60)
                    except TimeoutError:
                        pass
                    continue
                send = slack_client(token, link=link if settings["slackLink"] else "")
                worked = await to_thread.run_sync(deliver_next, sessions, send, None, allowed)
            except Exception:
                logger.error("Slack notification worker could not update its queue.")
                worked = False
            if worked:
                # Keep going straight away while there is work (Slack rate limits still apply
                # through each message's next_attempt).
                continue
            try:
                await asyncio.wait_for(event.wait(), IDLE_SECONDS)
            except TimeoutError:
                pass

    task = _loop.create_task(run())

    def stop() -> None:
        global _wake, _loop
        task.cancel()
        _wake = _loop = None

    return stop
