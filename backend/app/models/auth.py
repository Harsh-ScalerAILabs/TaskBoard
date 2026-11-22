from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("role IN ('admin','lead','viewer')"),)
    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    email: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    # "lead" is a legacy role: such accounts are treated like Non-admins.
    role: Mapped[str] = mapped_column(Text)
    team_id: Mapped[int | None] = mapped_column("teamid", ForeignKey("teams.id"))
    # Google-only accounts store salt "google" and an unusable random hash.
    salt: Mapped[str] = mapped_column(Text)
    hash: Mapped[str] = mapped_column(Text)


class LoginSession(Base):
    __tablename__ = "sessions"
    # SHA-256 of the browser's token; the token itself is never stored.
    token: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[int] = mapped_column("userid", ForeignKey("users.id"))
    # Milliseconds since the epoch, as written by the original server.
    expires: Mapped[int] = mapped_column(BigInteger)
