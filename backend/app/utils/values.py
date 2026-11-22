"""Request value checks that behave like the JavaScript the API was first written in.

Request bodies arrive as plain JSON and keep the original checks and messages, so
the same input is accepted or rejected exactly as before (`1.0` is an integer,
`true` is not, a missing key differs from `null`, lengths count UTF-16 units).
"""

import math
import re
import unicodedata
from datetime import date
from typing import Any

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+$")
CONTROL = re.compile(r"[\x00-\x1f]")
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def is_int(value: Any) -> bool:
    """Number.isInteger: true for 3 and 3.0, false for booleans, strings and NaN."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    return isinstance(value, float) and math.isfinite(value) and value.is_integer()


def js_number(value: Any) -> float:
    """Number(value) for the JSON values a body can hold."""
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return 0.0
        try:
            return float(stripped)
        except ValueError:
            return math.nan
    return math.nan


def js_str(value: Any) -> str:
    """String(value) for JSON values."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, list):
        return ",".join("" if v is None else js_str(v) for v in value)
    if isinstance(value, dict):
        return "[object Object]"
    return str(value)


def truthy(value: Any) -> bool:
    """JavaScript truthiness: empty strings, 0, null and false are falsy; [] and {} are not."""
    if isinstance(value, list | dict):
        return True
    return bool(value)


def js_len(value: str) -> int:
    """String length in UTF-16 code units, as JavaScript counts it."""
    return len(value.encode("utf-16-le")) // 2


def normalize_name(value: str) -> str:
    """NFKC-normalize, trim and collapse runs of whitespace, as names are stored."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", value).strip())


def valid_day(value: Any) -> bool:
    """A real calendar day written as YYYY-MM-DD."""
    if not isinstance(value, str) or not DAY.fullmatch(value):
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def hashable_unique(values: list) -> bool:
    """True when no two entries repeat (a JavaScript Set treats each array as distinct)."""
    seen: set = set()
    for value in values:
        key = value if not isinstance(value, list | dict) else ("ref", id(value))
        if isinstance(value, float) and value.is_integer():
            key = int(value)
        if key in seen:
            return False
        seen.add(key)
    return True
