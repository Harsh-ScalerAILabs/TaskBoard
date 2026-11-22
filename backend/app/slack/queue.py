import uuid
from datetime import date, timedelta

from sqlalchemy import insert
from sqlalchemy.orm import Session

from ..models import Notification


def same_task(a: str, b: str) -> bool:
    """Equal ignoring capitalisation and extra spaces ("crazyyyy" == " Crazyyyy ")."""
    return " ".join(a.split()).casefold() == " ".join(b.split()).casefold()


def day_before(day: str) -> str:
    return (date.fromisoformat(day) - timedelta(days=1)).isoformat()


def queue_changes(
    db: Session,
    members: list[dict],
    before: dict[str, str],
    cells: list[dict],
    actor: str,
    before_priority: dict[str, bool] | None = None,
    hold: bool = False,
    notify_cleared: bool = True,
    notify_priority_only: bool = True,
) -> None:
    """Queues one Slack DM per cell whose task or priority really changed.

    Called inside the same transaction as the edit, so nothing is queued for a write
    that rolls back, and nothing is sent until after commit. Repeated cell keys in a
    paste resolve to their final value only.

    A task that just continues the person's task from the previous day is not news, so
    it sends nothing. "Previous day" is read after this save, so a fill across several
    days only notifies for the first day of the run.
    """
    before_priority = before_priority or {}
    final: dict[str, dict] = {}
    for cell in cells:
        key = f"{cell['memberId']}:{cell['day']}"
        final[key] = {**final.get(key, {}), **cell}
    after = {**before, **{key: cell["value"] for key, cell in final.items()}}
    for key, cell in final.items():
        old = before.get(key) or ""
        old_priority = bool(before_priority.get(key))
        new_priority = cell["priority"] if cell.get("priority") is not None else old_priority
        if old == cell["value"] and old_priority == new_priority:
            continue
        # Workspace settings: skip cleared tasks and star-only changes when turned off.
        if not notify_cleared and old and not cell["value"].strip():
            continue
        if not notify_priority_only and old == cell["value"]:
            continue
        previous = after.get(f"{cell['memberId']}:{day_before(cell['day'])}") or ""
        if cell["value"].strip() and same_task(cell["value"], previous):
            continue
        member = next(m for m in members if m["id"] == cell["memberId"])
        # Held messages wait for an admin's send/ignore; pending ones are delivered now.
        if not hold:
            db.info["slack_queued"] = True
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
                status="held" if hold else "pending",
            )
        )
