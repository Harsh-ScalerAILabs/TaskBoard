from fastapi import APIRouter

from ..controllers import activity

router = APIRouter(tags=["Activity"])

router.add_api_route("/activity", activity.timeline, methods=["GET"])
