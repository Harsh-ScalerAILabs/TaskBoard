"""Sends one task-change DM through Slack's Web API."""

import json
import math
import re
from collections.abc import Callable
from datetime import date
from typing import Any, Protocol
from urllib.parse import urlencode

import httpx


class SlackError(Exception):
    def __init__(self, code: str, retry_after: int = 0):
        super().__init__(code)
        self.code = code
        # Milliseconds Slack asked us to wait before trying again.
        self.retry_after = retry_after


class Response(Protocol):
    status_code: int
    headers: Any

    def json(self) -> Any: ...


# (method, url, headers, body) -> response. Tests pass a fake in place of HTTP.
Fetcher = Callable[[str, str, dict, str | None], Response]


def http_fetch(method: str, url: str, headers: dict, body: str | None) -> Response:
    return httpx.request(method, url, headers=headers, content=body, timeout=10)


def escape(text: str) -> str:
    """Slack mrkdwn treats &, < and > as control characters."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def long_date(day: str) -> str:
    try:
        return date.fromisoformat(day).strftime("%A, %-d %B %Y")
    except ValueError:
        return day


def message_text(notification: dict) -> str:
    """Plain summary: the notification preview and the fallback for clients without blocks."""
    now = notification["newValue"] or "Unassigned"
    return f"Your task for {long_date(notification['day'])} changed: {now}"


def message_blocks(notification: dict, link: str = "") -> list[dict]:
    """A small card: the date as the headline, the new task highlighted, the old one below.

    Deliberately leaves out who made the change, priority and any ids.
    """
    before = notification["oldValue"]
    now = notification["newValue"]
    current = f">*{escape(now)}*" if now else ">_Nothing assigned for this day_"
    previous = f"Previously  ~{escape(before)}~" if before else "Previously  _nothing assigned_"
    blocks: list[dict] = [
        {"type": "divider"},
        {
            "type": "header",
            "text": {
                "type": "plain_text",
                "text": f":spiral_calendar_pad:  {long_date(notification['day'])}",
                "emoji": True,
            },
        },
        {"type": "section", "text": {"type": "mrkdwn", "text": "Your task has been updated"}},
        {"type": "section", "text": {"type": "mrkdwn", "text": current}},
        {"type": "context", "elements": [{"type": "mrkdwn", "text": previous}]},
    ]
    if link:
        blocks += [
            {"type": "divider"},
            {
                "type": "context",
                "elements": [{"type": "mrkdwn", "text": f":link:  <{link}|Open TaskBoard>"}],
            },
        ]
    return blocks


def slack_client(
    token: str, fetcher: Fetcher = http_fetch, link: str = ""
) -> Callable[[dict], str]:
    def call(method: str, params: dict) -> dict:
        lookup = method == "users.lookupByEmail"
        url = f"https://slack.com/api/{method}" + (f"?{urlencode(params)}" if lookup else "")
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=utf-8",
        }
        try:
            response = fetcher(
                "GET" if lookup else "POST",
                url,
                headers,
                None if lookup else json.dumps(params, separators=(",", ":")),
            )
        except Exception:
            raise SlackError("network_error") from None
        if response.status_code == 429:
            try:
                wait = float(response.headers.get("retry-after"))
            except (TypeError, ValueError):
                wait = 0.0
            if math.isnan(wait):
                wait = 0.0
            raise SlackError("ratelimited", int(max(1, wait or 60) * 1000))
        if not 200 <= response.status_code < 300:
            raise SlackError("slack_http_error")
        try:
            data = response.json()
        except ValueError:
            raise SlackError("invalid_slack_response") from None
        if not data.get("ok"):
            error = data.get("error")
            raise SlackError(
                error
                if isinstance(error, str) and re.fullmatch(r"[a-z_]+", error)
                else "slack_error"
            )
        return data

    def send(notification: dict) -> str:
        result = call("users.lookupByEmail", {"email": notification["email"]})
        user = result.get("user") or {}
        if not user.get("id") or user.get("deleted") or user.get("is_bot"):
            raise SlackError("users_not_found")
        dm = call("conversations.open", {"users": user["id"]})
        channel = (dm.get("channel") or {}).get("id")
        if not channel:
            raise SlackError("invalid_slack_response")
        sent = call(
            "chat.postMessage",
            {
                "channel": channel,
                "text": message_text(notification),
                "blocks": message_blocks(notification, link),
                "unfurl_links": False,
                "unfurl_media": False,
            },
        )
        return sent.get("ts") or ""

    return send
