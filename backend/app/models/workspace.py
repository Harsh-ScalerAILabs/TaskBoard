from sqlalchemy import (
    CheckConstraint,
    Double,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base

# Column names are the lower-case forms Postgres folded the original camelCase
# identifiers to (teamId -> teamid); attributes use Python names.


class Team(Base):
    """One group within a category. A category (section) is the set of teams sharing it."""

    __tablename__ = "teams"
    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    section: Mapped[str] = mapped_column(Text)
    position: Mapped[float | None] = mapped_column(Double)
    pinned: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class Designation(Base):
    """A post such as QA Lead or MTS 1; visible only to admins."""

    __tablename__ = "designations"
    # Names are unique ignoring case (index created by migration 0001).
    __table_args__ = (Index("designations_name", text("lower(name)"), unique=True),)
    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    position: Mapped[float] = mapped_column(Double, server_default=text("0"))


class EmploymentType(Base):
    __tablename__ = "employment_types"
    __table_args__ = (Index("employment_types_name", text("lower(name)"), unique=True),)
    # A stable slug of the first name; renaming keeps it.
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    position: Mapped[float] = mapped_column(Double, server_default=text("0"))


class Member(Base):
    """A person's row in one team. Copies in other categories point at the original."""

    __tablename__ = "members"
    __table_args__ = (
        CheckConstraint("namebold IN (0,1)"),
        # Finds every copy of a person through their original row.
        Index("members_root", text("(COALESCE(copyof, id))")),
    )
    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text, server_default=text("''"))
    team_id: Mapped[int] = mapped_column("teamid", ForeignKey("teams.id"))
    position: Mapped[float] = mapped_column(Double, server_default=text("0"))
    name_bold: Mapped[int] = mapped_column("namebold", Integer, server_default=text("0"))
    copy_of: Mapped[int | None] = mapped_column("copyof", ForeignKey("members.id"))
    designation_id: Mapped[int | None] = mapped_column(
        "designationid", ForeignKey("designations.id", ondelete="SET NULL")
    )
    employment_type: Mapped[str | None] = mapped_column(
        "employmenttype",
        ForeignKey("employment_types.key", ondelete="SET NULL", name="members_employmenttype_fk"),
    )
    joined_on: Mapped[str | None] = mapped_column("joinedon", Text)


class Assignment(Base):
    __tablename__ = "assignments"
    member_id: Mapped[int] = mapped_column("memberid", ForeignKey("members.id"), primary_key=True)
    day: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[str] = mapped_column(Text)


class Priority(Base):
    __tablename__ = "priorities"
    __table_args__ = (CheckConstraint("priority IN (0,1)"),)
    member_id: Mapped[int] = mapped_column("memberid", ForeignKey("members.id"), primary_key=True)
    day: Mapped[str] = mapped_column(Text, primary_key=True)
    priority: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class CategoryEditor(Base):
    """Non-admins listed here can edit people in that one category only.

    Keyed by email so access can be granted before the person first signs in.
    """

    __tablename__ = "category_editors"
    section: Mapped[str] = mapped_column(Text, primary_key=True)
    email: Mapped[str] = mapped_column(Text, primary_key=True)


class Meta(Base):
    """Workspace counters and one-time seed markers; `revision` versions every write."""

    __tablename__ = "meta"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[int] = mapped_column(Integer)


class WorkspaceSetting(Base):
    """One workspace-wide setting; the value is JSON so each setting keeps its own shape."""

    __tablename__ = "workspace_settings"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[object] = mapped_column(JSONB)
