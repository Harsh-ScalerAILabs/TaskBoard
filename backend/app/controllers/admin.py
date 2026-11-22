from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin_read
from ..database import get_db
from ..middleware.auth import current_user
from ..schemas import Body, json_body
from ..services import admin
from ..services.workspace import mutate


def people(
    account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")
):
    require_admin_read(account)
    return admin.people(db, account)


def audit(
    account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")
):
    require_admin_read(account)
    return admin.audit_log(db)


def users(
    account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")
):
    require_admin_read(account)
    return admin.accounts(db)


def add_user(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(db, account, "/api/users", body, lambda: admin.add_account(db, account, body))


def user_access(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/user-access", body, lambda: admin.change_access(db, account, body)
    )


def designations(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/designations",
        body,
        lambda: admin.manage_designations(db, account, body),
    )


def employment_types(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/employment-types",
        body,
        lambda: admin.manage_employment_types(db, account, body),
    )
