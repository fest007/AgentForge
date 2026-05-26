from fastapi import APIRouter, Depends
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session

router = APIRouter()


@router.get("/{domain_code}/config")
async def get_domain_config(
    domain_code: str,
    session: AsyncSession = Depends(get_session),
):
    result = await session.execute(
        text('SELECT id, name, code, description, icon, status, config FROM "Domain" WHERE code = :code'),
        {"code": domain_code},
    )
    row = result.mappings().first()
    if not row:
        return {"error": "Domain not found"}, 404
    return dict(row)
