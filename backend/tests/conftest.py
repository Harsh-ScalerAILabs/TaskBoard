"""Each test gets its own throwaway database on the local Docker Postgres (pnpm db:up)."""

import os
import secrets
from urllib.parse import urlsplit, urlunsplit

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BASE = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://taskboard:taskboard_local_only@127.0.0.1:55433/taskboard",
).replace("postgresql+psycopg://", "postgresql://")


def admin_sql(statement: str) -> None:
    with psycopg.connect(BASE, autocommit=True) as connection:
        connection.execute(statement)


@pytest.fixture
def database_url():
    """A new, empty database's URL (psycopg form); dropped after the test."""
    name = "taskboard_test_" + secrets.token_hex(6)
    admin_sql(f"CREATE DATABASE {name}")
    url = urlsplit(BASE)
    try:
        yield urlunsplit(url._replace(path="/" + name))
    finally:
        admin_sql(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)")


@pytest.fixture
def migrated(database_url):
    """Sessions on a fresh database with the full schema applied."""
    from app.migrate import upgrade

    engine = create_engine(database_url.replace("postgresql://", "postgresql+psycopg://"))
    upgrade(engine)
    try:
        yield sessionmaker(engine, expire_on_commit=False)
    finally:
        engine.dispose()


def sql(url: str, statement: str, params=()):
    with psycopg.connect(url, autocommit=True) as connection:
        cursor = connection.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


@pytest.fixture
def client(database_url, monkeypatch):
    """The API, in-process, on a fresh database with a password-login admin."""
    for key, value in {
        "DATABASE_URL": database_url,
        "ADMIN_EMAIL": "admin@example.test",
        "ADMIN_PASSWORD": "test-password-long",
        "PASSWORD_LOGIN": "1",
        "GOOGLE_CLIENT_ID": "client-test",
        "GOOGLE_CLIENT_SECRET": "secret-test",
        "ALLOWED_DOMAIN": "scalerailabs.com",
        "PUBLIC_ORIGIN": "http://127.0.0.1:3002",
        "SLACK_BOT_TOKEN": "",
    }.items():
        monkeypatch.setenv(key, value)
    from app import database
    from app.auth import login

    database.reset()
    login.attempts.clear()
    from app.main import app

    with TestClient(app, follow_redirects=False) as test_client:
        yield test_client
    database.reset()
