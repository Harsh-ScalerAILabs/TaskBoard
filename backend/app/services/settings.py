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
    "showWeekends": True,
    "groupByDefault": False,
}
HEX = re.compile(r"#[0-9a-f]{6}")


def read(db: Session) -> dict:
    """Every setting, with defaults for anything never saved."""
    saved = {row.key: row.value for row in db.scalars(select(WorkspaceSetting))}
    colors = {**DEFAULTS["colors"], **(saved.get("colors") or {})}
    return {
        "colors": {k: colors[k] for k in COLOR_KEYS},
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


def save(db: Session, account: Account, body: Body) -> None:
    """Saves the settings present in the body; anything left out stays as it is."""
    require_admin(account)
    updates: dict = {}
    if "colors" in body:
        current = read(db)["colors"]
        updates["colors"] = {**current, **_colors(body["colors"])}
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
