"""The Slack delivery queue as admins see it."""

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..config import get_settings
from ..middleware.errors import fail
from ..models import Member, Notification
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
