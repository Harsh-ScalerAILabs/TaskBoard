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


def held(account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    require_admin_read(account)
    return notifications.held(db)


def release(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/notifications/release",
        body,
        lambda: notifications.release(db, account, body),
    )


def set_slack_mode(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/settings/slack", body, lambda: notifications.set_mode(db, account, body)
    )


def save_settings(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    from ..services import settings

    return mutate(db, account, "/api/settings", body, lambda: settings.save(db, account, body))
