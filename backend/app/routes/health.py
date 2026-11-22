from fastapi import APIRouter

from ..controllers import health

router = APIRouter(tags=["Health"])

router.add_api_route("/health", health.health, methods=["GET"])
