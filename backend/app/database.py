from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from .config import get_settings


@lru_cache
def get_engine() -> Engine:
    # Created on first use, so tests can point DATABASE_URL at a throwaway database first.
    settings = get_settings()
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=settings.database_pool_size,
        max_overflow=0,
        pool_timeout=10,
        # Replaces connections before network middleboxes silently drop idle ones.
        pool_recycle=1800,
        connect_args={"connect_timeout": 10, "application_name": "taskboard-api"},
    )


@lru_cache
def session_factory() -> sessionmaker[Session]:
    return sessionmaker(get_engine(), expire_on_commit=False)


def reset() -> None:
    """Forget the engine and settings, e.g. after a test changes DATABASE_URL."""
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    session_factory.cache_clear()
    get_settings.cache_clear()


def get_db() -> Generator[Session]:
    # Routes use function scope: the transaction commits before a success response is sent,
    # and any error rolls the whole request back (a failed write leaves nothing behind).
    with session_factory()() as session:
        try:
            yield session
        except BaseException:
            session.rollback()
            raise
        session.commit()
        # A committed task change: deliver its Slack message now, not at the next poll.
        if session.info.pop("slack_queued", False):
            from .slack.worker import wake

            wake()
