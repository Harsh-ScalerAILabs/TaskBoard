from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..auth.permissions import Account
from ..database import get_db
from ..middleware.auth import current_user
from ..middleware.errors import fail
from ..schemas import Body, json_body


def health(db: Session = Depends(get_db, scope="function")):
    """Container health check: confirms the API can reach the database."""
    db.execute(text("SELECT 1"))
    return {"ok": True}


def not_found(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
):
    # Unknown API paths answer only to signed-in people, as before: 401, then 404.
    raise fail(404, "Not found")
