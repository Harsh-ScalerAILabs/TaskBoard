"""Workspace-wide settings admins choose on the Settings page; everyone's sheet follows them."""

import re
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..auth.permissions import Account, require_admin
from ..middleware.errors import fail
from ..models import WorkspaceSetting
from ..schemas import Body

# Cell states that can be coloured. An empty string means "the built-in look".
COLOR_KEYS = ("empty", "assigned", "priority", "leave", "locked")
# Defaults keep TaskBoard behaving exactly as before until an admin changes something.
DEFAULTS: dict = {
    "colors": {
        "empty": "#facc15",
        "assigned": "",
        "priority": "",
        "leave": "#f87171",
        "locked": "",
    },
    # Sheet
    "showWeekends": True,
    "groupByDefault": False,
    "weekStart": "monday",
    "defaultDays": 7,
    "rowHeight": "comfortable",
    "showTaskCount": False,
    "highlightToday": False,
    # Editing
    "editorsCanBold": True,
    "lockPastWeeks": False,
    "priorityNeedsTask": False,
    # Slack
    "notifyCleared": True,
    "notifyPriorityOnly": True,
    "quietHours": {"enabled": False, "start": "09:00", "end": "19:00"},
    "slackLink": True,
}
CHOICES = {
    "weekStart": ("monday", "sunday"),
    "rowHeight": ("compact", "comfortable", "spacious"),
}
FLAGS = (
    "showWeekends",
    "groupByDefault",
    "showTaskCount",
    "highlightToday",
    "editorsCanBold",
    "lockPastWeeks",
    "priorityNeedsTask",
    "notifyCleared",
    "notifyPriorityOnly",
    "slackLink",
)
HEX = re.compile(r"#[0-9a-f]{6}")
TIME = re.compile(r"([01][0-9]|2[0-3]):[0-5][0-9]")


def read(db: Session) -> dict:
    """Every setting, with defaults for anything never saved."""
    saved = {row.key: row.value for row in db.scalars(select(WorkspaceSetting))}
    settings = {key: saved.get(key, default) for key, default in DEFAULTS.items()}
    colors = {**DEFAULTS["colors"], **(saved.get("colors") or {})}
    settings["colors"] = {k: colors[k] for k in COLOR_KEYS}
    settings["quietHours"] = {**DEFAULTS["quietHours"], **(saved.get("quietHours") or {})}
    return settings


def week_start(day: date, start: str) -> date:
    """The first day of the week containing `day` (Monday or Sunday)."""
    back = day.weekday() if start == "monday" else (day.weekday() + 1) % 7
    return day - timedelta(days=back)


def in_working_hours(settings: dict, now: datetime) -> bool:
    """False during quiet hours (outside the window), when Slack messages wait."""
    quiet = settings["quietHours"]
    if not quiet["enabled"]:
        return True
    current, start, end = now.strftime("%H:%M"), quiet["start"], quiet["end"]
    if start == end:
        return True
    # A window may run past midnight (e.g. 22:00–06:00).
    return start <= current < end if start < end else current >= start or current < end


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


def _quiet(value, current: dict) -> dict:
    if not isinstance(value, dict) or set(value) - {"enabled", "start", "end"}:
        raise fail(400, "Invalid quiet hours")
    merged = {**current, **value}
    if not isinstance(merged["enabled"], bool):
        raise fail(400, "Choose yes or no")
    for key in ("start", "end"):
        if not isinstance(merged[key], str) or not TIME.fullmatch(merged[key]):
            raise fail(400, "Times must look like 09:00")
    return merged


def save(db: Session, account: Account, body: Body) -> None:
    """Saves the settings present in the body; anything left out stays as it is."""
    require_admin(account)
    updates: dict = {}
    current = read(db)
    for key, value in body.items():
        if key == "revision":
            continue
        if key == "colors":
            updates[key] = {**current["colors"], **_colors(value)}
        elif key == "quietHours":
            updates[key] = _quiet(value, current["quietHours"])
        elif key in FLAGS:
            if not isinstance(value, bool):
                raise fail(400, "Choose yes or no")
            updates[key] = value
        elif key in CHOICES:
            if value not in CHOICES[key]:
                raise fail(400, f"Choose one of: {', '.join(CHOICES[key])}")
            updates[key] = value
        elif key == "defaultDays":
            if not (isinstance(value, int) and not isinstance(value, bool) and 1 <= value <= 7):
                raise fail(400, "Choose between 1 and 7 days")
            updates[key] = value
        else:
            raise fail(400, "Unknown setting")
    if not updates:
        raise fail(400, "Nothing to save")
    for key, value in updates.items():
        db.execute(
            insert(WorkspaceSetting)
            .values(key=key, value=value)
            .on_conflict_do_update(index_elements=["key"], set_={"value": value})
        )
