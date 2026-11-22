"""The shared sheet: what everyone reads, and the wrapper every shared write goes through."""

import json
from collections.abc import Callable

from sqlalchemy import func, insert, select, update
from sqlalchemy.orm import Session, aliased

from ..auth.permissions import Account
from ..config import get_settings
from ..middleware.errors import fail
from ..models import (
    Assignment,
    AuditEntry,
    CategoryEditor,
    Designation,
    EmploymentType,
    Member,
    Meta,
    Priority,
    Team,
)
from ..schemas import Body
from ..utils.records import plain, to_json
from ..utils.values import is_int


def workspace_settings(db: Session) -> dict:
    from .settings import read

    return read(db)


def slack_mode(db: Session) -> dict:
    from .notifications import slack_mode as mode

    return mode(db)


MEMBER_COLUMNS = (
    Member.id.label("id"),
    Member.name.label("name"),
    Member.email.label("email"),
    Member.team_id.label("teamId"),
    Member.position.label("position"),
    Member.name_bold.label("nameBold"),
    Member.copy_of.label("copyOf"),
    Member.designation_id.label("designationId"),
    Member.employment_type.label("employmentType"),
    Member.joined_on.label("joinedOn"),
    Team.section.label("section"),
)


def members(db: Session) -> list[dict]:
    """Every member row with its category, in sheet order."""
    rows = db.execute(
        select(*MEMBER_COLUMNS)
        .join(Team, Team.id == Member.team_id)
        .order_by(Member.position, Member.id)
    )
    return [dict(row._mapping) for row in rows]


def next_position():
    """One past the last sheet position, as a subquery usable inside UPDATE members.

    An alias keeps it from correlating with the row being updated.
    """
    others = aliased(Member)
    return select(func.coalesce(func.max(others.position), 0) + 1).scalar_subquery()


def assignments(db: Session) -> dict[str, str]:
    return {f"{a.member_id}:{a.day}": a.value for a in db.execute(select(Assignment)).scalars()}


def priorities(db: Session) -> dict[str, bool]:
    return {
        f"{p.member_id}:{p.day}": bool(p.priority) for p in db.execute(select(Priority)).scalars()
    }


def categories(db: Session) -> list[str]:
    """Category names, pinned first, then in their saved order."""
    return list(
        db.scalars(
            select(Team.section)
            .group_by(Team.section)
            .order_by(
                func.max(Team.pinned).desc(),
                func.min(func.coalesce(Team.position, Team.id)),
                func.min(Team.id),
            )
        )
    )


def pinned_sections(db: Session) -> list[str]:
    return list(db.scalars(select(Team.section).where(Team.pinned == 1).distinct()))


def category_editors(db: Session) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for row in db.execute(
        select(CategoryEditor.section, CategoryEditor.email).order_by(CategoryEditor.email)
    ):
        out.setdefault(row.section, []).append(row.email)
    return out


def designations(db: Session) -> list[dict]:
    rows = db.execute(
        select(Designation.id, Designation.name).order_by(Designation.position, Designation.id)
    )
    return [{"id": row.id, "name": row.name} for row in rows]


def employment_types(db: Session) -> list[dict]:
    rows = db.execute(
        select(EmploymentType.key, EmploymentType.name).order_by(
            EmploymentType.position, EmploymentType.key
        )
    )
    return [{"key": row.key, "name": row.name} for row in rows]


def teams(db: Session) -> list[dict]:
    return [
        {
            "id": team.id,
            "name": team.name,
            "section": team.section,
            "position": team.position,
            "pinned": team.pinned,
        }
        for team in db.execute(select(Team).order_by(Team.id)).scalars()
    ]


def revision(db: Session) -> int:
    return db.scalar(select(Meta.value).where(Meta.key == "revision"))


def source_info(db: Session):
    """Details of the most recent spreadsheet import, if any."""
    details = db.scalar(
        select(AuditEntry.details)
        .where(AuditEntry.action == "local-import")
        .order_by(AuditEntry.id.desc())
        .limit(1)
    )
    return json.loads(details) if details else None


def state(db: Session, account: Account) -> dict:
    settings = get_settings()
    rows = members(db)
    if not account.is_admin:
        # Post and employment type are admin-only: they never leave the server for anyone else.
        rows = [
            {k: v for k, v in row.items() if k not in ("designationId", "employmentType")}
            for row in rows
        ]
    admin = (
        {
            "designations": designations(db),
            "employmentTypes": employment_types(db),
            "categoryEditors": category_editors(db),
            **slack_mode(db),
        }
        if account.is_admin
        else {}
    )
    return plain(
        {
            "user": account.record(),
            "passwordLogin": settings.password_login,
            "allowedDomain": settings.allowed_domain,
            **admin,
            "pinnedSections": pinned_sections(db),
            # Everyone's sheet follows the workspace settings (colours, leave words, layout).
            "settings": workspace_settings(db),
            "editableSections": None if account.is_admin else account.edit_sections,
            "sections": categories(db),
            "source": source_info(db),
            "teams": teams(db),
            "members": rows,
            "assignments": assignments(db),
            "priorities": priorities(db),
            "revision": revision(db),
        }
    )


# Category editors may write cells and name formatting; everything else is admin-only.
EDITOR_ACTIONS = ("/api/cells", "/api/member-format")


def mutate(
    db: Session, account: Account, action: str, body: Body, apply: Callable[[], None]
) -> dict:
    """Runs one shared write: checks the revision, applies it, records it, bumps the revision.

    `action` is the endpoint as the audit log has always named it (e.g. "/api/cells").
    """
    # Row lock on the revision serialises all writers.
    locked = db.scalar(select(Meta.value).where(Meta.key == "revision").with_for_update())
    sent = body.get("revision")
    if not (is_int(sent) and sent == locked):
        raise fail(409, "The workspace changed. Refresh and retry your edit.")
    # Non-admin layout changes stay in their browser; shared workspace writes are admin-only.
    if (
        not account.is_admin
        and action != "/api/password"
        and not (account.edit_sections and action in EDITOR_ACTIONS)
    ):
        raise fail(
            403, "Only admins can change workspace data. You can rearrange your own table view."
        )
    apply()
    details = {k: v for k, v in body.items() if k not in ("password", "currentPassword")}
    db.execute(insert(AuditEntry).values(actor=account.id, action=action, details=to_json(details)))
    new_revision = db.scalar(
        update(Meta)
        .where(Meta.key == "revision")
        .values(value=Meta.value + 1)
        .returning(Meta.value)
    )
    return {
        "ok": True,
        "revision": new_revision,
        "moves": body.get("moves") or [],
        "slackConfigured": get_settings().slack_ready,
    }
