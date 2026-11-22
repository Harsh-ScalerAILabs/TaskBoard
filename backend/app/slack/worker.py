"""Delivers queued task-change DMs, one at a time, outside any request."""

import asyncio
import logging
import re
import time
from collections.abc import Callable

from anyio import to_thread
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from ..models import Notification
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


def deliver_next(
    sessions: sessionmaker[Session], send: Callable[[dict], str], now: int | None = None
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


def start_slack_worker(sessions: sessionmaker[Session], token: str) -> Callable[[], None]:
    """Runs delivery in the background; returns a function that stops it."""
    if not token:
        return lambda: None
    send = slack_client(token)

    async def run() -> None:
        await asyncio.sleep(1)
        while True:
            try:
                worked = await to_thread.run_sync(deliver_next, sessions, send)
            except Exception:
                logger.error("Slack notification worker could not update its queue.")
                worked = False
            await asyncio.sleep(1.5 if worked else 10)

    task = asyncio.get_running_loop().create_task(run())
    return task.cancel
