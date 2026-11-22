"""Sends one task-change DM through Slack's Web API."""

import json
import math
import re
from collections.abc import Callable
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


def message_text(notification: dict) -> str:
    was = (
        f" (was {'Yes' if notification['oldPriority'] else 'No'})"
        if notification["oldPriority"] != notification["newPriority"]
        else ""
    )
    priority = "Yes — HIGH PRIORITY" if notification["newPriority"] else "No"
    return (
        f"Your task for {notification['day']} changed.\n\n"
        f"Before: {notification['oldValue'] or 'Unassigned'}\n"
        f"Now: {notification['newValue'] or 'Unassigned'}\n"
        f"Priority: {priority}{was}\n\n"
        f"Updated by {notification['actor']}\n"
        f"Update ID: {notification['id']}"
    )


def slack_client(token: str, fetcher: Fetcher = http_fetch) -> Callable[[dict], str]:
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
                "mrkdwn": False,
                "parse": "none",
                "unfurl_links": False,
                "unfurl_media": False,
            },
        )
        return sent.get("ts") or ""

    return send
