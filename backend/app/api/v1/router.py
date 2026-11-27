from fastapi import APIRouter

from app.api.v1 import auth, businesses, members

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.auth_router)
api_router.include_router(auth.me_router)
api_router.include_router(businesses.router)
api_router.include_router(members.router)
