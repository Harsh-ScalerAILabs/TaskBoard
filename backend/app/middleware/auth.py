from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth.login import now_ms, token_hash
from ..auth.permissions import Account, edit_sections_for
from ..database import get_db
from ..models import LoginSession, User
from .errors import fail


def session_token(request: Request) -> str:
    """The token the Next.js proxy forwards from the browser's HttpOnly cookie."""
    authorization = request.headers.get("authorization", "")
    return authorization[7:] if authorization.startswith("Bearer ") else ""


def current_user(request: Request, db: Session = Depends(get_db, scope="function")) -> Account:
    digest = token_hash(session_token(request))
    user = db.execute(
        select(User.id, User.name, User.email, User.role, User.team_id)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(LoginSession.token == digest, LoginSession.expires > now_ms())
    ).first()
    if user is None:
        raise fail(401, "Sign in to continue")
    # Edit access is read on every request, so granting or removing it applies at once.
    request.state.session_hash = digest
    return Account(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        team_id=user.team_id,
        edit_sections=[] if user.role == "admin" else edit_sections_for(db, user.email),
    )
