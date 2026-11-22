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
    assert message["text"] == "Your task for Thursday, 5 November 2026 changed: New task"
    shown = json.dumps(message["blocks"])
    assert [b["type"] for b in message["blocks"][:2]] == ["divider", "header"]
    assert "Thursday, 5 November 2026" in message["blocks"][1]["text"]["text"]
    assert "~Old task~" in shown and ">*New task*" in shown
    # Not shown: who changed it, priority, or the update id.
    for hidden in ("Lead", "riority", rows(sessions)[0].id):
        assert hidden not in shown and hidden not in message["text"]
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


def test_recipient_allowlist_blocks_everyone_else_without_contacting_slack(fixture):
    sessions, setup = fixture
    people = setup("someone.else@scalerailabs.com")
    queue(sessions, people, {}, [CELL], "Admin")

    def must_not_call(_notification):
        raise AssertionError("Slack must not be contacted for a recipient off the allowlist")

    allowed = frozenset({"harsh.ranjan@scalerailabs.com"})
    assert deliver_next(sessions, must_not_call, 100, allowed) is True
    blocked = rows(sessions)[0]
    assert (blocked.status, blocked.error) == ("blocked", "recipient_not_allowed")


def test_recipient_on_the_allowlist_is_delivered(fixture):
    sessions, setup = fixture
    people = setup("Harsh.Ranjan@scalerailabs.com")
    queue(sessions, people, {}, [CELL], "Admin")
    sent = []
    allowed = frozenset({"harsh.ranjan@scalerailabs.com"})
    assert deliver_next(sessions, lambda n: sent.append(n["email"]) or "ts1", 100, allowed)
    assert sent == ["harsh.ranjan@scalerailabs.com"]
    assert rows(sessions)[0].status == "sent"


def test_slack_stays_off_unless_sending_is_enabled():
    from app.config import Settings

    with_token = {"slack_bot_token": "xoxb-test", "_env_file": None}
    assert Settings(**with_token).slack_ready is False
    assert Settings(**with_token, slack_send_enabled=True).slack_ready is True
    assert Settings(
        slack_allowed_recipients=" A@x.com, b@x.com ", _env_file=None
    ).slack_recipients == {
        "a@x.com",
        "b@x.com",
    }


def test_a_new_message_is_delivered_at_once_not_at_the_next_idle_check(fixture, monkeypatch):
    import asyncio
    import time

    from app.slack import worker

    sessions, setup = fixture
    people = setup("harsh.ranjan@scalerailabs.com")
    sent: list[float] = []
    monkeypatch.setattr(worker, "slack_client", lambda *_a, **_k: lambda n: sent.append(1) or "ts")
    monkeypatch.setattr(worker, "IDLE_SECONDS", 30)

    async def scenario() -> float:
        stop = worker.start_slack_worker(sessions, "xoxb-test")
        await asyncio.sleep(0.3)  # the worker finds nothing and goes idle
        queue(sessions, people, {}, [CELL], "Admin")
        started = time.monotonic()
        worker.wake()
        while not sent and time.monotonic() - started < 5:
            await asyncio.sleep(0.02)
        stop()
        return time.monotonic() - started

    elapsed = asyncio.run(scenario())
    assert sent == [1]
    assert elapsed < 2  # well before the 30-second idle check


def test_a_task_that_continues_from_the_previous_day_sends_nothing(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    monday = {"1:2026-11-02": "Crazyyyy"}
    # Same task as the day before (any capitalisation or spacing): no message.
    queue(
        sessions, people, monday, [{"memberId": 1, "day": "2026-11-03", "value": " crazyyyy "}], "A"
    )
    assert count(sessions) == 0
    # A different task from the day before is news.
    queue(sessions, people, monday, [{"memberId": 1, "day": "2026-11-03", "value": "Docs"}], "A")
    assert count(sessions) == 1
    # Clearing a day is still a change worth telling.
    queue(
        sessions,
        people,
        {**monday, "1:2026-11-03": "Docs"},
        [{"memberId": 1, "day": "2026-11-03", "value": ""}],
        "A",
    )
    assert count(sessions) == 2


def test_a_fill_across_days_only_notifies_the_first_day_of_the_run(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    fill = [{"memberId": 1, "day": f"2026-11-0{d}", "value": "AWS"} for d in (2, 3, 4, 5)]
    queue(sessions, people, {}, fill, "A")
    assert [r.day for r in rows(sessions)] == ["2026-11-02"]


def test_a_new_person_is_told_about_their_very_first_task(fixture):
    sessions, setup = fixture
    people = setup("new.joiner@example.com")
    # No history at all: the first task ever is news.
    queue(sessions, people, {}, [{"memberId": 1, "day": "2026-11-23", "value": "Onboarding"}], "A")
    first = rows(sessions)
    assert len(first) == 1 and (first[0].old_value, first[0].new_value) == ("", "Onboarding")


def test_a_new_task_after_a_different_one_is_always_news(fixture):
    sessions, setup = fixture
    people = setup("person@example.com")
    history = {"1:2026-11-02": "AWS", "1:2026-11-03": "AWS"}
    queue(sessions, people, history, [{"memberId": 1, "day": "2026-11-04", "value": "Evals"}], "A")
    queue(sessions, people, history, [{"memberId": 1, "day": "2026-11-03", "value": "QA"}], "A")
    assert [(r.day, r.new_value) for r in rows(sessions)] == [
        ("2026-11-04", "Evals"),
        ("2026-11-03", "QA"),
    ]
