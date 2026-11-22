"""Browser sessions, password sign-in and Google sign-in."""

import base64
import hashlib
import json
import secrets
import time
from urllib.parse import urlencode

import httpx
from sqlalchemy import delete, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from ..config import get_settings
from ..middleware.errors import fail
from ..models import LoginSession, User
from ..utils.values import js_str
from .service import password_hash, same_bytes, unusable_hash

SESSION_SECONDS = 86400
OAUTH_STATE_COOKIE = "oauth_state"
GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"


def now_ms() -> int:
    return int(time.time() * 1000)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user_id: int) -> str:
    """Stores only the token's hash; the browser keeps the token in an HttpOnly cookie."""
    token = secrets.token_hex(32)
    db.execute(
        insert(LoginSession).values(
            token=token_hash(token), user_id=user_id, expires=now_ms() + SESSION_SECONDS * 1000
        )
    )
    return token


def revoke_session(db: Session, digest: str) -> None:
    db.execute(delete(LoginSession).where(LoginSession.token == digest))


# Failed password attempts per client address: 20 per 15 minutes.
attempts: dict[str, dict] = {}


def password_sign_in(db: Session, client: str, email, password) -> int:
    if not get_settings().password_login:
        raise fail(404, "Password sign-in is disabled. Use Sign in with Google.")
    now = now_ms()
    attempt = attempts.get(client)
    if not attempt or attempt["until"] < now:
        attempt = {"count": 0, "until": now + 900000}
    attempts[client] = attempt
    attempt["count"] += 1
    if attempt["count"] > 20:
        raise fail(429, "Too many attempts. Try again in 15 minutes.")
    user = db.scalar(select(User).where(User.email == js_str(email).lower()))
    # The hash is computed even for unknown emails so response time does not reveal them.
    digest = password_hash(js_str(password), user.salt if user else "dummy-salt")
    if not user or not same_bytes(digest, user.hash):
        raise fail(401, "Invalid email or password")
    attempts.pop(client, None)
    return user.id


def google_authorize_url(state: str) -> str:
    settings = get_settings()
    if not settings.google_ready:
        raise fail(
            500,
            "Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
        )
    query = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "hd": settings.allowed_domain,
            "prompt": "select_account",
        }
    )
    return f"{GOOGLE_AUTHORIZE}?{query}"


def exchange_code(code: str) -> dict | None:
    """Google's token response, or None when the exchange failed."""
    settings = get_settings()
    try:
        response = httpx.post(
            GOOGLE_TOKEN,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret.get_secret_value(),
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=10,
        )
        token = response.json()
    except (httpx.HTTPError, ValueError):
        return None
    return token if response.is_success and isinstance(token, dict) else None


def google_identity(code: str) -> tuple[str, str]:
    """The verified company email and display name for a Google authorization code."""
    settings = get_settings()
    token = exchange_code(code)
    if not token or not token.get("id_token"):
        raise fail(401, "Google sign-in failed. Please try again.")
    # The ID token came straight from Google's token endpoint over TLS, so checking its
    # claims is sufficient (OIDC Core 3.1.3.7).
    try:
        payload = str(token["id_token"]).split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (IndexError, ValueError):
        raise fail(401, "Invalid Google sign-in. Please try again.") from None
    if (
        claims.get("aud") != settings.google_client_id
        or claims.get("iss") not in ("https://accounts.google.com", "accounts.google.com")
        or not isinstance(claims.get("exp"), int | float)
        or claims["exp"] * 1000 < now_ms()
    ):
        raise fail(401, "Invalid Google sign-in. Please try again.")
    email = js_str(claims.get("email") or "").lower()
    domain = settings.allowed_domain
    if (
        claims.get("email_verified") is not True
        or js_str(claims.get("hd") or "").lower() != domain
        or not email.endswith("@" + domain)
    ):
        raise fail(403, f"Only @{domain} accounts can sign in.")
    name = js_str(claims.get("name") or email.split("@")[0])[:200]
    return email, name


def google_sign_in(db: Session, code: str) -> int:
    """First sign-in creates a Non-admin account with an unusable password."""
    email, name = google_identity(code)
    user_id = db.scalar(select(User.id).where(User.email == email))
    if user_id is None:
        user_id = db.scalar(
            pg_insert(User)
            .values(email=email, name=name, role="viewer", salt="google", hash=unusable_hash())
            .on_conflict_do_update(index_elements=[User.email], set_={"email": email})
            .returning(User.id)
        )
    return user_id
