from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account
from ..database import get_db
from ..middleware.auth import current_user
from ..schemas import Body, json_body
from ..services import members
from ..services.workspace import mutate


def save(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    """Adds a person, or edits one when `id` is given."""
    return mutate(db, account, "/api/member", body, lambda: members.save_member(db, account, body))


def profile(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/member-profile", body, lambda: members.save_profile(db, account, body)
    )


def access(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/member-access", body, lambda: members.save_access(db, account, body)
    )


def move(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/members/move",
        body,
        lambda: members.move_or_copy(db, account, body, copy=False),
    )


def copy(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db,
        account,
        "/api/members/copy",
        body,
        lambda: members.move_or_copy(db, account, body, copy=True),
    )
