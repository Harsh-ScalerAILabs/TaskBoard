from fastapi import APIRouter

from ..controllers import health as fallback
from . import activity, admin, auth, categories, health, members, notifications, workspace

router = APIRouter(prefix="/api/v1")
router.include_router(health.router)
router.include_router(auth.router)
router.include_router(workspace.router)
router.include_router(members.router)
router.include_router(categories.router)
router.include_router(admin.router)
router.include_router(notifications.router)
router.include_router(activity.router)
# Last, so it only answers paths and methods nothing above handles.
router.add_api_route(
    "/{path:path}",
    fallback.not_found,
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    include_in_schema=False,
)
