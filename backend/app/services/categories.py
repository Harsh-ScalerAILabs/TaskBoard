"""Categories (sections): the tabs across the top of the sheet."""

import unicodedata

from sqlalchemy import and_, delete, func, insert, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..config import get_settings
from ..middleware.errors import fail
from ..models import CategoryEditor, Member, Team, User
from ..schemas import Body
from ..utils.values import CONTROL, EMAIL, hashable_unique, is_int, js_len, js_str, normalize_name
from .members import ROOT, remove_member_row
from .workspace import categories, members

RESERVED = ("all", "all teams")


def folded(name: str) -> str:
    return unicodedata.normalize("NFKC", name).lower()


def clean_name(value) -> str:
    if not isinstance(value, str):
        raise fail(400, "Enter a category name")
    name = normalize_name(value)
    if not name or js_len(name) > 60 or CONTROL.search(name):
        raise fail(400, "Use a category name of 1–60 characters")
    if name.lower() in RESERVED:
        raise fail(400, "This category name is reserved")
    return name


def require_category(db: Session, name) -> list[str]:
    all_names = categories(db)
    if not isinstance(name, str) or name not in all_names:
        raise fail(404, "Category not found")
    return all_names


def create(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    name = clean_name(body.get("name"))
    if any(folded(section) == name.lower() for section in categories(db)):
        raise fail(409, "That category already exists")
    db.execute(
        insert(Team).values(
            name=name,
            section=name,
            position=select(func.coalesce(func.max(Team.position), 0) + 1).scalar_subquery(),
        )
    )


def rename(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    source = body.get("name")
    all_names = require_category(db, source)
    if not isinstance(body.get("newName"), str):
        raise fail(400, "Enter a category name")
    name = clean_name(body["newName"])
    if any(section != source and folded(section) == name.lower() for section in all_names):
        raise fail(409, "That category already exists")
    # Teams named after their category take the new name; other team names are kept.
    db.execute(
        update(Team).where(Team.section == source, Team.name == Team.section).values(name=name)
    )
    db.execute(update(Team).where(Team.section == source).values(section=name))
    db.execute(update(CategoryEditor).where(CategoryEditor.section == source).values(section=name))


def pin(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    require_category(db, body.get("name"))
    if not isinstance(body.get("pinned"), bool):
        raise fail(400, "Pinned must be true or false")
    db.execute(update(Team).where(Team.section == body["name"]).values(pinned=int(body["pinned"])))


def set_editors(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    require_category(db, body.get("name"))
    raw = body.get("emails")
    if not isinstance(raw, list) or len(raw) > 500:
        raise fail(400, "Provide a list of emails")
    emails = list(dict.fromkeys(js_str(email).strip().lower() for email in raw))
    settings = get_settings()
    for email in emails:
        if js_len(email) > 254 or not EMAIL.fullmatch(email):
            raise fail(400, f"Invalid email: {email}")
        if not settings.password_login and not email.endswith("@" + settings.allowed_domain):
            raise fail(400, f"Only @{settings.allowed_domain} emails can be given edit access")
    db.execute(delete(CategoryEditor).where(CategoryEditor.section == body["name"]))
    for email in emails:
        db.execute(insert(CategoryEditor).values(section=body["name"], email=email))


def reorder(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    current = categories(db)
    order = body.get("sections")
    if (
        not isinstance(order, list)
        or len(order) != len(current)
        or not hashable_unique(order)
        or any(section not in current for section in order)
    ):
        raise fail(400, "Invalid category order")
    for i, section in enumerate(order):
        db.execute(update(Team).where(Team.section == section).values(position=i))


def remove(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    name = body.get("name")
    all_names = require_category(db, name)
    if len(all_names) == 1:
        raise fail(400, "Keep at least one category")
    team_ids = list(db.scalars(select(Team.id).where(Team.section == name)))
    rows = members(db)
    inside = [m for m in rows if m["teamId"] in team_ids]
    move_to = body.get("moveTo")
    target = (
        db.execute(select(Team.id, Team.section).where(Team.id == move_to)).first()
        if inside and is_int(move_to)
        else None
    )
    if inside and (not target or target.section == name):
        raise fail(400, "Choose a category to move these people to")
    position = max([-1, *[m["position"] for m in rows]]) + 1
    moved = removed = 0
    for member in inside:
        root = member["copyOf"] if member["copyOf"] is not None else member["id"]
        # People who also appear in another category keep that row; this category's copy goes.
        elsewhere = db.scalar(
            select(Member.id).where(
                and_(
                    ROOT == root,
                    Member.id != member["id"],
                    Member.team_id.not_in(select(Team.id).where(Team.section == name)),
                )
            )
        )
        if elsewhere:
            remove_member_row(db, member["id"])
            removed += 1
        else:
            db.execute(
                update(Member)
                .where(Member.id == member["id"])
                .values(team_id=target.id, position=position)
            )
            position += 1
            moved += 1
    db.execute(
        update(User)
        .where(User.team_id.in_(select(Team.id).where(Team.section == name)))
        .values(team_id=None)
    )
    db.execute(delete(Team).where(Team.section == name))
    db.execute(delete(CategoryEditor).where(CategoryEditor.section == name))
    body["result"] = {"moved": moved, "removed": removed}
