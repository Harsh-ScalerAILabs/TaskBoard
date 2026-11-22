"""Workspace-wide settings admins choose on the Settings page; everyone's sheet follows them."""

import re

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..middleware.errors import fail
from ..models import WorkspaceSetting
from ..schemas import Body

# Cell states that can be coloured. An empty string means "the built-in look".
COLOR_KEYS = ("empty", "assigned", "priority", "leave", "locked")
DEFAULTS: dict = {
    "colors": {
        "empty": "#facc15",
        "assigned": "",
        "priority": "",
        "leave": "#f87171",
        "locked": "",
    },
    "leaveWords": ["leave"],
    "showWeekends": True,
    "groupByDefault": False,
}
HEX = re.compile(r"#[0-9a-f]{6}")
WORD = re.compile(r"[^\s,][^,]{0,29}")


def read(db: Session) -> dict:
    """Every setting, with defaults for anything never saved."""
    saved = {row.key: row.value for row in db.scalars(select(WorkspaceSetting))}
    colors = {**DEFAULTS["colors"], **(saved.get("colors") or {})}
    return {
        "colors": {k: colors[k] for k in COLOR_KEYS},
        "leaveWords": saved.get("leaveWords", DEFAULTS["leaveWords"]),
        "showWeekends": saved.get("showWeekends", DEFAULTS["showWeekends"]),
        "groupByDefault": saved.get("groupByDefault", DEFAULTS["groupByDefault"]),
    }


def _colors(value) -> dict:
    if not isinstance(value, dict) or set(value) - set(COLOR_KEYS):
        raise fail(400, "Unknown cell colour")
    clean = {}
    for key, color in value.items():
        if not isinstance(color, str):
            raise fail(400, "Choose a colour")
        color = color.strip().lower()
        if color and not HEX.fullmatch(color):
            raise fail(400, "Colours must look like #a1b2c3")
        clean[key] = color
    return clean


def _words(value) -> list[str]:
    if not isinstance(value, list) or len(value) > 20:
        raise fail(400, "Give up to 20 leave words")
    words: list[str] = []
    for word in value:
        word = " ".join(str(word).split()).lower() if isinstance(word, str) else ""
        if not WORD.fullmatch(word):
            raise fail(400, "Leave words must be 1–30 characters, without commas")
        if word not in words:
            words.append(word)
    if not words:
        raise fail(400, "Keep at least one leave word")
    return words


def save(db: Session, account: Account, body: Body) -> None:
    """Saves the settings present in the body; anything left out stays as it is."""
    require_admin(account)
    updates: dict = {}
    if "colors" in body:
        current = read(db)["colors"]
        updates["colors"] = {**current, **_colors(body["colors"])}
    if "leaveWords" in body:
        updates["leaveWords"] = _words(body["leaveWords"])
    for flag in ("showWeekends", "groupByDefault"):
        if flag in body:
            if not isinstance(body[flag], bool):
                raise fail(400, "Choose yes or no")
            updates[flag] = body[flag]
    if not updates:
        raise fail(400, "Nothing to save")
    for key, value in updates.items():
        db.execute(
            insert(WorkspaceSetting)
            .values(key=key, value=value)
            .on_conflict_do_update(index_elements=["key"], set_={"value": value})
        )
