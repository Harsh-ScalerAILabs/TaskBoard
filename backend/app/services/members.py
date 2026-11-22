"""People on the sheet.

A person can appear in several categories as copies of one original row. Profile
fields (post, type, join date) are shared through that root id.
"""

from sqlalchemy import Integer, delete, func, insert, literal, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, can_edit, require_admin
from ..middleware.errors import fail
from ..models import Assignment, Designation, EmploymentType, Member, Notification, Priority, Team
from ..schemas import Body
from ..utils.values import (
    EMAIL,
    hashable_unique,
    is_int,
    js_len,
    js_number,
    js_str,
    truthy,
    valid_day,
)
from .access import set_access_by_email
from .sheet import find_member
from .workspace import members, next_position

ROOT = func.coalesce(Member.copy_of, Member.id)


def root_of(db: Session, member_id) -> int | None:
    if not is_int(member_id):
        return None
    return db.scalar(select(ROOT).where(Member.id == member_id))


def team_exists(db: Session, team_id) -> bool:
    return is_int(team_id) and bool(db.scalar(select(Team.id).where(Team.id == team_id)))


def joined_from(value) -> str | None:
    if value == "" or value is None:
        return None
    if not valid_day(value):
        raise fail(400, "Enter a valid join date")
    return value


def profile_from(db: Session, body: Body) -> tuple[int | None, str | None]:
    raw = body.get("designationId")
    designation_id = None if raw == "" or raw is None else js_number(raw)
    if designation_id is not None and not (
        is_int(designation_id)
        and db.scalar(select(Designation.id).where(Designation.id == int(designation_id)))
    ):
        raise fail(400, "Choose a valid post")
    employment_type = body.get("employmentType") if truthy(body.get("employmentType")) else None
    if employment_type is not None and not (
        isinstance(employment_type, str)
        and db.scalar(select(EmploymentType.key).where(EmploymentType.key == employment_type))
    ):
        raise fail(400, "Choose a valid type")
    return (None if designation_id is None else int(designation_id)), employment_type


def set_profile(db: Session, root: int, designation_id, employment_type) -> None:
    db.execute(
        update(Member)
        .where(ROOT == root)
        .values(designation_id=designation_id, employment_type=employment_type)
    )


def remove_member_row(db: Session, member_id: int) -> None:
    """Deletes one row; if it is the original of copies elsewhere, the oldest copy takes over."""
    copies = list(
        db.scalars(select(Member.id).where(Member.copy_of == member_id).order_by(Member.id))
    )
    if copies:
        heir = copies[0]
        db.execute(update(Member).where(Member.id == heir).values(copy_of=None))
        db.execute(update(Member).where(Member.copy_of == member_id).values(copy_of=heir))
    for model in (Assignment, Priority, Notification):
        db.execute(delete(model).where(model.member_id == member_id))
    db.execute(delete(Member).where(Member.id == member_id))


def save_member(db: Session, account: Account, body: Body) -> None:
    member_id = body.get("id")
    if member_id is not None and not is_int(member_id):
        raise fail(404, "Member not found")
    existing = find_member(members(db), member_id) if truthy(member_id) else None
    if truthy(member_id) and not existing:
        raise fail(404, "Member not found")
    team_id = body.get("teamId")
    if not account.is_admin and (
        not existing
        or not can_edit(account, existing["section"])
        or not (is_int(team_id) and team_id == existing["teamId"])
    ):
        raise fail(403, "Leads may edit details only within their own team")
    name = body.get("name")
    if not isinstance(name, str) or not name.strip() or js_len(name) > 200:
        raise fail(400, "A name is required")
    if not team_exists(db, team_id):
        raise fail(400, "Choose a valid team")
    email = js_str(body.get("email") if truthy(body.get("email")) else "").strip()
    if js_len(email) > 254 or (email and not EMAIL.fullmatch(email)):
        raise fail(400, "Enter a valid email")
    has_profile = "designationId" in body or "employmentType" in body
    designation_id, employment_type = profile_from(db, body) if has_profile else (None, None)
    access = body.get("access")
    if "access" in body and access not in ("admin", "viewer"):
        raise fail(400, "Choose Admin or Non-admin")
    joined_on = joined_from(body["joinedOn"]) if "joinedOn" in body else ...
    name = name.strip()
    if truthy(member_id):
        member_id = int(member_id)
        db.execute(
            update(Member)
            .where(Member.id == member_id)
            .values(name=name, email=email, team_id=int(team_id))
        )
    else:
        member_id = db.scalar(
            insert(Member)
            .values(
                name=name,
                email=email,
                team_id=int(team_id),
                position=next_position(),
                designation_id=designation_id,
                employment_type=employment_type,
                joined_on=None if joined_on is ... else joined_on,
            )
            .returning(Member.id)
        )
    if has_profile:
        set_profile(db, root_of(db, member_id), designation_id, employment_type)
    if truthy(body.get("id")) and joined_on is not ...:
        db.execute(update(Member).where(ROOT == root_of(db, member_id)).values(joined_on=joined_on))
    if truthy(access):
        set_access_by_email(db, email, name, access)


def save_profile(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    root = root_of(db, body.get("id"))
    if not root:
        raise fail(404, "Person not found")
    set_profile(db, root, *profile_from(db, body))


def save_access(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    root = root_of(db, body.get("id"))
    if not root:
        raise fail(404, "Person not found")
    person = db.execute(select(Member.name, Member.email).where(Member.id == root)).first()
    set_access_by_email(db, person.email, person.name, body.get("role"))


def move_or_copy(db: Session, account: Account, body: Body, copy: bool) -> None:
    require_admin(account)
    team_id = body.get("teamId")
    if not team_exists(db, team_id):
        raise fail(400, "Choose a valid category")
    ids = body.get("ids")
    if (
        not isinstance(ids, list)
        or not ids
        or len(ids) > 1000
        or not hashable_unique(ids)
        or any(not is_int(member_id) for member_id in ids)
    ):
        raise fail(400, "Select 1–1000 different people")
    rows = members(db)
    if any(not find_member(rows, member_id) for member_id in ids):
        raise fail(404, "A selected person no longer exists")
    team_id = int(team_id)
    position = max([-1, *[m["position"] for m in rows]]) + 1
    for member_id in (int(i) for i in ids):
        member = find_member(rows, member_id)
        if member["teamId"] == team_id:
            continue
        if not copy:
            db.execute(
                update(Member)
                .where(Member.id == member_id)
                .values(team_id=team_id, position=position)
            )
            position += 1
            continue
        root = member["copyOf"] if member["copyOf"] is not None else member["id"]
        # Repeated copies (including a copy of a copy) never duplicate a destination row.
        if db.scalar(select(Member.id).where(ROOT == root, Member.team_id == team_id)):
            continue
        copy_id = db.scalar(
            insert(Member)
            .values(
                name=member["name"],
                email=member["email"],
                team_id=team_id,
                position=position,
                name_bold=member["nameBold"],
                copy_of=root,
                designation_id=member["designationId"],
                employment_type=member["employmentType"],
                joined_on=member["joinedOn"],
            )
            .returning(Member.id)
        )
        position += 1
        # The copy starts with a snapshot of the source's tasks and priorities.
        db.execute(
            insert(Assignment).from_select(
                [Assignment.member_id, Assignment.day, Assignment.value],
                select(literal(copy_id, Integer), Assignment.day, Assignment.value).where(
                    Assignment.member_id == member_id
                ),
            )
        )
        db.execute(
            insert(Priority).from_select(
                [Priority.member_id, Priority.day, Priority.priority],
                select(literal(copy_id, Integer), Priority.day, Priority.priority).where(
                    Priority.member_id == member_id
                ),
            )
        )
