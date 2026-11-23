from fastapi import APIRouter

from ..controllers import admin

router = APIRouter(tags=["Admin"])

router.add_api_route("/admin/people", admin.people, methods=["GET"])
router.add_api_route("/admin/import/people/preview", admin.import_people_preview, methods=["POST"])
router.add_api_route("/admin/import/people", admin.import_people, methods=["POST"])
router.add_api_route("/audit", admin.audit, methods=["GET"])
router.add_api_route("/users", admin.users, methods=["GET"])
router.add_api_route("/users", admin.add_user, methods=["POST"])
router.add_api_route("/user-access", admin.user_access, methods=["POST"])
router.add_api_route("/designations", admin.designations, methods=["POST"])
router.add_api_route("/employment-types", admin.employment_types, methods=["POST"])
