"""Turning rows into the JSON the browser client reads.

Keys keep the original camelCase names. Whole-number floats (positions are DOUBLE
PRECISION) are sent as integers, matching what the JavaScript server sent.
"""

import json
from typing import Any

from ..models import Member


def plain(value: Any) -> Any:
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [plain(item) for item in value]
    return value


def to_json(value: Any) -> str:
    """JSON.stringify: compact, with whole-number floats written as integers."""
    return json.dumps(plain(value), separators=(",", ":"), ensure_ascii=False)


def member_record(member: Member, section: str) -> dict:
    return {
        "id": member.id,
        "name": member.name,
        "email": member.email,
        "teamId": member.team_id,
        "position": member.position,
        "nameBold": member.name_bold,
        "copyOf": member.copy_of,
        "designationId": member.designation_id,
        "employmentType": member.employment_type,
        "joinedOn": member.joined_on,
        "section": section,
    }
