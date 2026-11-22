from fastapi import APIRouter

from ..controllers import notifications

router = APIRouter(tags=["Notifications"])

router.add_api_route("/notifications", notifications.summary, methods=["GET"])
router.add_api_route("/notifications/retry", notifications.retry, methods=["POST"])
router.add_api_route("/notifications/held", notifications.held, methods=["GET"])
router.add_api_route("/notifications/release", notifications.release, methods=["POST"])
router.add_api_route("/settings/slack", notifications.set_slack_mode, methods=["POST"])
router.add_api_route("/settings", notifications.save_settings, methods=["POST"])
