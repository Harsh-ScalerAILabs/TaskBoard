"""Edits made on the weekly sheet."""

from datetime import date

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..auth.permissions import Account, can_edit, require_admin
from ..middleware.errors import fail
from ..models import Assignment, Member, Priority, Team
from ..schemas import Body
from ..slack.queue import queue_changes
from ..utils.values import hashable_unique, is_int, js_len, truthy, valid_day
from . import settings
from .grouping import destination
from .notifications import holding
from .workspace import assignments, members, next_position, priorities


def same_id(a, b) -> bool:
    """Strict equality between a stored id and one from a request (3 == 3.0, never True)."""
    return is_int(b) and a == b


def find_member(rows: list[dict], member_id) -> dict | None:
    return next((m for m in rows if same_id(m["id"], member_id)), None)


def save_cells(db: Session, account: Account, body: Body) -> None:
    cells = body.get("cells")
    if not isinstance(cells, list) or not cells or len(cells) > 1000:
        raise fail(400, "Provide 1–1000 cells")
    rows = members(db)
    values = assignments(db)
    before = dict(values)
    before_priority = priorities(db)
    prefs = settings.read(db)
    # Past weeks are read-only for everyone but admins when an admin locks them.
    locked_before = (
        settings.week_start(date.today(), prefs["weekStart"]).isoformat()
        if prefs["lockPastWeeks"] and not account.is_admin
        else None
    )
    checked: list[dict] = []
    for raw in cells:
        cell = raw if isinstance(raw, dict) else {}
        member = find_member(rows, cell.get("memberId"))
        if not member or not can_edit(account, member["section"]):
            raise fail(403, "You can only edit categories you have edit access to")
        if "priority" in cell and not isinstance(cell["priority"], bool):
            raise fail(400, "Priority must be true or false")
        day, value = cell.get("day"), cell.get("value")
        if not valid_day(day) or not isinstance(value, str) or js_len(value) > 1000:
            raise fail(400, "Invalid date or assignment")
        if locked_before and day < locked_before:
            raise fail(400, "Past weeks are locked. Ask an admin to change them.")
        if prefs["priorityNeedsTask"] and cell.get("priority") is True and not value.strip():
            raise fail(400, "Add a task before marking it as a priority")
        if member["joinedOn"] and day < member["joinedOn"]:
            raise fail(
                400,
                f"{member['name']} joined on {member['joinedOn']}; earlier days can't be edited",
            )
        values[f"{member['id']}:{day}"] = value
        checked.append({**cell, "memberId": member["id"]})
    for cell in checked:
        db.execute(
            insert(Assignment)
            .values(member_id=cell["memberId"], day=cell["day"], value=cell["value"])
            .on_conflict_do_update(
                index_elements=[Assignment.member_id, Assignment.day],
                set_={"value": cell["value"]},
            )
        )
    for cell in checked:
        if "priority" in cell:
            db.execute(
                insert(Priority)
                .values(member_id=cell["memberId"], day=cell["day"], priority=int(cell["priority"]))
                .on_conflict_do_update(
                    index_elements=[Priority.member_id, Priority.day],
                    set_={"priority": int(cell["priority"])},
                )
            )
    moves = []
    if truthy(body.get("autoGroup")):
        for member_id in dict.fromkeys(cell["memberId"] for cell in checked):
            member = find_member(rows, member_id)
            cell = [c for c in checked if c["memberId"] == member_id][-1]
            target = destination(rows, values, member, cell["day"], cell["value"])
            if target == member["teamId"]:
                continue
            # Grouping only moves people within their own category.
            target_section = next((m["section"] for m in rows if m["teamId"] == target), None)
            if not can_edit(account, target_section):
                raise fail(
                    403,
                    "This assignment would move a person outside your categories. "
                    "Ask an admin or turn off auto-group.",
                )
            db.execute(
                update(Member)
                .where(Member.id == member_id)
                .values(team_id=target, position=next_position())
            )
            moves.append({"memberId": member_id, "from": member["teamId"], "to": target})
    queue_changes(
        db,
        rows,
        before,
        checked,
        account.name,
        before_priority,
        hold=holding(db),
        notify_cleared=prefs["notifyCleared"],
        notify_priority_only=prefs["notifyPriorityOnly"],
    )
    body["moves"] = moves


def format_name(db: Session, account: Account, body: Body) -> None:
    member = find_member(members(db), body.get("id"))
    if not member:
        raise fail(404, "Member not found")
    if not can_edit(account, member["section"]):
        raise fail(403, "You can only format names in categories you have edit access to")
    if not account.is_admin and not settings.read(db)["editorsCanBold"]:
        raise fail(403, "Only admins can bold names")
    if not isinstance(body.get("bold"), bool):
        raise fail(400, "Bold must be true or false")
    db.execute(update(Member).where(Member.id == member["id"]).values(name_bold=int(body["bold"])))


def reorder(db: Session, account: Account, body: Body) -> None:
    require_admin(account)
    rows = members(db)
    ids = body.get("ids")
    if (
        not isinstance(ids, list)
        or not ids
        or not hashable_unique(ids)
        or any(not find_member(rows, member_id) for member_id in ids)
    ):
        raise fail(400, "Invalid order")
    ids = [int(member_id) for member_id in ids]
    team_id = body.get("teamId")
    if truthy(team_id):
        if not is_int(team_id) or not db.scalar(select(Team.id).where(Team.id == team_id)):
            raise fail(400, "Invalid team")
        end = max([-1, *[m["position"] for m in rows]]) + 1
        for i, member_id in enumerate(ids):
            db.execute(
                update(Member)
                .where(Member.id == member_id)
                .values(position=end + i, team_id=int(team_id))
            )
    else:
        if len(ids) != len(rows):
            raise fail(400, "Reordering requires the complete member order")
        for i, member_id in enumerate(ids):
            db.execute(update(Member).where(Member.id == member_id).values(position=i))
