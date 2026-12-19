from fastapi import APIRouter

router = APIRouter()

@router.get('/health')
async def chech():
    return { 'status': 'ok'}