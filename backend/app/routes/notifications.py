from fastapi import APIRouter

from ..controllers import notifications

router = APIRouter(tags=["Notifications"])

router.add_api_route("/notifications", notifications.summary, methods=["GET"])
router.add_api_route("/notifications/retry", notifications.retry, methods=["POST"])
