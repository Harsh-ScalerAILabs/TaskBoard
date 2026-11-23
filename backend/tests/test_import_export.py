"""Admin bulk import of people: preview, save, matching by email, never deleting."""

from tests.test_api import Api


def login(api: Api) -> str:
    return api.login("admin@example.test", "test-password-long")[1]


def test_people_import_previews_then_saves_only_valid_rows(client, database_url):
    api = Api(client)
    admin = login(api)
    st = api.data("state", admin)
    section = st["sections"][0]
    other = st["sections"][1]
    post = st["designations"][0]["name"]
    kind = st["employmentTypes"][0]["name"]
    assert (
        api.write("member", {"name": "Asha", "email": "asha@example.test", "teamId": 1}, admin)[0]
        == 200
    )

    rows = [
        # New person.
        {"name": "Ben Ito", "email": "Ben@Example.test", "category": section, "post": post},
        # Existing person (matched by email, any case): new post, type and a new category.
        {"name": "", "email": "ASHA@example.test", "category": other, "type": kind},
        # Same email twice in one file.
        {"name": "Ben again", "email": "ben@example.test", "category": section},
        # Errors.
        {"name": "No email", "email": "", "category": section},
        {"name": "Bad category", "email": "c@example.test", "category": "Nowhere"},
        {"name": "Bad post", "email": "d@example.test", "category": section, "post": "Wizard"},
        {"name": "Bad date", "email": "e@example.test", "category": section, "joinedOn": "soon"},
        {"name": "No category", "email": "f@example.test"},
    ]
    status, preview = api.request("admin/import/people/preview", {"rows": rows}, admin)
    assert status == 200
    assert [r["status"] for r in preview["rows"]] == [
        "new",
        "update",
        "error",
        "error",
        "error",
        "error",
        "error",
        "error",
    ]
    assert preview["counts"] == {"new": 1, "update": 1, "unchanged": 0, "error": 6}
    asha = preview["rows"][1]
    assert asha["name"] == "Asha" and f"Also in {other}" in asha["changes"]
    assert "Email appears earlier" in preview["rows"][2]["reason"]
    # The preview writes nothing.
    assert len(api.data("state", admin)["members"]) == 1

    assert api.write("admin/import/people", {"rows": rows}, admin)[0] == 200
    people = {p["email"]: p for p in api.data("admin/people", admin)["people"]}
    assert set(people) == {"asha@example.test", "ben@example.test"}
    assert people["ben@example.test"]["sections"] == [section]
    assert sorted(people["asha@example.test"]["sections"]) == sorted([section, other])
    types = {t["name"]: t["key"] for t in st["employmentTypes"]}
    assert people["asha@example.test"]["employmentType"] == types[kind]

    # Importing the same file again changes nothing; nobody is ever deleted.
    again = api.request("admin/import/people/preview", {"rows": rows[:2]}, admin)[1]
    assert again["counts"]["unchanged"] == 2
    assert api.write("admin/import/people", {"rows": [rows[0]]}, admin)[0] == 200
    assert len(api.data("admin/people", admin)["people"]) == 2


def test_people_import_is_admin_only_and_validates_the_request(client, database_url):
    api = Api(client)
    admin = login(api)
    viewer_body = {"name": "V", "email": "v@example.test", "password": "viewer-password-long"}
    api.write("users", {**viewer_body, "role": "viewer"}, admin)
    viewer = api.login("v@example.test", "viewer-password-long")[1]
    rows = {"rows": [{"name": "X", "email": "x@example.test", "category": "Devs"}]}
    assert api.request("admin/import/people/preview", rows, viewer)[0] == 403
    assert api.write("admin/import/people", rows, viewer)[0] == 403
    assert api.request("admin/import/people/preview", {"rows": []}, admin)[0] == 400
    too_many = {"rows": [{"email": f"p{i}@x.test"} for i in range(2001)]}
    assert api.request("admin/import/people/preview", too_many, admin)[0] == 400
