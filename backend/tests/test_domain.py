from app.auth.permissions import Account, can_edit
from app.services.grouping import destination, task_list
from app.utils.values import valid_day


def account(role: str, edit_sections=None, team_id=None) -> Account:
    return Account(1, "Someone", "someone@example.test", role, team_id, edit_sections or [])


def test_only_admins_edit_including_legacy_lead_accounts():
    assert can_edit(account("lead", team_id=1), None) is False
    assert can_edit(account("lead", team_id=1), None) is False
    assert can_edit(account("viewer", team_id=1), None) is False
    assert can_edit(account("admin"), None) is True


def test_category_editors_edit_only_their_categories():
    assert can_edit(account("viewer", ["QA"]), "QA") is True
    assert can_edit(account("viewer", ["QA"]), "Devs") is False
    assert can_edit(account("viewer"), "QA") is False


def test_task_counting_excludes_leave_and_unassigned_values():
    assert task_list("AWS / ClickHouse + AWS\nLeave / -") == ["AWS", "ClickHouse"]


def test_matching_assignment_moves_a_fifth_person_to_the_four_person_team():
    people = [{"id": i + 1, "teamId": 1 if i < 4 else 2, "section": "Devs"} for i in range(5)]
    values = {f"{m['id']}:2026-11-05": "Z" for m in people[:4]}
    assert destination(people, values, people[4], "2026-11-05", "z") == 1


def test_ties_other_sections_and_leave_do_not_cause_moves():
    people = [
        {"id": 1, "teamId": 1, "section": "Devs"},
        {"id": 2, "teamId": 2, "section": "Devs"},
        {"id": 3, "teamId": 3, "section": "Devs"},
        {"id": 4, "teamId": 4, "section": "QA"},
    ]
    values = {"1:d": "Z", "2:d": "Z", "4:d": "Q"}
    assert destination(people, values, people[2], "d", "Z") == 3
    assert destination(people, values, people[2], "d", "Q") == 3
    assert destination(people, values, people[2], "d", "Leave") == 3


def test_dates_must_be_real_calendar_days():
    assert valid_day("2026-02-30") is False
    assert valid_day("2024-02-29") is True
    assert valid_day("2026-02-29") is False
    assert valid_day("2026-11-05") is True
