import uuid

from sqlalchemy import insert
from sqlalchemy.orm import Session

from ..models import Notification


def queue_changes(
    db: Session,
    members: list[dict],
    before: dict[str, str],
    cells: list[dict],
    actor: str,
    before_priority: dict[str, bool] | None = None,
) -> None:
    """Queues one Slack DM per cell whose task or priority really changed.

    Called inside the same transaction as the edit, so nothing is queued for a write
    that rolls back, and nothing is sent until after commit. Repeated cell keys in a
    paste resolve to their final value only.
    """
    before_priority = before_priority or {}
    final: dict[str, dict] = {}
    for cell in cells:
        key = f"{cell['memberId']}:{cell['day']}"
        final[key] = {**final.get(key, {}), **cell}
    for key, cell in final.items():
        old = before.get(key) or ""
        old_priority = bool(before_priority.get(key))
        new_priority = cell["priority"] if cell.get("priority") is not None else old_priority
        if old == cell["value"] and old_priority == new_priority:
            continue
        member = next(m for m in members if m["id"] == cell["memberId"])
        db.execute(
            insert(Notification).values(
                id=str(uuid.uuid4()),
                member_id=member["id"],
                email=member["email"].strip().lower(),
                day=cell["day"],
                old_value=old,
                new_value=cell["value"],
                actor=actor,
                old_priority=int(old_priority),
                new_priority=int(new_priority),
            )
        )
