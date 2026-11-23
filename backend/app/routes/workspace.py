from fastapi import APIRouter

from ..controllers import workspace

router = APIRouter(tags=["Sheet"])

router.add_api_route("/state", workspace.state, methods=["GET"])
router.add_api_route("/cells", workspace.cells, methods=["POST"])
router.add_api_route("/cells/history", workspace.cell_history, methods=["GET"])
router.add_api_route("/member-format", workspace.member_format, methods=["POST"])
router.add_api_route("/reorder", workspace.reorder, methods=["POST"])
