from fastapi import APIRouter

from ..controllers import members

router = APIRouter(tags=["Members"])

router.add_api_route("/member", members.save, methods=["POST"])
router.add_api_route("/member-profile", members.profile, methods=["POST"])
router.add_api_route("/member-access", members.access, methods=["POST"])
router.add_api_route("/members/move", members.move, methods=["POST"])
router.add_api_route("/members/copy", members.copy, methods=["POST"])
