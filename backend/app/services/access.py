"""Who is an admin."""

from sqlalchemy import delete, insert, select, update
from sqlalchemy.orm import Session

from ..auth.service import admin_count, unusable_hash
from ..config import get_settings
from ..middleware.errors import fail
from ..models import LoginSession, User
from ..utils.values import is_int, js_str, truthy

ROLES = ("admin", "viewer")


def set_user_role(db: Session, user_id, role) -> None:
    if not is_int(user_id):
        raise fail(404, "Account not found")
    target = db.execute(select(User.id, User.role).where(User.id == user_id)).first()
    if not target:
        raise fail(404, "Account not found")
    if role not in ROLES:
        raise fail(400, "Choose Admin or Non-admin")
    if target.role == "admin" and role != "admin" and admin_count(db) == 1:
        raise fail(400, "The workspace must retain an administrator")
    db.execute(update(User).where(User.id == target.id).values(role=role, team_id=None))
    # A changed role takes effect at the next sign-in, so existing sessions end now.
    db.execute(delete(LoginSession).where(LoginSession.user_id == target.id))


def set_access_by_email(db: Session, raw_email, name: str, role) -> None:
    """Grants or removes admin access by email, creating a Google-only account when needed."""
    if role not in ROLES:
        raise fail(400, "Choose Admin or Non-admin")
    settings = get_settings()
    email = js_str(raw_email if truthy(raw_email) else "").strip().lower()
    account = db.scalar(select(User.id).where(User.email == email)) if email else None
    if account:
        set_user_role(db, account, role)
        return
    if role == "viewer":
        # Non-admin is the default; no account is needed until they sign in.
        return
    if "@" not in email:
        raise fail(400, "Add an email for this person before granting Admin access")
    if not settings.password_login and not email.endswith("@" + settings.allowed_domain):
        raise fail(400, f"Only @{settings.allowed_domain} emails can be admins")
    db.execute(
        insert(User).values(
            email=email, name=js_str(name)[:200], role="admin", salt="google", hash=unusable_hash()
        )
    )
