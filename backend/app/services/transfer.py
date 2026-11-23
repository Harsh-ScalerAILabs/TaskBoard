"""Admin bulk import of people. Every row is checked first (a preview), then only valid
rows are written. Existing people are matched by email and are never deleted."""

from sqlalchemy import insert, select, update
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..middleware.errors import fail
from ..models import Member
from ..schemas import Body
from ..utils.values import EMAIL, js_len, valid_day
from .members import ROOT
from .workspace import designations, employment_types, members, next_position, teams

MAX_ROWS = 2000
FIELDS = ("name", "email", "category", "post", "type", "joinedOn")


def _text(row: dict, key: str) -> str:
    value = row.get(key)
    return " ".join(value.split()) if isinstance(value, str) else ""


def _lookups(db: Session) -> dict:
    people: dict[str, dict] = {}
    for member in members(db):
        root = member["copyOf"] if member["copyOf"] is not None else member["id"]
        email = (member["email"] or "").strip().lower()
        if not email:
            continue
        person = people.setdefault(
            email,
            {
                "root": root,
                "name": member["name"],
                "designationId": member["designationId"],
                "employmentType": member["employmentType"],
                "joinedOn": member["joinedOn"],
                "sections": [],
            },
        )
        if member["id"] == root:
            person["name"] = member["name"]
        if member["section"] not in person["sections"]:
            person["sections"].append(member["section"])
    # One team per category: the team named after it, else its oldest team.
    sections: dict[str, dict] = {}
    for team in sorted(teams(db), key=lambda t: (t["name"] != t["section"], t["id"])):
        sections.setdefault(team["section"].casefold(), team)
    return {
        "people": people,
        "sections": sections,
        "posts": {d["name"].casefold(): d for d in designations(db)},
        "types": {t["name"].casefold(): t for t in employment_types(db)},
    }


def _check(row: dict, line: int, found: dict, seen: set[str]) -> dict:
    """One row's preview: status new / update / unchanged / error, with the changes."""
    name, email = _text(row, "name"), _text(row, "email").lower()
    category, post, kind = _text(row, "category"), _text(row, "post"), _text(row, "type")
    joined = _text(row, "joinedOn")
    out = {"line": line, "name": name, "email": email, "category": category, "changes": []}

    def error(reason: str) -> dict:
        return {**out, "status": "error", "reason": reason}

    if not email or js_len(email) > 254 or not EMAIL.fullmatch(email):
        return error("Missing or invalid email")
    if email in seen:
        return error("Email appears earlier in the file")
    seen.add(email)
    if js_len(name) > 200:
        return error("Name is longer than 200 characters")
    team = found["sections"].get(category.casefold()) if category else None
    if category and not team:
        return error(f"No category named “{category}”")
    designation = found["posts"].get(post.casefold()) if post else None
    if post and not designation:
        return error(f"No post named “{post}”")
    employment = found["types"].get(kind.casefold()) if kind else None
    if kind and not employment:
        return error(f"No type named “{kind}”")
    if joined and not valid_day(joined):
        return error("Joined on must be a date like 2026-11-23")

    plan = {
        "teamId": team["id"] if team else None,
        "designationId": designation["id"] if designation else None,
        "employmentType": employment["key"] if employment else None,
    }
    person = found["people"].get(email)
    if person is None:
        if not name:
            return error("A name is required for a new person")
        if not team:
            return error("A category is required for a new person")
        return {**out, "status": "new", "plan": {**plan, "joinedOn": joined or None}}

    # Blank cells keep what is there; only filled-in values change anything.
    changes = []
    if name and name != person["name"]:
        changes.append(f"Name: {person['name']} → {name}")
    if designation and designation["id"] != person["designationId"]:
        changes.append(f"Post → {designation['name']}")
    if employment and employment["key"] != person["employmentType"]:
        changes.append(f"Type → {employment['name']}")
    if joined and joined != person["joinedOn"]:
        changes.append(f"Joined on → {joined}")
    adds_team = bool(team and team["section"] not in person["sections"])
    if adds_team:
        changes.append(f"Also in {team['section']}")
    status = "update" if changes else "unchanged"
    return {
        **out,
        "name": name or person["name"],
        "status": status,
        "changes": changes,
        "plan": {
            **plan,
            "root": person["root"],
            "joinedOn": joined or None,
            "addsTeam": adds_team,
        },
    }


def _rows(body: Body) -> list[dict]:
    rows = body.get("rows")
    if not isinstance(rows, list) or not rows:
        raise fail(400, "Add at least one row to import")
    if len(rows) > MAX_ROWS:
        raise fail(400, f"Import up to {MAX_ROWS} rows at a time")
    return [row if isinstance(row, dict) else {} for row in rows]


def preview_people(db: Session, body: Body) -> dict:
    found, seen = _lookups(db), set()
    checked = [_check(row, i + 1, found, seen) for i, row in enumerate(_rows(body))]
    counts = {s: 0 for s in ("new", "update", "unchanged", "error")}
    for row in checked:
        counts[row["status"]] += 1
    # The plan is internal; the page shows status, reason and changes.
    return {
        "rows": [{k: v for k, v in r.items() if k != "plan"} for r in checked],
        "counts": counts,
    }


def import_people(db: Session, account: Account, body: Body) -> None:
    """Writes the new and changed rows; rows with errors are skipped."""
    require_admin(account)
    found, seen = _lookups(db), set()
    for i, row in enumerate(_rows(body)):
        result = _check(row, i + 1, found, seen)
        plan = result.get("plan")
        if result["status"] == "new":
            db.execute(
                insert(Member).values(
                    name=result["name"],
                    email=result["email"],
                    team_id=plan["teamId"],
                    position=next_position(),
                    designation_id=plan["designationId"],
                    employment_type=plan["employmentType"],
                    joined_on=plan["joinedOn"],
                )
            )
        elif result["status"] == "update":
            root = plan["root"]
            values: dict = {}
            if _text(row, "name"):
                values["name"] = result["name"]
            if plan["designationId"] is not None:
                values["designation_id"] = plan["designationId"]
            if plan["employmentType"] is not None:
                values["employment_type"] = plan["employmentType"]
            if plan["joinedOn"]:
                values["joined_on"] = plan["joinedOn"]
            if values:
                db.execute(update(Member).where(ROOT == root).values(**values))
            # A new category adds a copy of the person there (nobody is moved or removed).
            if plan["addsTeam"]:
                original = db.execute(select(Member).where(Member.id == root)).scalar_one()
                db.execute(
                    insert(Member).values(
                        name=original.name,
                        email=original.email,
                        team_id=plan["teamId"],
                        position=next_position(),
                        copy_of=root,
                        designation_id=original.designation_id,
                        employment_type=original.employment_type,
                        joined_on=original.joined_on,
                    )
                )
