"""Brings the database schema up to date. `python -m app.migrate` runs it on its own."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine

BACKEND = Path(__file__).resolve().parent.parent


def upgrade(engine: Engine) -> None:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")


if __name__ == "__main__":
    from .database import get_engine

    upgrade(get_engine())
    print("Database schema is up to date.")
