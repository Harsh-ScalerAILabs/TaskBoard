from urllib.parse import urlsplit

from fastapi import Request

from ..config import get_settings
from .errors import error_response


def allowed_origin(request: Request, origin: str) -> bool:
    # The Next.js proxy forwards the browser's Origin, which is the public origin; a
    # direct request from the same host (local scripts) is accepted as before.
    if origin == get_settings().public_origin:
        return True
    try:
        return urlsplit(origin).netloc == request.headers.get("host")
    except ValueError:
        return False


async def same_origin_writes(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin:
        if not allowed_origin(request, origin):
            return error_response(403, "Origin rejected")
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    return response
