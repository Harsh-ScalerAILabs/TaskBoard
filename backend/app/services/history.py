"""A cell's edit history, read from the audit log (every saved cell edit is recorded there)."""

import json

from sqlalchemy import text
from sqlalchemy.orm import Session

from ..middleware.errors import fail
from ..utils.values import is_int, valid_day

EDITS = text(
    """
    SELECT a.id, a.created, a.details, u.name AS actor
    FROM audit a LEFT JOIN users u ON u.id = a.actor
    WHERE a.action = '/api/cells'
      AND a.details IS JSON OBJECT
      AND a.details::jsonb -> 'cells' @> CAST(:needle AS jsonb)
    ORDER BY a.id
    """
)


def cell_history(db: Session, member_id, day) -> dict:
    """Edits to one cell, newest first: what it held before and after, who, and when."""
    if not is_int(member_id) or not isinstance(day, str) or not valid_day(day):
        raise fail(400, "Choose a cell")
    needle = json.dumps([{"memberId": member_id, "day": day}])
    edits: list[dict] = []
    previous: str | None = None
    previous_priority = False
    for row in db.execute(EDITS, {"needle": needle}).mappings():
        cells = json.loads(row["details"]).get("cells") or []
        # A paste can list the same cell more than once; the last value is what was saved.
        cell = [c for c in cells if c.get("memberId") == member_id and c.get("day") == day][-1]
        value = cell.get("value") if isinstance(cell.get("value"), str) else ""
        priority = cell.get("priority")
        priority = previous_priority if priority is None else bool(priority)
        if value == previous and priority == previous_priority:
            continue
        edits.append(
            {
                "id": row["id"],
                "created": row["created"],
                "actor": row["actor"] or "Former account",
                "before": previous,
                "after": value,
                "priority": priority,
                "priorityChanged": priority != previous_priority,
            }
        )
        previous, previous_priority = value, priority
    return {"edits": list(reversed(edits))}
