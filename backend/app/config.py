from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    database_url: str = (
        "postgresql+psycopg://taskboard:taskboard_local_only@127.0.0.1:55433/taskboard"
    )
    database_pool_size: int = 10
    # "off" skips migrations at startup, for a runtime login that cannot change the schema.
    database_migrate: str = "on"
    public_origin: str = "http://localhost:3002"
    # Google sign-in, restricted to one Workspace domain.
    allowed_domain: str = "scalerailabs.com"
    google_client_id: str = ""
    google_client_secret: SecretStr = SecretStr("")
    # Password sign-in stays off unless PASSWORD_LOGIN=1 (used by tests and local scripts).
    password_login: bool = False
    # Creates the first admin account when the users table is empty.
    admin_email: str = "admin@localhost"
    admin_password: SecretStr = SecretStr("")
    # Bot token (xoxb-) that DMs people when their task changes. Empty disables delivery.
    slack_bot_token: SecretStr = SecretStr("")
    # Off unless set to 1: no Slack message is ever sent, even with a token. Changes keep
    # queueing in the database and are delivered only after this is turned on.
    slack_send_enabled: bool = False
    # Comma-separated emails. When set, only these people are ever messaged (or even looked up
    # in Slack); everyone else's change is marked blocked with "recipient_not_allowed".
    slack_allowed_recipients: str = ""
    # App-level token (xapp-, connections:write) for `/taskboard` over Socket Mode. Empty, or
    # sending switched off, leaves the command disconnected.
    slack_app_token: SecretStr = SecretStr("")

    @field_validator("database_url")
    @classmethod
    def postgres_only(cls, value: str) -> str:
        # Older environments use postgres:// URLs; SQLAlchemy needs the psycopg driver named.
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                value = "postgresql+psycopg://" + value[len(prefix) :]
        if not value.startswith("postgresql+psycopg://"):
            raise ValueError("DATABASE_URL must use PostgreSQL")
        return value

    @field_validator("allowed_domain")
    @classmethod
    def lower_domain(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("public_origin")
    @classmethod
    def validate_origin(cls, value: str) -> str:
        url = urlsplit(value)
        if url.path not in ("", "/") or url.query or url.fragment or url.username:
            raise ValueError("PUBLIC_ORIGIN must be an origin without a path or credentials")
        return value.rstrip("/")

    @property
    def secure_cookies(self) -> bool:
        return self.public_origin.startswith("https://")

    @property
    def session_cookie(self) -> str:
        return "__Host-taskboard_session" if self.secure_cookies else "taskboard_session"

    @property
    def google_redirect_uri(self) -> str:
        return f"{self.public_origin}/api/v1/auth/google/callback"

    @property
    def google_ready(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret.get_secret_value())

    @property
    def slack_recipients(self) -> frozenset[str] | None:
        emails = {e.strip().lower() for e in self.slack_allowed_recipients.split(",") if e.strip()}
        return frozenset(emails) if emails else None

    @property
    def slack_ready(self) -> bool:
        return self.slack_send_enabled and bool(self.slack_bot_token.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()
