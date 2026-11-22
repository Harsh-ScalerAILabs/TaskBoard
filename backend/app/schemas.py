"""Request bodies.

Write endpoints take a plain JSON object and validate each field in the service
that uses it. The order matters to clients and is kept from the original API: the
body must be JSON, then the session must be valid, then the workspace revision must
match, and only then are the fields checked (so a stale edit reports the conflict,
not a field error).
"""

import json
from typing import Any

from fastapi import Request

from .middleware.errors import fail

MAX_BODY = 500_000

Body = dict[str, Any]


async def json_body(request: Request) -> Body:
    if request.method in ("GET", "HEAD"):
        return {}
    if not request.headers.get("content-type", "").startswith("application/json"):
        raise fail(415, "JSON required")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > MAX_BODY:
            raise fail(413, "Request too large")
    try:
        body = json.loads(raw.decode() or "{}")
    except (UnicodeDecodeError, ValueError):
        raise fail(400, "Invalid JSON") from None
    if not isinstance(body, dict):
        raise fail(400, "A JSON object is required")
    return body
