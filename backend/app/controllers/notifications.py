from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin_read
from ..database import get_db
from ..middleware.auth import current_user
from ..schemas import Body, json_body
from ..services import notifications
from ..services.workspace import mutate


def summary(
    account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")
):
    require_admin_read(account)
    return notifications.summary(db)


def retry(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/notifications/retry",
        body,
        lambda: notifications.retry(db, account, body),
    )
