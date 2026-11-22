import logging
import re
import secrets
from urllib.parse import quote

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth.login import (
    OAUTH_STATE_COOKIE,
    SESSION_SECONDS,
    create_session,
    google_authorize_url,
    google_sign_in,
    now_ms,
    password_sign_in,
    revoke_session,
    token_hash,
)
from ..auth.permissions import Account
from ..auth.service import change_password
from ..config import get_settings
from ..database import get_db
from ..middleware.auth import current_user
from ..models import LoginSession
from ..schemas import Body, json_body
from ..services.workspace import mutate

logger = logging.getLogger(__name__)
STATE_PATH = "/api/v1/auth"
STATE_FORMAT = re.compile(r"[0-9a-f]{32}")


def state_cookie(state: str) -> str:
    """One cookie per sign-in attempt, so two attempts (a second tab, a double click) never
    overwrite each other's state; each callback checks only its own."""
    return f"{OAUTH_STATE_COOKIE}_{state}"


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie,
        token,
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def clear_state(response: Response, state: str) -> None:
    if not STATE_FORMAT.fullmatch(state):
        return
    response.set_cookie(
        state_cookie(state),
        "",
        max_age=0,
        httponly=True,
        secure=get_settings().secure_cookies,
        samesite="lax",
        path=STATE_PATH,
    )


def google_start():
    state = secrets.token_hex(16)
    response = RedirectResponse(google_authorize_url(state), status_code=302)
    response.set_cookie(
        state_cookie(state),
        state,
        max_age=600,
        httponly=True,
        secure=get_settings().secure_cookies,
        samesite="lax",
        path=STATE_PATH,
    )
    return response


def signed_in(request: Request, db: Session) -> bool:
    """Whether the browser already holds a valid TaskBoard session."""
    token = request.cookies.get(get_settings().session_cookie, "")
    if not token:
        return False
    return (
        db.scalar(
            select(LoginSession.user_id).where(
                LoginSession.token == token_hash(token), LoginSession.expires > now_ms()
            )
        )
        is not None
    )


def google_callback(request: Request, db: Session = Depends(get_db, scope="function")):
    query = request.query_params
    state = query.get("state", "")
    try:
        if query.get("error"):
            raise HTTPException(401, "Google sign-in was cancelled.")
        if (
            not STATE_FORMAT.fullmatch(state)
            or request.cookies.get(state_cookie(state)) != state
            or not query.get("code")
        ):
            # Why the check failed, without logging cookie or state values.
            logger.warning(
                "Google sign-in state check failed: state_ok=%s matching_cookie=%s "
                "state_cookies=%d cookie_header_bytes=%d code=%s",
                bool(STATE_FORMAT.fullmatch(state)),
                state_cookie(state) in request.cookies,
                sum(name.startswith(OAUTH_STATE_COOKIE) for name in request.cookies),
                len(request.headers.get("cookie", "")),
                bool(query.get("code")),
            )
            # A stale attempt from a tab that is already signed in needs no error.
            if signed_in(request, db):
                response = RedirectResponse("/", status_code=302)
                clear_state(response, state)
                return response
            raise HTTPException(400, "Sign-in expired. Please try again.")
        token = create_session(db, google_sign_in(db, query["code"]))
    except Exception as error:
        known = isinstance(error, HTTPException) and error.status_code != 500
        if not known:
            logger.error("Google sign-in failed", exc_info=error)
        message = error.detail if known else "Sign-in failed. Please try again."
        response = RedirectResponse(f"/?auth_error={quote(message, safe='')}", status_code=302)
        clear_state(response, state)
        return response
    response = RedirectResponse("/?signed_in=1", status_code=302)
    set_session_cookie(response, token)
    clear_state(response, state)
    return response


def login(
    request: Request,
    body: Body = Depends(json_body),
    db: Session = Depends(get_db, scope="function"),
):
    client = request.client.host if request.client else ""
    token = create_session(
        db, password_sign_in(db, client, body.get("email"), body.get("password"))
    )
    # The token is also returned so scripts and tests can call the API with a Bearer header.
    response = JSONResponse({"ok": True, "token": token})
    set_session_cookie(response, token)
    return response


def logout(
    request: Request,
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    revoke_session(db, request.state.session_hash)
    response = JSONResponse({"ok": True})
    settings = get_settings()
    response.delete_cookie(
        settings.session_cookie,
        path="/",
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
    )
    return response


def password(
    request: Request,
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/password",
        body,
        lambda: change_password(db, account.id, request.state.session_hash, body),
    )
