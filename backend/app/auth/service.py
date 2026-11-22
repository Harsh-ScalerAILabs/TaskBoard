"""Accounts and passwords."""

import hashlib
import hmac
import secrets
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..config import get_settings
from ..middleware.errors import fail
from ..models import LoginSession, User
from ..utils.values import js_len


def password_hash(password: str, salt: str) -> bytes:
    # Same parameters as Node's scryptSync defaults, so existing password hashes still verify.
    return hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64)


def same_bytes(digest: bytes, stored_hex: str) -> bool:
    try:
        stored = bytes.fromhex(stored_hex)
    except ValueError:
        return False
    return hmac.compare_digest(digest, stored)


def password_matches(password: str, salt: str, stored_hex: str) -> bool:
    return same_bytes(password_hash(password, salt), stored_hex)


def new_password(password: str) -> tuple[str, str]:
    salt = secrets.token_hex(16)
    return salt, password_hash(password, salt).hex()


def unusable_hash() -> str:
    """For Google-only accounts: a random value no password can produce."""
    return secrets.token_hex(64)


def create_user(
    db: Session,
    email: Any,
    name: Any,
    password: Any,
    role: str = "viewer",
    team_id: int | None = None,
) -> int:
    if (
        not isinstance(email, str)
        or "@" not in email
        or js_len(email) > 254
        or not isinstance(name, str)
        or not name.strip()
        or js_len(name) > 200
        or not isinstance(password, str)
        or not 12 <= js_len(password) <= 1024
    ):
        raise fail(400, "Valid name, email and a password of 12–1024 characters are required.")
    email = email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise fail(409, "An account with this email already exists.")
    salt, digest = new_password(password)
    user = User(email=email, name=name.strip(), role=role, team_id=team_id, salt=salt, hash=digest)
    db.add(user)
    db.flush()
    return user.id


def change_password(db: Session, user_id: int, session_hash: str, body: dict) -> None:
    """Sets a new password and signs out every other session of this account."""
    if not get_settings().password_login:
        raise fail(404, "Passwords are managed by Google sign-in.")
    account = db.execute(select(User.salt, User.hash).where(User.id == user_id)).one()
    current, password = body.get("currentPassword"), body.get("password")
    if (
        not isinstance(current, str)
        or not isinstance(password, str)
        or not 12 <= js_len(password) <= 1024
    ):
        raise fail(400, "Current password and a new password of 12–1024 characters are required")
    if not password_matches(current, account.salt, account.hash):
        raise fail(403, "Current password is incorrect")
    salt, digest = new_password(password)
    db.execute(update(User).where(User.id == user_id).values(salt=salt, hash=digest))
    db.execute(
        delete(LoginSession).where(
            LoginSession.user_id == user_id, LoginSession.token != session_hash
        )
    )


def admin_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(User).where(User.role == "admin")) or 0
