"""`/taskboard` in Slack: parsing, the private reply, the allowlist, Socket Mode wiring."""

import json
from datetime import date
from types import SimpleNamespace

import pytest

from app.slack import command
from app.slack.command import NOT_ENABLED, answer, parse_day, reply_blocks

TODAY = date(2026, 11, 23)
ALLOWED = frozenset({"harsh.ranjan@scalerailabs.com"})


def test_the_command_text_picks_the_day():
    assert parse_day("", TODAY) == TODAY
    assert parse_day("  Today ", TODAY) == TODAY
    assert parse_day("tomorrow", TODAY) == date(2026, 11, 24)
    assert parse_day("yesterday", TODAY) == date(2026, 11, 22)
    assert parse_day("2026-12-01", TODAY) == date(2026, 12, 1)
    with pytest.raises(ValueError):
        parse_day("next week", TODAY)


def test_the_reply_shows_the_date_and_each_categorys_tasks():
    rows = [
        {"section": "Devs", "value": "AWS / Docs"},
        {"section": "QA", "value": ""},
        {"section": "Platform", "value": "Sick LEAVE"},
    ]
    blocks = reply_blocks("2026-11-23", rows, "http://localhost:3002")
    shown = json.dumps(blocks)
    assert blocks[1]["type"] == "header"
    assert "Monday, 23 November 2026" in blocks[1]["text"]["text"]
    assert "Devs\\n>*AWS / Docs*" in shown
    assert "QA\\n>_Nothing assigned_" in shown
    assert ":palm_tree:" in shown and "Sick LEAVE" in shown
    assert "Open TaskBoard" in shown
    # One category: no category label; no link when the setting is off.
    single = json.dumps(reply_blocks("2026-11-23", rows[:1]))
    assert "Devs" not in single and "Open TaskBoard" not in single
    # Text a person typed can't become a Slack link or mention.
    tricky = json.dumps(reply_blocks("2026-11-23", [{"section": "D", "value": "<!here> & co"}]))
    assert "&lt;!here&gt; &amp; co" in tricky


def test_people_not_on_the_allowlist_get_a_private_not_enabled_reply():
    looked_up = []

    def rows(email, day):
        looked_up.append((email, day))
        return []

    for email in (None, "someone.else@scalerailabs.com"):
        reply = answer("", email, ALLOWED, rows, "", TODAY)
        assert reply == {"response_type": "ephemeral", "text": NOT_ENABLED}
    assert looked_up == []  # nothing is read for them


def test_an_allowed_person_gets_their_tasks_privately():
    def rows(email, day):
        assert (email, day) == ("harsh.ranjan@scalerailabs.com", "2026-11-24")
        return [{"section": "Devs", "value": "Release"}]

    reply = answer("tomorrow", "Harsh.Ranjan@scalerailabs.com", ALLOWED, rows, "", TODAY)
    assert reply["response_type"] == "ephemeral"
    assert reply["text"] == "Your tasks for Tuesday, 24 November 2026: Devs: Release"
    assert ">*Release*" in json.dumps(reply["blocks"])
    bad = answer("someday", "harsh.ranjan@scalerailabs.com", ALLOWED, rows, "", TODAY)
    assert bad["response_type"] == "ephemeral" and "didn't understand" in bad["text"]
    # Not on the sheet at all.
    empty = answer("", "harsh.ranjan@scalerailabs.com", None, lambda e, d: [], "", TODAY)
    assert "not on the TaskBoard sheet" in empty["text"]


def test_task_rows_reads_every_category_a_person_is_in(migrated):
    from sqlalchemy import insert

    from app.models import Assignment, Member, Team
    from app.slack.command import task_rows

    with migrated.begin() as db:
        teams = {t.section: t.id for t in db.query(Team).all()}
        first = db.execute(
            insert(Member)
            .values(name="Asha", email="asha@example.test", team_id=teams["Devs"])
            .returning(Member.id)
        ).scalar_one()
        copy = db.execute(
            insert(Member)
            .values(name="Asha", email="asha@example.test", team_id=teams["QA"], copy_of=first)
            .returning(Member.id)
        ).scalar_one()
        db.execute(insert(Assignment).values(member_id=first, day="2026-11-23", value="AWS"))
        db.execute(insert(Assignment).values(member_id=copy, day="2026-11-24", value="QA pass"))
    with migrated() as db:
        assert task_rows(db, "ASHA@example.test", "2026-11-23") == [
            {"section": "Devs", "value": "AWS"},
            {"section": "QA", "value": ""},
        ]
        assert task_rows(db, "nobody@example.test", "2026-11-23") == []


def test_socket_mode_acknowledges_then_replies_privately(monkeypatch, migrated):
    sent, posted = [], []

    class FakeClient:
        def __init__(self):
            self.socket_mode_request_listeners = []
            self.web_client = SimpleNamespace(
                users_info=lambda user: {"user": {"profile": {"email": "someone@x.test"}}}
            )

        def send_socket_mode_response(self, response):
            sent.append(response.envelope_id)

        def connect(self):
            pass

        def close(self):
            pass

    fake = FakeClient()
    monkeypatch.setattr(command.httpx, "post", lambda url, json, timeout: posted.append(json))
    stop = command.start_slack_commands(
        migrated, "xapp-test", "xoxb-test", ALLOWED, "", client_factory=lambda: fake
    )
    request = SimpleNamespace(
        type="slash_commands",
        envelope_id="env-1",
        payload={"text": "", "user_id": "U1", "response_url": "https://hooks.slack.com/x"},
    )
    fake.socket_mode_request_listeners[0](fake, request)
    assert sent == ["env-1"]  # acknowledged
    assert posted == [{"response_type": "ephemeral", "text": NOT_ENABLED}]  # not on the list
    # Other events are ignored; a response URL outside Slack is never called.
    fake.socket_mode_request_listeners[0](fake, SimpleNamespace(type="events_api"))
    request.payload["response_url"] = "https://example.com/steal"
    fake.socket_mode_request_listeners[0](fake, request)
    assert len(posted) == 1
    stop()


def test_without_both_tokens_nothing_connects():
    assert command.start_slack_commands(None, "", "xoxb-test", None, "")() is None
    assert command.start_slack_commands(None, "xapp-test", "", None, "")() is None
