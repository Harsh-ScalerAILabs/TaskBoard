from fastapi import Depends
from sqlalchemy.orm import Session

from ..auth.permissions import Account
from ..database import get_db
from ..middleware.auth import current_user
from ..schemas import Body, json_body
from ..services import sheet, workspace
from ..services.workspace import mutate


def state(
    account: Account = Depends(current_user), db: Session = Depends(get_db, scope="function")
):
    """Everything the sheet shows, in one read."""
    return workspace.state(db, account)


def cells(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(db, account, "/api/cells", body, lambda: sheet.save_cells(db, account, body))


def member_format(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(
        db, account, "/api/member-format", body, lambda: sheet.format_name(db, account, body)
    )


def reorder(
    body: Body = Depends(json_body),
    account: Account = Depends(current_user),
    db: Session = Depends(get_db, scope="function"),
):
    return mutate(db, account, "/api/reorder", body, lambda: sheet.reorder(db, account, body))
