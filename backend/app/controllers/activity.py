from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin_read
from ..database import get_db
from ..middleware.auth import current_user
from ..services import activity


def timeline(
    kind: str | None = None,
    q: str | None = None,
    limit: str | None = None,
    before: str | None = None,
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    require_admin_read(account)
    return activity.timeline(db, kind, q, limit, before)
