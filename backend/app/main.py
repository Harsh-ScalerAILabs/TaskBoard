from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import migrate
from .auth.provision import ensure_first_admin
from .config import get_settings
from .database import get_engine, session_factory
from .middleware.errors import exception_handlers
from .middleware.security import same_origin_writes
from .routes import router
from .slack.command import start_slack_commands
from .slack.worker import start_slack_worker


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    # Local development migrates on start. DATABASE_MIGRATE=off leaves it to `pnpm db:migrate`
    # for a runtime login that cannot change the schema.
    if settings.database_migrate != "off":
        migrate.upgrade(get_engine())
    with session_factory().begin() as db:
        ensure_first_admin(db)
    # The worker runs only when sending is explicitly enabled and a token is set.
    stop = start_slack_worker(
        session_factory(),
        settings.slack_bot_token.get_secret_value() if settings.slack_ready else "",
        settings.slack_recipients,
        settings.public_origin,
    )
    # `/taskboard` in Slack: only with sending on, a bot token and an app-level token.
    app_token = settings.slack_app_token.get_secret_value()
    stop_commands = start_slack_commands(
        session_factory(),
        app_token if settings.slack_ready and app_token.startswith("xapp-") else "",
        settings.slack_bot_token.get_secret_value(),
        settings.slack_recipients,
        settings.public_origin,
    )
    try:
        yield
    finally:
        stop_commands()
        stop()
        get_engine().dispose()


app = FastAPI(
    title="TaskBoard API",
    version="0.1.0",
    lifespan=lifespan,
    exception_handlers=exception_handlers,
)
app.middleware("http")(same_origin_writes)
app.include_router(router)
