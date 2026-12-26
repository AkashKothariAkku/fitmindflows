from fastapi import APIRouter

from app.api.v1.admin.crm import router as crm_router
from app.api.v1.admin.crm_phase2 import router as crm2_router
from app.api.v1.admin.crud import make_crud_router
from app.api.v1.admin.extra import router as extra_router
from app.api.v1.admin.operations import router as ops_router
from app.api.v1.admin.resources import CONFIGS

router = APIRouter(prefix="/admin")
router.include_router(extra_router)
router.include_router(crm_router)
router.include_router(crm2_router)
router.include_router(ops_router)
for _cfg in CONFIGS:
    router.include_router(make_crud_router(_cfg), prefix=f"/{_cfg.path}", tags=[f"admin:{_cfg.path}"])
