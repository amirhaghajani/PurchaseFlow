import uvicorn
from fastapi import FastAPI
from app.api.routes.health import router as router_health

app = FastAPI()

app.include_router(router=router_health)
