"""Authentication, role boundaries, atomic edits, conflict detection and audit, end to end."""

import base64
import json
import time
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from .conftest import sql


@pytest.fixture
def client(database_url, monkeypatch):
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


class Api:
    def __init__(self, client: TestClient):
        self.client = client

    def request(self, path: str, body=None, token: str = ""):
        headers = {"content-type": "application/json"}
        if token:
            headers["authorization"] = f"Bearer {token}"
        self.client.cookies.clear()
        if body is None:
            response = self.client.get(f"/api/v1/{path}", headers=headers)
        else:
            response = self.client.post(
                f"/api/v1/{path}", headers=headers, content=json.dumps(body)
            )
        return response.status_code, response.json()

    def status(self, path, body=None, token=""):
        return self.request(path, body, token)[0]

    def data(self, path, token=""):
        return self.request(path, None, token)[1]

    def login(self, email, password):
        status, data = self.request("login", {"email": email, "password": password})
        return status, data.get("token", "")

    def write(self, path, body, token):
        current = self.data("state", token)
        return self.request(path, {**body, "revision": current["revision"]}, token)


def test_authentication_role_boundaries_atomic_edits_conflict_detection_and_audit(
    client, database_url, monkeypatch
):
    api = Api(client)
    w = api.write
    assert api.status("state") == 401
    admin = api.login("admin@example.test", "test-password-long")[1]

    def write(path, body, token=admin):
        return w(path, body, token)

    assert write("member", {"name": "Alice", "teamId": 1})[0] == 200
    assert write("member", {"name": "Bob", "teamId": 2})[0] == 200
    assert (
        write(
            "users",
            {
                "name": "Lead",
                "email": "lead@example.test",
                "password": "lead-password-long",
                "role": "viewer",
                "teamId": 1,
            },
        )[0]
        == 200
    )
    assert (
        write(
            "users",
            {
                "name": "Viewer",
                "email": "viewer@example.test",
                "password": "viewer-password-long",
                "role": "viewer",
            },
        )[0]
        == 200
    )
    sql(
        database_url, "UPDATE users SET role='lead',teamId=1 WHERE email=%s", ("lead@example.test",)
    )
    lead = api.login("lead@example.test", "lead-password-long")[1]
    viewer = api.login("viewer@example.test", "viewer-password-long")[1]
    cell = {"memberId": 1, "day": "2026-11-05", "value": "Z"}
    assert write("cells", {"cells": [cell]}, viewer)[0] == 403
    assert write("cells", {"cells": [cell]}, lead)[0] == 403
    assert write("cells", {"cells": [cell]}, admin)[0] == 200
    initial_notifications = len(api.data("notifications", admin)["items"])
    assert initial_notifications == 1
    assert api.status("notifications", None, lead) == 403
    assert write("cells", {"cells": [cell]}, lead)[0] == 403
    assert write("cells", {"cells": [cell]}, admin)[0] == 200
    assert len(api.data("notifications", admin)["items"]) == initial_notifications
    assert (
        write("cells", {"cells": [{**cell, "value": "CHANGED"}, {**cell, "memberId": 2}]}, lead)[0]
        == 403
    )
    assert api.data("state", lead)["assignments"]["1:2026-11-05"] == "Z"
    assert len(api.data("notifications", admin)["items"]) == initial_notifications
    assert write("member", {"name": "Eve", "teamId": 1}, lead)[0] == 403
    alice_update = {"id": 1, "name": "Alice Updated", "email": "alice@example.test", "teamId": 1}
    assert write("member", alice_update, lead)[0] == 403
    assert write("member", alice_update, admin)[0] == 200
    assert write("member", {"id": 1, "name": "Alice Updated", "teamId": 2}, lead)[0] == 403
    assert write("member", {"id": 2, "name": "Unauthorized change", "teamId": 2}, lead)[0] == 403
    assert write("member", {"id": 1, "name": "Viewer change", "teamId": 1}, viewer)[0] == 403
    assert next(m for m in api.data("state", lead)["members"] if m["id"] == 1)["name"] == (
        "Alice Updated"
    )
    assert api.status("cells", {"cells": [cell], "revision": 0}, admin) == 409
    assert api.status("audit", None, lead) == 403
    audit = api.data("audit", admin)
    assert len(audit) >= 5
    assert "password-long" not in json.dumps(audit)

    # Team creation/editing has been removed, including direct API access.
    assert write("team", {"name": "New team", "section": "Devs"})[0] == 404
    assert write("team", {"id": 1, "name": "Renamed", "section": "Devs"})[0] == 404
    second = sql(
        database_url,
        "INSERT INTO teams(name,section) VALUES(%s,%s) RETURNING id",
        ("Legacy group", "Devs"),
    )[0][0]
    for name in ["Cora", "Dan", "Emi"]:
        assert write("member", {"name": name, "teamId": 1})[0] == 200
    assert write("reorder", {"ids": [2], "teamId": second})[0] == 200
    current = api.data("state", admin)
    bob = next(m for m in current["members"] if m["id"] == 2)
    assert bob["teamId"] == second
    assert bob["position"] == max(m["position"] for m in current["members"])
    assert write("reorder", {"ids": [1]})[0] == 400
    assert write("cells", {"cells": [{**cell, "day": "2026-02-30"}]})[0] == 400
    peers = [m for m in current["members"] if m["teamId"] == 1]
    assert write("cells", {"cells": [{**cell, "memberId": m["id"]} for m in peers]})[0] == 200
    # A lead cannot cause an automatic move beyond their own scope; the write rolls back.
    assert (
        write(
            "users",
            {
                "name": "Second lead",
                "email": "second@example.test",
                "password": "second-password-long",
                "role": "viewer",
                "teamId": second,
            },
        )[0]
        == 200
    )
    second_lead = api.login("second@example.test", "second-password-long")[1]
    grouped_cell = {**cell, "memberId": 2}
    assert write("cells", {"cells": [grouped_cell], "autoGroup": True}, second_lead)[0] == 403
    assert "2:2026-11-05" not in api.data("state", admin)["assignments"]
    status, grouped = write("cells", {"cells": [grouped_cell], "autoGroup": True})
    assert status == 200
    assert grouped["moves"] == [{"memberId": 2, "from": second, "to": 1}]
    current = api.data("state", admin)
    assert next(m for m in current["members"] if m["id"] == 2)["teamId"] == 1
    assert current["assignments"]["2:2026-11-05"] == "Z"
    # Scope follows current membership, rather than being cached in the lead's session.
    changed = {**cell, "memberId": 2, "value": "changed"}
    assert write("cells", {"cells": [changed]}, second_lead)[0] == 403

    assert write("member", {"id": 999, "name": "Missing", "teamId": 1})[0] == 404

    assert api.status("users", None, lead) == 403
    accounts = api.data("users", admin)
    assert all("hash" not in u and "salt" not in u for u in accounts)
    admin_id = next(u for u in accounts if u["role"] == "admin")["id"]
    assert write("user-access", {"id": admin_id, "role": "viewer"})[0] == 400
    extra_session = api.login("lead@example.test", "lead-password-long")[1]
    wrong = {"currentPassword": "wrong", "password": "replacement-password"}
    assert write("password", wrong, lead)[0] == 403
    right = {"currentPassword": "lead-password-long", "password": "replacement-password"}
    assert write("password", right, lead)[0] == 200
    assert api.status("state", None, extra_session) == 401
    assert api.login("lead@example.test", "lead-password-long")[0] == 401
    assert api.login("lead@example.test", "replacement-password")[0] == 200
    assert "replacement-password" not in json.dumps(api.data("audit", admin))
    second_id = next(u for u in accounts if u["email"] == "second@example.test")["id"]
    assert write("user-access", {"id": second_id, "role": "viewer"})[0] == 200
    assert api.status("state", None, second_lead) == 401
    demoted = api.login("second@example.test", "second-password-long")[1]
    assert write("cells", {"cells": [cell]}, demoted)[0] == 403

    assert write("cells", {"cells": [{**cell, "priority": True}]}, admin)[0] == 200
    assert api.data("state", lead)["priorities"]["1:2026-11-05"] is True
    assert write("cells", {"cells": [{**cell, "value": "Changed text"}]}, admin)[0] == 200
    assert api.data("state", lead)["priorities"]["1:2026-11-05"] is True
    assert write("cells", {"cells": [{**cell, "priority": False}]}, viewer)[0] == 403
    assert write("cells", {"cells": [{**cell, "priority": "yes"}]}, admin)[0] == 400
    assert api.data("state", lead)["priorities"]["1:2026-11-05"] is True
    assert write("cells", {"cells": [{**cell, "priority": False}]}, admin)[0] == 200
    assert api.data("state", lead)["priorities"]["1:2026-11-05"] is False

    before_formatting = len(api.data("notifications", admin)["items"])
    assert write("member-format", {"id": 1, "bold": True}, lead)[0] == 403
    assert write("member-format", {"id": 1, "bold": True}, admin)[0] == 200
    member_one = next(m for m in api.data("state", admin)["members"] if m["id"] == 1)
    assert member_one["nameBold"] == 1
    assert write("member-format", {"id": 1, "bold": False}, viewer)[0] == 403
    assert write("member-format", {"id": 1, "bold": "yes"}, admin)[0] == 400
    assert write("member-format", {"id": 9999, "bold": True}, admin)[0] == 404
    assert len(api.data("notifications", admin)["items"]) == before_formatting
    assert write("member-format", {"id": 1, "bold": False}, admin)[0] == 200
    member_one = next(m for m in api.data("state", admin)["members"] if m["id"] == 1)
    assert member_one["nameBold"] == 0

    # Categories are admin-managed and are returned from durable storage.
    assert write("categories", {"name": "Research"}, lead)[0] == 403
    assert write("categories", {"name": "Research"}, viewer)[0] == 403
    assert write("categories", {"name": "  Research  "})[0] == 200
    with_category = api.data("state", admin)
    assert "Research" in with_category["sections"]
    research = next(t for t in with_category["teams"] if t["section"] == "Research")["id"]
    assert write("categories", {"name": "research"})[0] == 409
    assert write("categories", {"name": "  "})[0] == 400
    assert write("categories", {"name": "All"})[0] == 400
    assert write("members/move", {"ids": [1, 2], "teamId": research}, lead)[0] == 403
    assert write("members/move", {"ids": [1, 999999], "teamId": research})[0] == 404
    assert next(m for m in api.data("state", admin)["members"] if m["id"] == 1)["teamId"] == 1
    assert write("members/move", {"ids": [1, 1], "teamId": research})[0] == 400
    assert write("members/move", {"ids": [], "teamId": research})[0] == 400
    assert write("members/move", {"ids": [1, 2], "teamId": 999999})[0] == 400
    tasks_before_move = api.data("state", admin)["assignments"]
    assert write("members/move", {"ids": [1, 2], "teamId": research})[0] == 200
    with_category = api.data("state", admin)
    assert next(m for m in with_category["members"] if m["id"] == 1)["section"] == "Research"
    assert next(m for m in with_category["members"] if m["id"] == 2)["teamId"] == research
    assert with_category["assignments"] == tasks_before_move
    new_member = {"name": "New research member", "email": "research@example.test"}
    assert write("member", {**new_member, "teamId": research})[0] == 200
    created = next(
        m for m in api.data("state", admin)["members"] if m["name"] == "New research member"
    )
    assert created["section"] == "Research"
    # Copy preserves the source, snapshots tasks/priorities, and is safe to repeat.
    assert write("cells", {"cells": [{**cell, "priority": True}]})[0] == 200
    assert write("members/copy", {"ids": [1], "teamId": 2}, lead)[0] == 403
    assert write("members/copy", {"ids": [1], "teamId": 2}, viewer)[0] == 403
    assert write("members/copy", {"ids": [1, 999999], "teamId": 2})[0] == 404
    assert write("members/copy", {"ids": [1], "teamId": 999999})[0] == 400
    before_copy = api.data("state", admin)
    assert write("members/copy", {"ids": [1], "teamId": 2})[0] == 200
    copied = api.data("state", admin)
    copy = next(m for m in copied["members"] if m["copyOf"] == 1 and m["teamId"] == 2)
    assert copy["name"] == next(m for m in before_copy["members"] if m["id"] == 1)["name"]
    assert next(m for m in copied["members"] if m["id"] == 1)["teamId"] == research
    day = cell["day"]
    assert copied["assignments"][f"{copy['id']}:{day}"] == before_copy["assignments"][f"1:{day}"]
    assert copied["priorities"][f"{copy['id']}:{day}"] is True
    assert write("members/copy", {"ids": [1, copy["id"]], "teamId": 2})[0] == 200
    assert len(api.data("state", admin)["members"]) == len(copied["members"])
    independent = {**cell, "memberId": copy["id"], "value": "Independent copy"}
    assert write("cells", {"cells": [independent]})[0] == 200
    assert (
        api.data("state", admin)["assignments"][f"1:{day}"]
        == before_copy["assignments"][f"1:{day}"]
    )
    assert write("members/move", {"ids": [copy["id"]], "teamId": 3})[0] == 200
    copied = api.data("state", admin)
    assert next(m for m in copied["members"] if m["id"] == copy["id"])["teamId"] == 3
    assert next(m for m in copied["members"] if m["id"] == 1)["teamId"] == research
    assert copied["assignments"][f"{copy['id']}:{day}"] == "Independent copy"

    # Non-admins cannot bypass the personal-layout UI to mutate shared data.
    for token in [lead, viewer]:
        snapshot = api.data("state", token)
        assert write("reorder", {"ids": [m["id"] for m in snapshot["members"]]}, token)[0] == 403
        assert write("reorder", {"ids": [1], "teamId": 2}, token)[0] == 403
        forbidden = {**cell, "value": "forbidden", "priority": True}
        assert write("cells", {"cells": [forbidden]}, token)[0] == 403
        assert write("user-access", {"id": admin_id, "role": "viewer"}, token)[0] == 403
        assert api.data("state", token)["revision"] == snapshot["revision"]
    no_leads = {
        "name": "No new leads",
        "email": "newlead@example.test",
        "password": "long-password-test",
        "role": "lead",
        "teamId": 1,
    }
    assert write("users", no_leads)[0] == 400
    # Omitted access defaults to non-admin; only explicit admin grants elevate it.
    default = {
        "name": "Default access",
        "email": "default@example.test",
        "password": "default-password-long",
    }
    assert write("users", default)[0] == 200
    default_account = next(
        u for u in api.data("users", admin) if u["email"] == "default@example.test"
    )
    assert default_account["role"] == "viewer"
    default_session = api.login("default@example.test", "default-password-long")[1]
    assert write("cells", {"cells": [cell]}, default_session)[0] == 403
    assert write("user-access", {"id": default_account["id"], "role": "admin"})[0] == 200
    assert api.status("state", None, default_session) == 401
    role = next(u for u in api.data("users", admin) if u["id"] == default_account["id"])["role"]
    assert role == "admin"
    assert write("user-access", {"id": default_account["id"], "role": "viewer"})[0] == 200
    role = next(u for u in api.data("users", admin) if u["id"] == default_account["id"])["role"]
    assert role == "viewer"
    research_section = sql(database_url, "SELECT section FROM teams WHERE id=%s", (research,))
    assert research_section[0][0] == "Research"
    assert api.status("logout", {}, lead) == 200
    assert api.status("state", None, lead) == 401

    # Google sign-in: only verified accounts from the allowed Workspace domain get in.
    client.cookies.clear()
    start = client.get("/api/v1/auth/google")
    assert start.status_code == 302
    auth_url = urlsplit(start.headers["location"])
    params = parse_qs(auth_url.query)
    assert f"{auth_url.scheme}://{auth_url.netloc}" == "https://accounts.google.com"
    assert params["hd"] == ["scalerailabs.com"]
    assert params["redirect_uri"] == ["http://127.0.0.1:3002/api/v1/auth/google/callback"]
    state = params["state"][0]
    state_cookie = start.headers["set-cookie"].split(";")[0]
    assert "samesite=lax" in start.headers["set-cookie"].lower()

    def raw(url, cookie=""):
        client.cookies.clear()
        return client.get(url, headers={"cookie": cookie} if cookie else {})

    def encode(value: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")

    def sign_in_as(claims: dict):
        token_claims = {
            "iss": "https://accounts.google.com",
            "aud": "client-test",
            "exp": int(time.time()) + 300,
            "email_verified": True,
            **claims,
        }
        id_token = f"{encode({'alg': 'RS256'})}.{encode(token_claims)}.sig"
        from app.auth import login

        monkeypatch.setattr(login, "exchange_code", lambda _code: {"id_token": id_token})
        try:
            return raw(f"/api/v1/auth/google/callback?state={state}&code=abc", state_cookie)
        finally:
            monkeypatch.undo()

    def error_of(response):
        query = parse_qs(urlsplit(response.headers["location"]).query)
        return query.get("auth_error", [None])[0]

    def session_of(response) -> str:
        for header in response.headers.get_list("set-cookie"):
            if header.startswith("taskboard_session="):
                return header.split(";")[0].split("=", 1)[1]
        raise AssertionError("No session cookie")

    expired = raw("/api/v1/auth/google/callback?state=wrong&code=abc", state_cookie)
    assert error_of(expired) == "Sign-in expired. Please try again."
    assert error_of(sign_in_as({"email": "someone@gmail.com"})).startswith("Only @scalerailabs.com")
    # No hd claim: not a Workspace account.
    assert error_of(sign_in_as({"email": "x@scalerailabs.com"})).startswith("Only @scalerailabs")
    unverified = {"email": "x@scalerailabs.com", "hd": "scalerailabs.com", "email_verified": False}
    assert error_of(sign_in_as(unverified)).startswith("Only @scalerailabs.com")
    other_domain = {"email": "x@evil.com", "hd": "scalerailabs.com"}
    assert error_of(sign_in_as(other_domain)).startswith("Only @scalerailabs.com")
    wrong_aud = {"email": "x@scalerailabs.com", "hd": "scalerailabs.com", "aud": "someone-else"}
    assert error_of(sign_in_as(wrong_aud)).startswith("Invalid Google sign-in")
    ok = sign_in_as(
        {"email": "New.Person@scalerailabs.com", "hd": "scalerailabs.com", "name": "New Person"}
    )
    assert ok.status_code == 302
    assert ok.headers["location"] == "/?signed_in=1"
    google_session = session_of(ok)
    me = api.data("state", google_session)["user"]
    assert me["email"] == "new.person@scalerailabs.com"
    assert me["role"] == "viewer"
    again = sign_in_as({"email": "new.person@scalerailabs.com", "hd": "scalerailabs.com"})
    assert api.data("state", session_of(again))["user"]["id"] == me["id"]

    # Two overlapping attempts (a second tab, a double click) each keep their own state cookie,
    # so finishing the older one still works.
    first, second = client.get("/api/v1/auth/google"), client.get("/api/v1/auth/google")
    first_state = parse_qs(urlsplit(first.headers["location"]).query)["state"][0]
    first_cookie = first.headers["set-cookie"].split(";")[0]
    second_cookie = second.headers["set-cookie"].split(";")[0]
    assert first_cookie.split("=")[0] != second_cookie.split("=")[0]
    claims = {"email": "new.person@scalerailabs.com", "hd": "scalerailabs.com"}
    token_claims = {
        "iss": "https://accounts.google.com",
        "aud": "client-test",
        "exp": int(time.time()) + 300,
        "email_verified": True,
        **claims,
    }
    id_token = f"{encode({'alg': 'RS256'})}.{encode(token_claims)}.sig"
    from app.auth import login as login_module

    monkeypatch.setattr(login_module, "exchange_code", lambda _code: {"id_token": id_token})
    older = raw(
        f"/api/v1/auth/google/callback?state={first_state}&code=abc",
        f"{first_cookie}; {second_cookie}",
    )
    monkeypatch.undo()
    assert older.headers["location"] == "/?signed_in=1"
    # A stale callback from a browser that is already signed in goes home without an error.
    stale = raw(
        "/api/v1/auth/google/callback?state=" + "0" * 32 + "&code=abc",
        f"taskboard_session={google_session}",
    )
    assert stale.status_code == 302 and stale.headers["location"] == "/"

    # Admin-only profile (post, type), join dates, posts, access and category deletion.
    st = api.data("state", admin)
    mts1 = next(d for d in st["designations"] if d["name"] == "MTS 1")["id"]
    late_joiner = {
        "name": "Late Joiner",
        "email": "late@scalerailabs.com",
        "teamId": 1,
        "designationId": mts1,
        "employmentType": "intern",
        "joinedOn": "2026-11-20",
    }
    assert write("member", late_joiner)[0] == 200
    st = api.data("state", admin)
    late = next(m for m in st["members"] if m["name"] == "Late Joiner")
    assert late["employmentType"] == "intern"
    assert late["designationId"] == mts1
    non_admin = api.data("state", google_session)
    seen = next(m for m in non_admin["members"] if m["id"] == late["id"])
    assert "designations" not in non_admin
    assert "employmentType" not in seen
    assert "designationId" not in seen
    assert seen["joinedOn"] == "2026-11-20"
    assert api.status("admin/people", None, google_session) == 403
    contract = {"id": late["id"], "employmentType": "contract"}
    assert write("member-profile", contract, google_session)[0] == 403
    early = {"memberId": late["id"], "day": "2026-11-19", "value": "X"}
    assert write("cells", {"cells": [early]})[0] == 400
    assert write("cells", {"cells": [{**early, "day": "2026-11-20"}]})[0] == 200
    freelance = {"id": late["id"], "designationId": None, "employmentType": "freelance"}
    assert write("member-profile", freelance)[0] == 400
    valid = {"id": late["id"], "designationId": mts1, "employmentType": "contract"}
    assert write("member-profile", valid)[0] == 200
    assert write("designations", {"op": "add", "name": "mts 1"})[0] == 409
    assert write("designations", {"op": "add", "name": "MTS 3"})[0] == 200
    assert write("designations", {"op": "remove", "id": mts1})[0] == 200
    st = api.data("state", admin)
    assert next(m for m in st["members"] if m["id"] == late["id"])["designationId"] is None
    assert any(d["name"] == "MTS 3" for d in st["designations"])
    # Category tabs: admins reorder them for everyone; the order must be a permutation.
    before = api.data("state", admin)["sections"]
    reversed_order = list(reversed(before))
    assert write("category-order", {"sections": reversed_order})[0] == 200
    assert api.data("state", admin)["sections"] == reversed_order
    assert write("category-order", {"sections": reversed_order[1:]})[0] == 400
    assert write("category-order", {"sections": [*reversed_order[1:], "Nope"]})[0] == 400
    assert write("category-order", {"sections": before}, google_session)[0] == 403
    assert write("category-order", {"sections": before})[0] == 200
    # Category menu: rename, pin and per-category edit access.
    st0 = api.data("state", admin)
    alice = st0["members"][0]
    bob = next(m for m in st0["members"] if m["section"] != alice["section"])
    devs, other = alice["section"], bob["section"]
    assert devs != other
    alice_cell = {"memberId": alice["id"], "day": "2026-12-01", "value": "Editor task"}
    bob_cell = {"memberId": bob["id"], "day": "2026-12-01", "value": "Nope"}
    assert write("cells", {"cells": [alice_cell]}, viewer)[0] == 403
    editors = {"name": devs, "emails": ["Viewer@Example.test"]}
    assert write("categories/editors", editors, viewer)[0] == 403
    assert write("categories/editors", {"name": devs, "emails": ["not-an-email"]})[0] == 400
    assert write("categories/editors", editors)[0] == 200
    assert api.data("state", admin)["categoryEditors"][devs] == ["viewer@example.test"]
    viewer_state = api.data("state", viewer)
    assert viewer_state["editableSections"] == [devs]
    assert "categoryEditors" not in viewer_state
    assert write("cells", {"cells": [alice_cell]}, viewer)[0] == 200
    assert write("cells", {"cells": [bob_cell]}, viewer)[0] == 403
    assert write("cells", {"cells": [alice_cell, bob_cell]}, viewer)[0] == 403
    assert write("member-format", {"id": alice["id"], "bold": True}, viewer)[0] == 200
    assert write("member-format", {"id": bob["id"], "bold": True}, viewer)[0] == 403
    rename_alice = {"id": alice["id"], "name": "Renamed by editor", "teamId": alice["teamId"]}
    assert write("member", rename_alice, viewer)[0] == 403
    assert write("categories/pin", {"name": other, "pinned": True}, viewer)[0] == 403
    assert write("categories/pin", {"name": other, "pinned": True})[0] == 200
    st1 = api.data("state", admin)
    assert st1["sections"][0] == other
    assert st1["pinnedSections"] == [other]
    assert write("categories/pin", {"name": other, "pinned": False})[0] == 200
    assert write("categories/rename", {"name": devs, "newName": other.upper()})[0] == 409
    assert write("categories/rename", {"name": devs, "newName": "All"})[0] == 400
    to_developers = {"name": devs, "newName": "Developers"}
    assert write("categories/rename", to_developers, viewer)[0] == 403
    assert write("categories/rename", to_developers)[0] == 200
    st1 = api.data("state", admin)
    assert "Developers" in st1["sections"] and devs not in st1["sections"]
    assert st1["categoryEditors"]["Developers"] == ["viewer@example.test"]
    assert write("cells", {"cells": [alice_cell]}, viewer)[0] == 200
    assert write("categories/rename", {"name": "Developers", "newName": devs})[0] == 200
    assert write("categories/editors", {"name": devs, "emails": []})[0] == 200
    assert write("cells", {"cells": [alice_cell]}, viewer)[0] == 403
    # Employment types are workspace data: seeded defaults, then add, rename and remove.
    assert [t["key"] for t in st["employmentTypes"]] == ["full_time", "intern", "contract"]
    assert write("employment-types", {"op": "add", "name": "full-TIME"})[0] == 409
    assert write("employment-types", {"op": "add", "name": "Part-time"})[0] == 200
    st = api.data("state", admin)
    part_time = next(t for t in st["employmentTypes"] if t["name"] == "Part-time")
    assert part_time["key"] == "part_time"
    part_time_profile = {"id": late["id"], "designationId": None, "employmentType": "part_time"}
    assert write("member-profile", part_time_profile)[0] == 200
    rename_type = {"op": "rename", "key": "part_time", "name": "Part time"}
    assert write("employment-types", rename_type)[0] == 200
    freelance_type = {"op": "add", "name": "Freelance"}
    assert write("employment-types", freelance_type, google_session)[0] == 403
    assert write("employment-types", {"op": "remove", "key": "part_time"})[0] == 200
    st = api.data("state", admin)
    assert next(m for m in st["members"] if m["id"] == late["id"])["employmentType"] is None
    assert not any(t["key"] == "part_time" for t in st["employmentTypes"])
    assert write("member-access", {"id": late["id"], "role": "admin"})[0] == 200
    people = api.data("admin/people", admin)["people"]
    assert next(p for p in people if p["id"] == late["id"])["access"] == "admin"
    assert write("member-access", {"id": late["id"], "role": "viewer"})[0] == 200
    assert write("categories", {"name": "Temp"})[0] == 200
    st = api.data("state", admin)
    temp = next(t for t in st["teams"] if t["section"] == "Temp")["id"]
    assert write("members/copy", {"ids": [late["id"]], "teamId": temp})[0] == 200
    assert write("member", {"name": "Only Temp", "teamId": temp})[0] == 200
    assert write("categories/delete", {"name": "Temp"})[0] == 400
    assert write("categories/delete", {"name": "Temp", "moveTo": 2})[0] == 200
    st = api.data("state", admin)
    assert "Temp" not in st["sections"]
    assert len([m for m in st["members"] if m["name"] == "Late Joiner"]) == 1
    assert next(m for m in st["members"] if m["name"] == "Only Temp")["teamId"] == 2


def test_requests_keep_the_original_error_contract(client):
    api = Api(client)
    # Unknown paths and wrong methods answer 401 before sign-in, then 404.
    assert api.request("nope") == (401, {"error": "Sign in to continue"})
    admin = api.login("admin@example.test", "test-password-long")[1]
    assert api.request("nope", None, admin) == (404, {"error": "Not found"})
    assert api.request("cells", None, admin) == (404, {"error": "Not found"})
    response = client.post("/api/v1/cells", content="{}", headers={"content-type": "text/plain"})
    assert (response.status_code, response.json()) == (415, {"error": "JSON required"})
    response = client.post(
        "/api/v1/cells", content="{", headers={"content-type": "application/json"}
    )
    assert (response.status_code, response.json()) == (400, {"error": "Invalid JSON"})
    response = client.post(
        "/api/v1/cells", content="[]", headers={"content-type": "application/json"}
    )
    assert response.json() == {"error": "A JSON object is required"}
    response = client.post(
        "/api/v1/cells",
        content="{}",
        headers={"content-type": "application/json", "origin": "https://evil.example"},
    )
    assert (response.status_code, response.json()) == (403, {"error": "Origin rejected"})
    response = client.post(
        "/api/v1/login",
        content=json.dumps({"email": "admin@example.test", "password": "test-password-long"}),
        headers={"content-type": "application/json", "origin": "http://127.0.0.1:3002"},
    )
    assert response.status_code == 200
    assert response.headers["set-cookie"].startswith("taskboard_session=")
    assert api.request("health") == (200, {"ok": True})
    assert api.write("member", {"name": "Alice", "teamId": 1}, admin)[0] == 200
    status, result = api.write("cells", {"cells": [{"memberId": 1, "day": "2026-11-05"}]}, admin)
    assert (status, result) == (400, {"error": "Invalid date or assignment"})


def test_activity_timeline_filters_search_pages_and_summary(client, database_url):
    api = Api(client)
    admin = api.login("admin@example.test", "test-password-long")[1]
    assert (
        api.write("member", {"name": "Asha Rao", "email": "asha@example.test", "teamId": 1}, admin)[
            0
        ]
        == 200
    )
    asha = next(m for m in api.data("state", admin)["members"] if m["name"] == "Asha Rao")
    for day in ("2026-12-01", "2026-12-02", "2026-12-03"):
        cell = {"memberId": asha["id"], "day": day, "value": f"Task {day}"}
        assert api.write("cells", {"cells": [cell]}, admin)[0] == 200
    assert api.write("designations", {"op": "add", "name": "Lead QA"}, admin)[0] == 200
    viewer_status = api.write(
        "users",
        {
            "name": "Viewer",
            "email": "viewer@example.test",
            "password": "viewer-password-long",
            "role": "viewer",
        },
        admin,
    )[0]
    assert viewer_status == 200
    viewer = api.login("viewer@example.test", "viewer-password-long")[1]
    assert api.request("activity", None, viewer) == (403, {"error": "Admin only"})

    everything = api.data("activity", admin)["items"]  # no kind: cells and fields together
    assert {item["kind"] for item in everything} == {"cell", "field"}
    first = api.data("activity?kind=cells", admin)
    # The first page carries queue health; Slack is off in tests, so everything waits.
    assert first["configured"] is False and first["slackError"] is None
    assert {c["status"]: c["count"] for c in first["counts"]} == {"pending": 3}
    assert first["failures"] == [] and first["oldestWaiting"]
    assert all(item["kind"] == "cell" for item in first["items"])
    assert [item["newValue"] for item in first["items"]] == [
        "Task 2026-12-03",
        "Task 2026-12-02",
        "Task 2026-12-01",
    ]
    cell = first["items"][0]
    assert cell["memberName"] == "Asha Rao" and cell["email"] == "asha@example.test"
    assert cell["oldValue"] == "" and cell["status"] == "pending" and cell["notificationId"]

    fields = api.data("activity?kind=fields", admin)["items"]
    actions = [item["action"] for item in fields]
    assert "/api/designations" in actions and "/api/member" in actions
    assert "/api/cells" not in actions and "/api/password" not in actions
    added = next(item for item in fields if item["action"] == "/api/designations")
    assert added["details"] == {"op": "add", "name": "Lead QA"}  # revision is dropped
    assert api.data("activity?kind=slack", admin)["items"] == []

    # Search covers names, tasks and emails; % and _ are literal.
    assert len(api.data("activity?kind=cells&q=asha@example", admin)["items"]) == 3
    assert len(api.data("activity?kind=cells&q=2026-12-02", admin)["items"]) == 1
    assert api.data("activity?q=%25", admin)["items"] == []

    # Keyset paging: pages don't overlap and later pages omit the summary.
    page1 = api.data("activity?kind=cells&limit=2", admin)
    assert len(page1["items"]) == 2 and page1["next"]
    page2 = api.data(f"activity?kind=cells&limit=2&before={page1['next']}", admin)
    assert "counts" not in page2 and page2["next"] is None
    assert [i["newValue"] for i in page1["items"] + page2["items"]] == [
        i["newValue"] for i in first["items"]
    ]
    # A malformed cursor starts from the top rather than failing.
    assert api.data("activity?kind=cells&before=not-a-cursor", admin)["items"] == first["items"]


def test_slack_messages_wait_for_an_admin_command_then_send_or_ignore(client, database_url):
    api = Api(client)
    admin = api.login("admin@example.test", "test-password-long")[1]
    api.write("member", {"name": "Asha", "email": "asha@example.test", "teamId": 1}, admin)
    asha = next(m for m in api.data("state", admin)["members"] if m["name"] == "Asha")["id"]
    status = lambda: {k: api.data("state", admin)[k] for k in ("slackMode", "slackHeld")}  # noqa: E731
    pending = lambda: [i["status"] for i in api.data("notifications", admin)["items"]]  # noqa: E731

    assert status() == {"slackMode": "immediate", "slackHeld": 0}
    assert api.write("settings/slack", {"mode": "sometimes"}, admin)[0] == 400
    assert api.write("settings/slack", {"mode": "command"}, admin)[0] == 200
    for day, task in (("2026-12-01", "AWS"), ("2026-12-03", "Docs")):
        cell = {"memberId": asha, "day": day, "value": task}
        assert api.write("cells", {"cells": [cell]}, admin)[0] == 200
    # Held, not queued for delivery.
    assert status() == {"slackMode": "command", "slackHeld": 2}
    assert pending() == ["held", "held"]
    held = api.data("notifications/held", admin)["items"]
    assert [(i["name"], i["newValue"]) for i in held] == [("Asha", "AWS"), ("Asha", "Docs")]

    # Only admins see or release held messages.
    viewer_body = {"name": "V", "email": "v@example.test", "password": "viewer-password-long"}
    api.write("users", {**viewer_body, "role": "viewer"}, admin)
    viewer = api.login("v@example.test", "viewer-password-long")[1]
    assert api.status("notifications/held", None, viewer) == 403
    assert api.write("notifications/release", {"action": "send"}, viewer)[0] == 403
    assert api.write("settings/slack", {"mode": "immediate"}, viewer)[0] == 403

    # Ignore one, send the rest.
    assert api.write("notifications/release", {"action": "maybe"}, admin)[0] == 400
    ignore = {"action": "ignore", "ids": [held[1]["id"]]}
    assert api.write("notifications/release", ignore, admin)[0] == 200
    assert api.write("notifications/release", {"action": "send"}, admin)[0] == 200
    assert sorted(pending()) == ["ignored", "pending"]
    assert status()["slackHeld"] == 0

    # Back to immediate: new changes go straight to the delivery queue.
    assert api.write("settings/slack", {"mode": "immediate"}, admin)[0] == 200
    cell = {"memberId": asha, "day": "2026-12-05", "value": "QA"}
    assert api.write("cells", {"cells": [cell]}, admin)[0] == 200
    assert pending().count("pending") == 2 and status()["slackHeld"] == 0


def test_workspace_settings_defaults_save_validate_and_reach_everyone(client, database_url):
    api = Api(client)
    admin = api.login("admin@example.test", "test-password-long")[1]
    defaults = api.data("state", admin)["settings"]
    assert defaults["colors"] == {
        "empty": "#facc15",
        "assigned": "",
        "priority": "",
        "leave": "#f87171",
        "locked": "",
    }
    # Defaults keep the old behaviour.
    assert {k: v for k, v in defaults.items() if k != "colors"} == {
        "showWeekends": True,
        "groupByDefault": False,
        "weekStart": "monday",
        "defaultDays": 7,
        "rowHeight": "comfortable",
        "showTaskCount": False,
        "highlightToday": False,
        "editorsCanBold": True,
        "lockPastWeeks": False,
        "priorityNeedsTask": False,
        "notifyCleared": True,
        "notifyPriorityOnly": True,
        "quietHours": {"enabled": False, "start": "09:00", "end": "19:00"},
        "slackLink": True,
    }
    for bad in (
        {"colors": {"empty": "red"}},
        {"colors": {"sparkle": "#ffffff"}},
        {"showWeekends": "no"},
        {"weekStart": "friday"},
        {"defaultDays": 0},
        {"defaultDays": 8},
        {"rowHeight": "huge"},
        {"quietHours": {"start": "25:00"}},
        {"quietHours": {"enabled": "yes"}},
        {"sparkle": True},
        {},
    ):
        assert api.write("settings", bad, admin)[0] == 400, bad
    change = {
        "colors": {"empty": "#22C55E", "priority": "#a78bfa"},
        "showWeekends": False,
    }
    assert api.write("settings", change, admin)[0] == 200
    saved = api.data("state", admin)["settings"]
    assert saved["colors"]["empty"] == "#22c55e" and saved["colors"]["priority"] == "#a78bfa"
    assert saved["colors"]["leave"] == "#f87171"  # untouched colours keep their value
    assert "leaveWords" not in saved
    assert saved["showWeekends"] is False and saved["groupByDefault"] is False
    # Resetting a colour to the built-in look.
    assert api.write("settings", {"colors": {"priority": ""}}, admin)[0] == 200
    assert api.data("state", admin)["settings"]["colors"]["priority"] == ""

    viewer_body = {"name": "V", "email": "v@example.test", "password": "viewer-password-long"}
    api.write("users", {**viewer_body, "role": "viewer"}, admin)
    viewer = api.login("v@example.test", "viewer-password-long")[1]
    assert api.data("state", viewer)["settings"]["showWeekends"] is False
    assert api.write("settings", {"showWeekends": True}, viewer)[0] == 403


def test_editing_and_slack_settings_are_enforced_on_the_server(client, database_url):
    from datetime import date, timedelta

    from app.services.settings import week_start

    api = Api(client)
    admin = api.login("admin@example.test", "test-password-long")[1]
    api.write("member", {"name": "Asha", "email": "asha@example.test", "teamId": 1}, admin)
    st = api.data("state", admin)
    asha = next(m for m in st["members"] if m["name"] == "Asha")
    section = asha["section"]
    editor_body = {"name": "E", "email": "e@example.test", "password": "editor-password-long"}
    api.write("users", {**editor_body, "role": "viewer"}, admin)
    api.write("categories/editors", {"name": section, "emails": ["e@example.test"]}, admin)
    editor = api.login("e@example.test", "editor-password-long")[1]

    this_week = week_start(date.today(), "monday")
    last_week = (this_week - timedelta(days=3)).isoformat()
    cell = lambda day, value, **extra: {  # noqa: E731
        "cells": [{"memberId": asha["id"], "day": day, "value": value, **extra}]
    }
    pending = lambda: [  # noqa: E731
        (i["day"], i["status"]) for i in api.data("notifications", admin)["items"]
    ]

    # Lock past weeks: editors are refused, admins are not.
    assert api.write("settings", {"lockPastWeeks": True}, admin)[0] == 200
    assert api.write("cells", cell(last_week, "Old"), editor) == (
        400,
        {"error": "Past weeks are locked. Ask an admin to change them."},
    )
    assert api.write("cells", cell(last_week, "Old"), admin)[0] == 200
    assert api.write("cells", cell(this_week.isoformat(), "Now"), editor)[0] == 200

    # A priority needs a task.
    later = (this_week + timedelta(days=9)).isoformat()
    assert api.write("settings", {"priorityNeedsTask": True}, admin)[0] == 200
    assert api.write("cells", cell(later, "", priority=True), admin)[0] == 400
    assert api.write("cells", cell(later, "Ship", priority=True), admin)[0] == 200

    # Bolding names: editors only while allowed.
    assert api.write("member-format", {"id": asha["id"], "bold": True}, editor)[0] == 200
    assert api.write("settings", {"editorsCanBold": False}, admin)[0] == 200
    assert api.write("member-format", {"id": asha["id"], "bold": False}, editor)[0] == 403
    assert api.write("member-format", {"id": asha["id"], "bold": False}, admin)[0] == 200

    # Slack: cleared tasks and star-only changes can be left out.
    assert (
        api.write("settings", {"notifyCleared": False, "notifyPriorityOnly": False}, admin)[0]
        == 200
    )
    before = len(pending())
    assert api.write("cells", cell(later, ""), admin)[0] == 200  # cleared: no message
    other = (this_week + timedelta(days=11)).isoformat()
    assert api.write("cells", cell(other, "Docs"), admin)[0] == 200  # real change: message
    assert api.write("cells", cell(other, "Docs", priority=True), admin)[0] == 200  # star only
    assert len(pending()) == before + 1


def test_quiet_hours_window_and_week_start():
    from datetime import date, datetime

    from app.services.settings import in_working_hours, week_start

    on = {"quietHours": {"enabled": True, "start": "09:00", "end": "19:00"}}
    at = lambda hhmm: datetime(2026, 11, 23, *map(int, hhmm.split(":")))  # noqa: E731
    assert in_working_hours(on, at("09:00")) and in_working_hours(on, at("18:59"))
    assert not in_working_hours(on, at("19:00")) and not in_working_hours(on, at("08:59"))
    night = {"quietHours": {"enabled": True, "start": "22:00", "end": "06:00"}}
    assert in_working_hours(night, at("23:30")) and not in_working_hours(night, at("12:00"))
    assert in_working_hours({"quietHours": {**on["quietHours"], "enabled": False}}, at("03:00"))
    sunday = date(2026, 11, 22)
    assert week_start(sunday, "monday") == date(2026, 11, 16)
    assert week_start(sunday, "sunday") == sunday
    assert week_start(date(2026, 11, 25), "sunday") == date(2026, 11, 22)
