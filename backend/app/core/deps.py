import uuid

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import has_permission
from app.core.redis import get_redis
from app.core.security import decode_token
from app.db.session import get_db
from app.models import Role, User

bearer = HTTPBearer(auto_error=False)


class AuthUser:
    """Loaded user + role + permissions for a request."""

    def __init__(self, user: User, role: Role):
        self.user = user
        self.role = role
        self.permissions: list[str] = list(role.permissions or [])

    @property
    def id(self) -> uuid.UUID:
        return self.user.id

    @property
    def branch_id(self) -> uuid.UUID | None:
        """Branch scope: only set for branch-bound staff (not super_admin/admin/wildcard)."""
        if "*" in self.permissions or self.role.name in ("admin", "member"):
            return None
        return self.user.branch_id

    def can(self, perm: str) -> bool:
        return has_permission(self.permissions, perm)


async def is_denied(jti: str) -> bool:
    try:
        return bool(await get_redis().exists(f"deny:{jti}"))
    except Exception:  # noqa: BLE001
        return False


async def _load(db: AsyncSession, token: str) -> AuthUser:
    try:
        data = decode_token(token, "access")
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"})
    if await is_denied(data["jti"]):
        raise HTTPException(401, "Token revoked")
    row = (
        await db.execute(
            select(User, Role).join(Role, Role.id == User.role_id).where(User.id == uuid.UUID(data["sub"]))
        )
    ).first()
    if not row or row[0].deleted_at or not row[0].is_active:
        raise HTTPException(401, "User not found or inactive")
    return AuthUser(row[0], row[1])


async def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> AuthUser:
    if creds is None:
        raise HTTPException(401, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    au = await _load(db, creds.credentials)
    request.state.auth = au
    return au


def require_permission(perm: str):
    async def dep(au: AuthUser = Depends(get_current_user)) -> AuthUser:
        if not au.can(perm):
            raise HTTPException(403, detail={"detail": "Forbidden", "required": perm})
        return au

    return dep
