from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account
from ..database import get_db
from ..middleware.auth import current_user
from ..schemas import Body, json_body
from ..services import categories
from ..services.workspace import mutate


def create(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/categories", body, lambda: categories.create(db, account, body)
    )


def remove(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    """Deletes a category, moving its people to `moveTo` unless they appear elsewhere."""
    return mutate(
        db, account, "/api/categories/delete", body, lambda: categories.remove(db, account, body)
    )


def rename(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/categories/rename", body, lambda: categories.rename(db, account, body)
    )


def pin(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/categories/pin", body, lambda: categories.pin(db, account, body)
    )


def editors(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    """Replaces the list of people who may edit this one category."""
    return mutate(
        db,
        account,
        "/api/categories/editors",
        body,
        lambda: categories.set_editors(db, account, body),
    )


def order(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/category-order", body, lambda: categories.reorder(db, account, body)
    )
