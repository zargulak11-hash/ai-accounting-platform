from fastapi import APIRouter

from app.api.v1 import auth, businesses, members, product_categories, product_units, products

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.auth_router)
api_router.include_router(auth.me_router)
api_router.include_router(businesses.router)
api_router.include_router(members.router)
api_router.include_router(product_units.router)
api_router.include_router(product_categories.router)
api_router.include_router(products.router)
