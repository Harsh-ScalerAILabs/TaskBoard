"""The admin Activity timeline: cell changes and every other recorded edit, newest first.

Cell changes come from the Slack notification queue (one row per changed cell, with its
before/after values and delivery status); everything else comes from the audit log.
"""

import base64
import json
import re

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from ..config import get_settings

KINDS = {"cells": "kind='cell'", "fields": "kind='field'", "slack": "kind='cell' AND status='sent'"}
# Recorded but not shown as field edits: cells appear from the queue, the rest is noise or private.
HIDDEN_ACTIONS = (
    "/api/cells",
    "/api/notifications/retry",
    "/api/notifications/release",
    "/api/password",
    "local-import",
)
# Per-person Slack outcomes; anything else names a workspace-wide delivery problem.
PERSONAL_ERRORS = ("missing_email", "users_not_found", "cannot_dm_bot", "recipient_not_allowed")

TIMELINE = """
SELECT * FROM (
 SELECT 'cell' AS kind, n.seq::bigint AS sortid, n.created, n.actor AS "actorName",
  n.id AS "notificationId", n.memberid AS "memberId", m.name AS "memberName", n.email, n.day,
  n.oldvalue AS "oldValue", n.newvalue AS "newValue", n.oldpriority AS "oldPriority",
  n.newpriority AS "newPriority", n.status, n.error, NULL::text AS action, NULL::text AS details,
  -- Search text: what the row shows, plus the actor's email (cell rows store the actor by name).
  concat_ws(' ', n.actor, (SELECT string_agg(email, ' ') FROM users WHERE name = n.actor),
   m.name, n.email, n.oldvalue, n.newvalue) AS searchtext
 FROM notifications n LEFT JOIN members m ON m.id = n.memberid
 UNION ALL
 SELECT 'field', a.id::bigint, a.created, u.name, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
  NULL, NULL, NULL, NULL, a.action, a.details,
  -- Field rows store ids; resolve them to the names and emails the page displays.
  concat_ws(' ', u.name, u.email, a.action, a.details,
   (SELECT name || ' ' || email FROM members
     WHERE id = CASE WHEN j.d->>'id' ~ '^[0-9]+$' THEN (j.d->>'id')::int END),
   (SELECT string_agg(name || ' ' || email, ' ') FROM members
     WHERE jsonb_typeof(j.d->'ids') = 'array'
       AND id::text IN (SELECT jsonb_array_elements_text(j.d->'ids'))),
   (SELECT name || ' ' || section FROM teams
     WHERE id = CASE WHEN j.d->>'teamId' ~ '^[0-9]+$' THEN (j.d->>'teamId')::int END),
   (SELECT name FROM designations
     WHERE id = CASE WHEN j.d->>'designationId' ~ '^[0-9]+$'
                     THEN (j.d->>'designationId')::int END),
   (SELECT name FROM employment_types WHERE key = j.d->>'employmentType'))
 FROM audit a LEFT JOIN users u ON u.id = a.actor
 CROSS JOIN LATERAL (
  SELECT CASE WHEN a.details IS JSON OBJECT THEN a.details::jsonb END AS d
 ) j
 WHERE a.action NOT IN :hidden
) x
WHERE {kind} AND (:q = '' OR searchtext ILIKE :like)
 AND (CAST(:c_created AS text) IS NULL
      OR (created, kind, sortid) < (CAST(:c_created AS text), CAST(:c_kind AS text),
                                    CAST(:c_id AS bigint)))
ORDER BY created DESC, kind DESC, sortid DESC
LIMIT :limit
"""


def _cursor(raw: str | None) -> list | None:
    """`before` is the opaque cursor returned as `next`; anything malformed starts from the top."""
    if not raw:
        return None
    try:
        value = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except (ValueError, UnicodeDecodeError):
        return None
    if (
        isinstance(value, list)
        and len(value) == 3
        and isinstance(value[0], str)
        and value[1] in ("cell", "field")
        and isinstance(value[2], int)
        and not isinstance(value[2], bool)
    ):
        return value
    return None


def _encode(value: list) -> str:
    return (
        base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode())
        .decode()
        .rstrip("=")
    )


def _limit(raw: str | None) -> int:
    try:
        number = int(float(raw)) if raw else 0
    except ValueError:
        number = 0
    return min(100, max(1, number or 30))


def timeline(db: Session, kind: str | None, q: str | None, limit: str | None, before: str | None):
    size, cursor = _limit(limit), _cursor(before)
    query = (q or "").strip()[:200]
    like = "%" + re.sub(r"[\\%_]", lambda m: "\\" + m.group(0), query) + "%"
    # `kind` only ever selects one of the fixed KINDS clauses; user text stays in parameters.
    statement = text(TIMELINE.format(kind=KINDS.get(kind or "", "TRUE"))).bindparams(
        bindparam("hidden", expanding=True)
    )
    rows = db.execute(
        statement,
        {
            "hidden": list(HIDDEN_ACTIONS),
            "q": query,
            "like": like,
            "c_created": cursor[0] if cursor else None,
            "c_kind": cursor[1] if cursor else None,
            "c_id": cursor[2] if cursor else None,
            "limit": size + 1,
        },
    ).mappings()
    rows = [dict(row) for row in rows]
    more = len(rows) > size
    items = []
    for row in rows[:size]:
        row.pop("searchtext", None)
        details = row.pop("details", None)
        if row["kind"] == "field":
            try:
                parsed = json.loads(details) if details else {}
            except ValueError:
                parsed = {}
            if not isinstance(parsed, dict):
                parsed = {}
            parsed.pop("revision", None)
            row["details"] = parsed
        items.append(row)
    last = items[-1] if items else None
    result: dict = {
        "items": items,
        "next": _encode([last["created"], last["kind"], int(last["sortid"])])
        if more and last
        else None,
    }
    if cursor is None:
        result.update(_summary(db))
    return result


def _summary(db: Session) -> dict:
    """Queue health shown above the first page only."""
    configured = get_settings().slack_ready
    slack_error = None
    if configured:
        slack_error = db.execute(
            text(
                "SELECT error FROM notifications WHERE status IN ('sent','blocked','failed') "
                "AND COALESCE(error,'') NOT IN :personal ORDER BY seq DESC LIMIT 1"
            ).bindparams(bindparam("personal", expanding=True)),
            {"personal": list(PERSONAL_ERRORS)},
        ).scalar()
    counts = db.execute(
        text("SELECT status, COUNT(*) AS count FROM notifications GROUP BY status ORDER BY status")
    ).mappings()
    failures = db.execute(
        text(
            "SELECT COALESCE(error, status) AS reason, COUNT(*) AS count FROM notifications "
            "WHERE status IN ('blocked','failed') GROUP BY 1 ORDER BY 2 DESC"
        )
    ).mappings()
    missing = db.execute(
        text("SELECT COUNT(*) FROM members WHERE trim(email) = '' AND copyof IS NULL")
    ).scalar()
    oldest = db.execute(
        text("SELECT MIN(created) FROM notifications WHERE status IN ('pending','sending')")
    ).scalar()
    return {
        "configured": configured,
        "slackError": slack_error or None,
        "counts": [dict(row) for row in counts],
        "failures": [dict(row) for row in failures],
        "missingEmails": int(missing or 0),
        "oldestWaiting": oldest or None,
    }
