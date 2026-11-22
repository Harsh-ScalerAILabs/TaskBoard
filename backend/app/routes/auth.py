from fastapi import APIRouter

from ..controllers import auth

router = APIRouter(tags=["Authentication"])

router.add_api_route("/auth/google", auth.google_start, methods=["GET"])
router.add_api_route("/auth/google/callback", auth.google_callback, methods=["GET"])
router.add_api_route("/login", auth.login, methods=["POST"])
router.add_api_route("/logout", auth.logout, methods=["POST"])
router.add_api_route("/password", auth.password, methods=["POST"])
