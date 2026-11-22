"""The first admin account for a new workspace."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import User
from .service import create_user


def ensure_first_admin(db: Session) -> None:
    """With ADMIN_PASSWORD set and no accounts yet, create the workspace admin."""
    settings = get_settings()
    password = settings.admin_password.get_secret_value()
    if not password or db.scalar(select(User.id).limit(1)):
        return
    create_user(db, settings.admin_email, "Workspace admin", password, role="admin")
