from fastapi import APIRouter

from ..controllers import categories

router = APIRouter(tags=["Categories"])

router.add_api_route("/categories", categories.create, methods=["POST"])
router.add_api_route("/categories/delete", categories.remove, methods=["POST"])
router.add_api_route("/categories/rename", categories.rename, methods=["POST"])
router.add_api_route("/categories/pin", categories.pin, methods=["POST"])
router.add_api_route("/categories/editors", categories.editors, methods=["POST"])
router.add_api_route("/category-order", categories.order, methods=["POST"])
