import json
import threading

import pytest
from sqlalchemy import func, insert, select

from app.models import Member, Notification
from app.services.workspace import members
from app.slack.client import SlackError, slack_client
from app.slack.queue import queue_changes
from app.slack.worker import deliver_next

CELL = {"memberId": 1, "day": "2026-11-05", "value": "New task"}


@pytest.fixture
def fixture(migrated):
    """Runs with a fresh database holding one member (id 1)."""

    def setup(email: str):
        with migrated.begin() as db:
            db.execute(insert(Member).values(name="Person", email=email, team_id=1))
        with migrated() as db:
            return members(db)

    return migrated, setup


def count(sessions) -> int:
    with sessions() as db:
        return db.scalar(select(func.count()).select_from(Notification))


def rows(sessions) -> list[Notification]:
    with sessions() as db:
        return list(db.scalars(select(Notification).order_by(Notification.seq)))


def queue(sessions, people, before, cells, actor, before_priority=None):
    with sessions.begin() as db:
        queue_changes(db, people, before, cells, actor, before_priority)


class Fake:
    def __init__(self, status=200, body=None, headers=None):
        self.status_code = status
        self.headers = headers or {}
        self._body = body

    def json(self):
        return self._body


def test_only_real_changes_queue_paste_keys_collapse_and_rollback_removes_events(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    queue(sessions, people, {"1:2026-11-05": "New task"}, [CELL], "Lead")
    assert count(sessions) == 0
    queue(sessions, people, {}, [{**CELL, "value": "intermediate"}, CELL], "Lead")
    assert count(sessions) == 1
    assert rows(sessions)[0].new_value == "New task"
    with pytest.raises(RuntimeError, match="rollback"):
        with sessions.begin() as db:
            queue_changes(db, people, {}, [{**CELL, "day": "2026-11-06"}], "Lead")
            raise RuntimeError("rollback")
    assert count(sessions) == 1


def test_slack_looks_up_exact_email_and_sends_a_private_plain_text_task_change(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    calls = []
    responses = [
        {"ok": True, "user": {"id": "U123"}},
        {"ok": True, "channel": {"id": "D456"}},
        {"ok": True, "ts": "123.45"},
    ]

    def fetch(method, url, headers, body):
        calls.append({"url": url, "body": body})
        return Fake(body=responses.pop(0))

    send = slack_client("fake-token", fetch)
    queue(sessions, people, {"1:2026-11-05": "Old task"}, [{**CELL, "priority": True}], "Lead")
    assert deliver_next(sessions, send, 100) is True
    assert calls[0]["url"].endswith("users.lookupByEmail?email=person%40example.com")
    assert json.loads(calls[1]["body"]) == {"users": "U123"}
    message = json.loads(calls[2]["body"])
    assert message["channel"] == "D456"
    assert message["mrkdwn"] is False
    assert "Before: Old task" in message["text"]
    assert "Now: New task" in message["text"]
    assert "Updated by Lead" in message["text"]
    assert "Priority: Yes — HIGH PRIORITY" in message["text"]
    assert rows(sessions)[0].status == "sent"
    assert deliver_next(sessions, send, 100000) is False


@pytest.mark.parametrize("email", ["", "person@example.com"])
def test_missing_email_and_unmatched_slack_accounts_are_visible_blocked_messages(fixture, email):
    sessions, setup = fixture
    people = setup(email)
    queue(sessions, people, {}, [CELL], "Admin")
    calls = 0

    def send(_notification):
        nonlocal calls
        calls += 1
        raise SlackError("users_not_found")

    deliver_next(sessions, send, 100)
    event = rows(sessions)[0]
    assert event.status == "blocked"
    assert event.error == ("users_not_found" if email else "missing_email")
    assert calls == (1 if email else 0)


def test_rate_limits_defer_delivery_and_failed_attempts_can_be_retried_later(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    queue(sessions, people, {}, [CELL], "Admin")
    send = slack_client("fake", lambda *_: Fake(status=429, headers={"retry-after": "120"}))
    deliver_next(sessions, send, 100)
    row = rows(sessions)[0]
    assert row.status == "pending"
    assert row.next_attempt == 120100

    def must_not_call(_notification):
        raise AssertionError("Must not call")

    assert deliver_next(sessions, must_not_call, 120099) is False
    deliver_next(sessions, lambda _notification: "ok", 120100)
    assert rows(sessions)[0].status == "sent"


def test_active_delivery_lease_prevents_concurrent_workers_from_sending_twice(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    queue(sessions, people, {}, [CELL], "Admin")
    started, release = threading.Event(), threading.Event()

    def slow(_notification):
        started.set()
        release.wait(10)
        return "ok"

    first = threading.Thread(target=deliver_next, args=(sessions, slow, 100))
    first.start()
    assert started.wait(10)

    def duplicate(_notification):
        raise AssertionError("Duplicate send")

    try:
        assert deliver_next(sessions, duplicate, 101) is False
    finally:
        release.set()
        first.join(10)


def test_priority_only_changes_notify_unchanged_priority_does_not_removal_is_recorded(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    before = {"1:2026-11-05": "New task"}
    queue(sessions, people, before, [{**CELL, "priority": True}], "Lead")
    events = rows(sessions)
    assert len(events) == 1
    assert events[0].old_priority == 0
    assert events[0].new_priority == 1
    queue(sessions, people, before, [{**CELL, "priority": True}], "Lead", {"1:2026-11-05": True})
    assert count(sessions) == 1
    queue(sessions, people, before, [{**CELL, "priority": False}], "Lead", {"1:2026-11-05": True})
    events = rows(sessions)
    assert len(events) == 2
    assert events[1].old_priority == 1
    assert events[1].new_priority == 0
