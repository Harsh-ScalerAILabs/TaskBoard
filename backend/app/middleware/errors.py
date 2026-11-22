import logging

from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


def fail(status: int, message: str) -> HTTPException:
    """An expected refusal whose message is shown to the person."""
    return HTTPException(status, message)


def error_response(status: int, message: str) -> JSONResponse:
    # Unexpected failures never reveal internals; the browser shows a generic message.
    return JSONResponse(
        {"error": "Internal server error" if status == 500 else message},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


async def http_error(_request, error: StarletteHTTPException):
    message = error.detail if isinstance(error.detail, str) else "Not found"
    if error.status_code == 404 and message == "Not Found":
        message = "Not found"
    return error_response(error.status_code, message)


async def invalid_request(_request, _error):
    return error_response(400, "Invalid request")


async def unexpected(_request, error: Exception):
    logger.error("Request failed", exc_info=error)
    return error_response(500, "Internal server error")


exception_handlers = {
    StarletteHTTPException: http_error,
    RequestValidationError: invalid_request,
    Exception: unexpected,
}
