"""Admin pages: team members, accounts, posts and employment types."""

import re
import secrets

from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..auth.service import create_user
from ..config import get_settings
from ..middleware.errors import fail
from ..models import AuditEntry, Designation, EmploymentType, Member, User
from ..schemas import Body
from ..utils.records import plain
from ..utils.values import CONTROL, is_int, js_len, js_str, normalize_name, truthy
from .access import set_user_role
from .workspace import designations, members


def people(db: Session, account: Account) -> dict:
    """One entry per person (copies merged), with their categories and account access."""
    accounts = {
        row.email.lower(): row for row in db.execute(select(User.id, User.email, User.role))
    }
    found: dict[int, dict] = {}
    for member in members(db):
        root = member["copyOf"] if member["copyOf"] is not None else member["id"]
        person = found.get(root)
        if person is None:
            person = found[root] = {
                "id": root,
                "name": member["name"],
                "email": member["email"],
                "designationId": member["designationId"],
                "employmentType": member["employmentType"],
                "sections": [],
                "memberIds": [],
            }
        if member["id"] == root:
            person["name"] = member["name"]
            person["email"] = member["email"]
        person["memberIds"].append(member["id"])
        if member["section"] not in person["sections"]:
            person["sections"].append(member["section"])
    for person in found.values():
        match = accounts.get(js_str(person["email"]).strip().lower())
        person["access"] = (
            ("admin" if match.role == "admin" else "viewer") if match is not None else None
        )
        person["self"] = match is not None and match.id == account.id
    ordered = sorted(found.values(), key=lambda p: (p["name"].casefold(), p["name"]))
    return plain({"people": ordered, "designations": designations(db)})


def audit_log(db: Session) -> list[dict]:
    rows = db.execute(
        select(
            AuditEntry.id,
            AuditEntry.actor,
            AuditEntry.action,
            AuditEntry.details,
            AuditEntry.created,
            User.name.label("actorName"),
        )
        .outerjoin(User, User.id == AuditEntry.actor)
        .order_by(AuditEntry.id.desc())
        .limit(100)
    )
    return [dict(row._mapping) for row in rows]


def accounts(db: Session) -> list[dict]:
    rows = db.execute(
        select(User.id, User.name, User.email, User.role, User.team_id.label("teamId")).order_by(
            User.name
        )
    )
    return [dict(row._mapping) for row in rows]


def add_account(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    role = body.get("role") if body.get("role") is not None else "viewer"
    if role not in ("admin", "viewer"):
        raise fail(400, "Choose Admin or Non-admin")
    settings = get_settings()
    if not settings.password_login:
        # With Google sign-in, accounts are pre-provisioned for a company email and get an
        # unusable random password.
        email = js_str(body.get("email") if truthy(body.get("email")) else "").strip().lower()
        if not email.endswith("@" + settings.allowed_domain):
            raise fail(400, f"Use an @{settings.allowed_domain} email address.")
        body["password"] = secrets.token_hex(32)
    create_user(db, body.get("email"), body.get("name"), body.get("password"), role=role)


def change_access(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    set_user_role(db, body.get("id"), body.get("role"))


def clean_label(value, kind: str) -> str:
    if not isinstance(value, str):
        raise fail(400, f"Enter a {kind} name")
    name = normalize_name(value)
    if not name or js_len(name) > 60 or CONTROL.search(name):
        raise fail(400, f"Use a {kind} name of 1–60 characters")
    return name


def manage_designations(db: Session, account: Account, body: Body) -> None:
    require_admin(account)

    def taken(name: str, except_id=None) -> bool:
        query = select(Designation.id).where(func.lower(Designation.name) == func.lower(name))
        if except_id is not None:
            query = query.where(Designation.id != except_id)
        return bool(db.scalar(query))

    existing = (
        db.scalar(select(Designation.id).where(Designation.id == body["id"]))
        if is_int(body.get("id"))
        else None
    )
    op = body.get("op")
    if op == "add":
        name = clean_label(body.get("name"), "post")
        if taken(name):
            raise fail(409, "That post already exists")
        db.execute(
            insert(Designation).values(
                name=name,
                position=select(
                    func.coalesce(func.max(Designation.position), -1) + 1
                ).scalar_subquery(),
            )
        )
    elif op == "rename":
        if existing is None:
            raise fail(404, "Post not found")
        name = clean_label(body.get("name"), "post")
        if taken(name, existing):
            raise fail(409, "That post already exists")
        db.execute(update(Designation).where(Designation.id == existing).values(name=name))
    elif op == "remove":
        if existing is None:
            raise fail(404, "Post not found")
        # People with this post become "Not set".
        db.execute(
            update(Member).where(Member.designation_id == existing).values(designation_id=None)
        )
        db.execute(delete(Designation).where(Designation.id == existing))
    else:
        raise fail(400, "Unknown post action")


def manage_employment_types(db: Session, account: Account, body: Body) -> None:
    require_admin(account)

    def taken(name: str, except_key=None) -> bool:
        query = select(EmploymentType.key).where(
            func.lower(EmploymentType.name) == func.lower(name)
        )
        if except_key is not None:
            query = query.where(EmploymentType.key != except_key)
        return bool(db.scalar(query))

    key = body.get("key")
    existing = (
        db.scalar(select(EmploymentType.key).where(EmploymentType.key == key))
        if isinstance(key, str)
        else None
    )
    op = body.get("op")
    if op == "add":
        name = clean_label(body.get("name"), "type")
        if taken(name):
            raise fail(409, "That type already exists")
        # The key is a stable slug of the first name; renaming later keeps it.
        base = re.sub(r"^_+|_+$", "", re.sub(r"[^a-z0-9]+", "_", name.lower()))[:40] or "type"
        key, n = base, 2
        while db.scalar(select(EmploymentType.key).where(EmploymentType.key == key)):
            key, n = f"{base}_{n}", n + 1
        db.execute(
            insert(EmploymentType).values(
                key=key,
                name=name,
                position=select(
                    func.coalesce(func.max(EmploymentType.position), -1) + 1
                ).scalar_subquery(),
            )
        )
    elif op == "rename":
        if existing is None:
            raise fail(404, "Type not found")
        name = clean_label(body.get("name"), "type")
        if taken(name, existing):
            raise fail(409, "That type already exists")
        db.execute(update(EmploymentType).where(EmploymentType.key == existing).values(name=name))
    elif op == "remove":
        if existing is None:
            raise fail(404, "Type not found")
        db.execute(
            update(Member).where(Member.employment_type == existing).values(employment_type=None)
        )
        db.execute(delete(EmploymentType).where(EmploymentType.key == existing))
    else:
        raise fail(400, "Unknown type action")
