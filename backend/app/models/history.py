from sqlalchemy import BigInteger, ForeignKey, Identity, Index, Integer, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base

# UTC timestamp text, matching the format the original server wrote.
NOW = text("to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')")


class AuditEntry(Base):
    __tablename__ = "audit"
    id: Mapped[int] = mapped_column(Integer, Identity(always=False), primary_key=True)
    actor: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # The endpoint path as originally recorded, e.g. "/api/cells".
    action: Mapped[str] = mapped_column(Text)
    # The request body as JSON, without passwords.
    details: Mapped[str] = mapped_column(Text)
    created: Mapped[str] = mapped_column(Text, server_default=NOW)


class Notification(Base):
    """A task change waiting to be DMed on Slack, queued in the same transaction as the edit."""

    __tablename__ = "notifications"
    # The delivery worker looks up due messages by status and next attempt.
    __table_args__ = (Index("notification_delivery", "status", "nextattempt"),)
    id: Mapped[str] = mapped_column(Text, primary_key=True)
    seq: Mapped[int] = mapped_column(BigInteger, Identity(always=False), unique=True)
    member_id: Mapped[int] = mapped_column("memberid", ForeignKey("members.id"))
    email: Mapped[str] = mapped_column(Text)
    day: Mapped[str] = mapped_column(Text)
    old_value: Mapped[str] = mapped_column("oldvalue", Text)
    new_value: Mapped[str] = mapped_column("newvalue", Text)
    actor: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'pending'"))
    attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # Milliseconds since the epoch; also the lease expiry while a message is sending.
    next_attempt: Mapped[int] = mapped_column("nextattempt", BigInteger, server_default=text("0"))
    error: Mapped[str | None] = mapped_column(Text)
    slack_ts: Mapped[str | None] = mapped_column("slackts", Text)
    old_priority: Mapped[int] = mapped_column("oldpriority", Integer, server_default=text("0"))
    new_priority: Mapped[int] = mapped_column("newpriority", Integer, server_default=text("0"))
    created: Mapped[str] = mapped_column(Text, server_default=NOW)
