from fastapi import APIRouter

from app.api.v1.routes import admin, auth, categories, menu, orders, waiter

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(menu.router)
api_router.include_router(categories.router)
api_router.include_router(orders.router)
api_router.include_router(waiter.router)
api_router.include_router(admin.router)
