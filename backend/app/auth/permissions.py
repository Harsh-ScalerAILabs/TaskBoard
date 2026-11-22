from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..middleware.errors import fail
from ..models import CategoryEditor


@dataclass
class Account:
    """The signed-in person, with the categories they may edit."""

    id: int
    name: str
    email: str
    role: str
    team_id: int | None
    # Empty for admins, who edit everything.
    edit_sections: list[str] = field(default_factory=list)

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    def record(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "teamId": self.team_id,
            "editSections": self.edit_sections,
        }


def can_edit(account: Account, section: str | None) -> bool:
    """Admins edit everything; anyone else only the categories they were given edit access to.

    Legacy "lead" accounts have no special rights.
    """
    return account.is_admin or section in account.edit_sections


def edit_sections_for(db: Session, email: str) -> list[str]:
    return list(
        db.scalars(
            select(CategoryEditor.section).where(CategoryEditor.email == func.lower(email or ""))
        )
    )


def require_admin(account: Account) -> None:
    if not account.is_admin:
        raise fail(403, "Only admins can manage teams and people")


def require_admin_read(account: Account) -> None:
    if not account.is_admin:
        raise fail(403, "Admin only")
