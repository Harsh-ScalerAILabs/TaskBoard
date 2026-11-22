"""The Slack delivery queue as admins see it."""

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..config import get_settings
from ..middleware.errors import fail
from ..models import Member, Meta, Notification
from ..schemas import Body


def summary(db: Session) -> dict:
    counts = db.execute(
        select(Notification.status, func.count().label("count"))
        .group_by(Notification.status)
        .order_by(Notification.status)
    )
    missing = db.scalar(
        select(func.count()).select_from(Member).where(func.trim(Member.email) == "")
    )
    items = db.execute(
        select(
            Notification.id,
            Notification.day,
            Notification.email,
            Notification.status,
            Notification.error,
            Notification.created,
            Member.name,
        )
        .join(Member, Member.id == Notification.member_id)
        .order_by(Notification.seq.desc())
        .limit(100)
    )
    return {
        "configured": get_settings().slack_ready,
        "counts": [dict(row._mapping) for row in counts],
        "missingEmails": missing,
        "items": [dict(row._mapping) for row in items],
    }


def retry(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    db.info["slack_queued"] = True
    item = (
        db.execute(
            select(Notification.id, Notification.member_id).where(
                Notification.id == body["id"], Notification.status.in_(("blocked", "failed"))
            )
        ).first()
        if isinstance(body.get("id"), str)
        else None
    )
    if not item:
        raise fail(400, "Only blocked or failed messages can be retried")
    # The person's current email is used, so fixing a missing email and retrying works.
    email = db.scalar(select(Member.email).where(Member.id == item.member_id))
    db.execute(
        update(Notification)
        .where(Notification.id == item.id)
        .values(
            status="pending", attempts=0, next_attempt=0, error=None, email=email.strip().lower()
        )
    )


# ---- "Wait for my command": task-change messages are held until an admin sends or ignores them.
HOLD_KEY = "slackHoldForCommand"


def holding(db: Session) -> bool:
    """True when admins chose to send Slack messages only on command."""
    return bool(db.scalar(select(Meta.value).where(Meta.key == HOLD_KEY)))


def slack_mode(db: Session) -> dict:
    held = db.scalar(
        select(func.count()).select_from(Notification).where(Notification.status == "held")
    )
    return {"slackMode": "command" if holding(db) else "immediate", "slackHeld": held or 0}


def set_mode(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    mode = body.get("mode")
    if mode not in ("immediate", "command"):
        raise fail(400, "Choose immediate or command")
    value = int(mode == "command")
    if db.scalar(select(Meta.key).where(Meta.key == HOLD_KEY)) is None:
        db.execute(insert(Meta).values(key=HOLD_KEY, value=value))
    else:
        db.execute(update(Meta).where(Meta.key == HOLD_KEY).values(value=value))


def held(db: Session) -> dict:
    rows = db.execute(
        select(
            Notification.id,
            Notification.day,
            Notification.email,
            Notification.old_value.label("oldValue"),
            Notification.new_value.label("newValue"),
            Notification.created,
            Member.name,
        )
        .join(Member, Member.id == Notification.member_id)
        .where(Notification.status == "held")
        .order_by(Notification.seq)
    )
    return {"items": [dict(row._mapping) for row in rows]}


def release(db: Session, account: Account, body: Body) -> None:
    """Sends (queues for immediate delivery) or ignores held messages: all, or the given ids."""
    require_admin(account)
    action = body.get("action")
    if action not in ("send", "ignore"):
        raise fail(400, "Choose send or ignore")
    ids = body.get("ids")
    if ids is not None and (
        not isinstance(ids, list) or not all(isinstance(i, str) for i in ids) or len(ids) > 5000
    ):
        raise fail(400, "Invalid message list")
    target = update(Notification).where(Notification.status == "held")
    if ids is not None:
        target = target.where(Notification.id.in_(ids))
    if action == "send":
        db.execute(target.values(status="pending", next_attempt=0, attempts=0))
        db.info["slack_queued"] = True
    else:
        db.execute(target.values(status="ignored", error="ignored_by_admin"))
