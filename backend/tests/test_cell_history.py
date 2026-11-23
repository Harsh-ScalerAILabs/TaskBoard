from tests.test_api import Api


def test_cell_history_lists_edits_newest_first_with_who_and_when(client, database_url):
    api = Api(client)
    admin = api.login("admin@example.test", "test-password-long")[1]
    api.write("member", {"name": "Asha", "email": "asha@example.test", "teamId": 1}, admin)
    asha = next(m for m in api.data("state", admin)["members"] if m["name"] == "Asha")["id"]
    day = "2026-12-01"
    for value in ("AWS", "AWS", "Docs", ""):
        cell = {"memberId": asha, "day": day, "value": value}
        assert api.write("cells", {"cells": [cell]}, admin)[0] == 200
    # A paste naming the cell twice records only its last value.
    twice = [
        {"memberId": asha, "day": day, "value": "x"},
        {"memberId": asha, "day": day, "value": "QA"},
    ]
    assert api.write("cells", {"cells": twice}, admin)[0] == 200
    star = {"memberId": asha, "day": day, "value": "QA", "priority": True}
    assert api.write("cells", {"cells": [star]}, admin)[0] == 200
    # Another cell's edits never show up here.
    other = {"memberId": asha, "day": "2026-12-02", "value": "Other"}
    assert api.write("cells", {"cells": [other]}, admin)[0] == 200

    edits = api.data(f"cells/history?memberId={asha}&day={day}", admin)["edits"]
    assert [(e["before"], e["after"], e["priority"]) for e in edits] == [
        ("QA", "QA", True),
        ("", "QA", False),
        ("Docs", "", False),
        ("AWS", "Docs", False),
        (None, "AWS", False),
    ]
    assert edits[0]["priorityChanged"] and not edits[1]["priorityChanged"]
    assert all(e["actor"] == "Workspace admin" and e["created"] for e in edits)

    assert api.status(f"cells/history?memberId={asha}&day=nope", None, admin) == 400
    assert api.status(f"cells/history?memberId={asha}&day={day}") == 401
    empty = api.data(f"cells/history?memberId={asha}&day=2026-12-09", admin)
    assert empty == {"edits": []}
