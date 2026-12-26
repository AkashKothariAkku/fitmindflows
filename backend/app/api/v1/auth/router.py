import hmac
import logging
import time
import uuid
from datetime import UTC, date, datetime

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import AuthUser, get_current_user, is_denied
from app.core.ratelimit import client_ip, hit, limiter
from app.core.redis import get_redis
from app.core.security import (
    create_access_token, create_purpose_token, create_refresh_token, decode_token, hash_password,
    random_otp, sha256, verify_password,
)
from app.db.session import get_db
from app.models import Branch, Role, User
from app.services.common import audit, fire_and_forget, jsonable, normalize_phone, serialize
from app.services.google import GoogleTokenError, verify_google_token
from app.services.notify import send_email, send_sms
from app.services.referrals import attach_referral, ensure_referral_code

log = logging.getLogger("app.auth")
router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE = "fmf_refresh"


# ---------- schemas ----------
class SignupIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = None
    referral_code: str | None = Field(default=None, max_length=40)


class LoginIn(BaseModel):
    email: str
    password: str


class OtpRequestIn(BaseModel):
    phone: str = Field(min_length=8, max_length=20)


class OtpVerifyIn(BaseModel):
    phone: str
    otp: str = Field(min_length=4, max_length=8)
    full_name: str | None = None


class GoogleIn(BaseModel):
    id_token: str


class VerifyEmailIn(BaseModel):
    token: str


class RefreshIn(BaseModel):
    refresh_token: str | None = None


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ChangePwIn(BaseModel):
    current_password: str | None = None
    new_password: str = Field(min_length=8, max_length=128)


class ProfileIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = None
    avatar_url: str | None = None
    dob: date | None = None
    gender: str | None = None
    address: str | None = None
    emergency_contact: str | None = None


# ---------- helpers ----------
async def me_out(db: AsyncSession, au: AuthUser) -> dict:
    u = au.user
    branch = await db.get(Branch, u.branch_id) if u.branch_id else None
    base = serialize(u)
    base.update(
        role={"id": str(au.role.id), "name": au.role.name, "label": au.role.label},
        role_name=au.role.name,
        permissions=au.permissions,
        branch={"id": str(branch.id), "name": branch.name, "slug": branch.slug} if branch else None,
    )
    return {**base, "user": {k: v for k, v in base.items() if k not in ("permissions", "user")}}


async def issue_tokens(db: AsyncSession, user: User, response: Response) -> dict:
    uid = str(user.id)
    access, _, expires_in = create_access_token(uid)
    refresh, _, rttl = create_refresh_token(uid)
    response.set_cookie(
        COOKIE, refresh, max_age=rttl, httponly=True, samesite="lax", secure=settings.cookie_secure or settings.is_prod,
        path="/api/v1/auth",
    )
    user.last_login_at = datetime.now(UTC)
    role = await db.get(Role, user.role_id)
    au = AuthUser(user, role)
    return {"access_token": access, "refresh_token": refresh, "token_type": "bearer", "expires_in": expires_in,
            "user": await me_out(db, au)}


async def _member_role(db: AsyncSession) -> Role:
    return (await db.execute(select(Role).where(Role.name == "member"))).scalars().one()


async def _deny(jti: str, exp: int) -> None:
    ttl = max(exp - int(time.time()), 1)
    try:
        await get_redis().setex(f"deny:{jti}", ttl, "1")
    except Exception as e:  # noqa: BLE001
        log.warning("denylist write failed: %s", e)


async def _consume(jti: str, exp: int) -> bool:
    """Atomically mark a one-time token as used. True only for the first caller (fails open if Redis is down)."""
    ttl = max(exp - int(time.time()), 1)
    try:
        return bool(await get_redis().set(f"deny:{jti}", "1", ex=ttl, nx=True))
    except Exception as e:  # noqa: BLE001
        log.warning("denylist write failed: %s", e)
        return True


VERIFY_MINUTES = 60 * 48


def _verification_token(user: User) -> str:
    return create_purpose_token(str(user.id), "verify", VERIFY_MINUTES, {"email": user.email})


def send_verification_email(user: User) -> str | None:
    """Queue the verification mail (console-logged when SMTP is unconfigured). Returns the token (used only for dev echo)."""
    if user.email.endswith((".local",)) or user.is_verified:
        return None
    token = _verification_token(user)
    link = f"{settings.frontend_url}/verify-email?token={token}"
    fire_and_forget(send_email(
        user.email, "Verify your FitMindFlows email",
        f"Hi {user.full_name}, confirm your email address (valid 48 hours):\n{link}",
    ))
    return token


# ---------- endpoints ----------
@router.post("/signup", status_code=201, dependencies=[Depends(limiter("signup", 10, 3600))])
async def signup(body: SignupIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    email = body.email.lower()
    phone = normalize_phone(body.phone)
    exists = (
        await db.execute(select(User.id).where(or_(User.email == email, User.phone == phone) if phone else User.email == email))
    ).first()
    if exists:
        raise HTTPException(409, "An account with this email or phone already exists")
    role = await _member_role(db)
    user = User(email=email, phone=phone, full_name=body.full_name.strip(), password_hash=hash_password(body.password),
                role_id=role.id, is_verified=False)
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "An account with this email or phone already exists")
    await ensure_referral_code(db, user)
    await attach_referral(db, user, body.referral_code)  # invalid code / self-referral: ignored silently
    vtoken = send_verification_email(user)
    out = await issue_tokens(db, user, response)
    if vtoken and not settings.is_prod:
        out["dev_verify_token"] = vtoken
    return out


@router.post("/login", dependencies=[Depends(limiter("login", 20, 300))])
async def login(body: LoginIn, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    ident = body.email.strip().lower()
    await hit(f"login-id:{ident}", 10, 300)
    cond = User.email == ident
    if "@" not in ident and (ph := normalize_phone(ident)):
        cond = or_(cond, User.phone == ph)
    user = (await db.execute(select(User).where(cond, User.deleted_at.is_(None)))).scalars().first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(403, "This account is disabled")
    return await issue_tokens(db, user, response)


@router.post("/otp/request", dependencies=[Depends(limiter("otp-ip", 20, 600))])
async def otp_request(body: OtpRequestIn, request: Request):
    phone = normalize_phone(body.phone)
    if not phone or len(phone) < 10:
        raise HTTPException(422, "Enter a valid phone number")
    await hit(f"otp-phone:{phone}", 5, 600)
    otp = random_otp()
    r = get_redis()
    await r.setex(f"otp:{phone}", 300, sha256(otp + settings.jwt_secret))
    await r.delete(f"otp-tries:{phone}")
    if not await send_sms(phone, f"Your FitMindFlows verification code is {otp}. Valid for 5 minutes.", otp=otp):
        await r.delete(f"otp:{phone}")  # nothing was delivered: don't leave a live code behind
        raise HTTPException(503, "We could not send the verification code right now. Please try again in a few minutes.")
    out: dict = {"ok": True, "expires_in": 300}
    if not settings.is_prod and settings.sms_provider == "console":
        out["dev_otp"] = otp  # dev convenience only; never in production
    return out


@router.post("/otp/verify", dependencies=[Depends(limiter("otp-verify", 30, 600))])
async def otp_verify(body: OtpVerifyIn, response: Response, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(body.phone)
    r = get_redis()
    tries = await r.incr(f"otp-tries:{phone}")
    await r.expire(f"otp-tries:{phone}", 300)
    if tries > 5:
        raise HTTPException(429, "Too many attempts. Request a new code.")
    stored = await r.get(f"otp:{phone}")
    if not stored or not hmac.compare_digest(stored, sha256(body.otp + settings.jwt_secret)):
        raise HTTPException(400, "Invalid or expired code")
    await r.delete(f"otp:{phone}", f"otp-tries:{phone}")
    user = (await db.execute(select(User).where(User.phone == phone, User.deleted_at.is_(None)))).scalars().first()
    if not user:
        role = await _member_role(db)
        user = User(email=f"{phone.lstrip('+')}@phone.fitmindflows.local", phone=phone,
                    full_name=(body.full_name or "Member").strip(), role_id=role.id, is_verified=True)
        db.add(user)
        await db.flush()
    elif not user.is_active:
        raise HTTPException(403, "This account is disabled")
    user.is_verified = True
    return await issue_tokens(db, user, response)


@router.post("/google", dependencies=[Depends(limiter("google", 20, 300))])
async def google_login(body: GoogleIn, response: Response, db: AsyncSession = Depends(get_db)):
    if not settings.google_client_id:
        raise HTTPException(501, "Google sign-in is not configured")
    try:
        info = await verify_google_token(body.id_token)
    except GoogleTokenError as e:
        raise HTTPException(401, str(e))
    email = info["email"].lower()
    user = (await db.execute(select(User).where(User.email == email, User.deleted_at.is_(None)))).scalars().first()
    if not user:
        role = await _member_role(db)
        user = User(email=email, full_name=info.get("name") or email.split("@")[0], avatar_url=info.get("picture"),
                    role_id=role.id, is_verified=True, google_sub=info.get("sub"))
        db.add(user)
        await db.flush()
    elif not user.is_active:
        raise HTTPException(403, "This account is disabled")
    else:
        if user.google_sub and info.get("sub") and user.google_sub != info["sub"]:
            raise HTTPException(401, "Invalid Google token")
        if not user.google_sub:
            user.google_sub = info.get("sub")
        user.is_verified = True  # Google asserts email_verified
    return await issue_tokens(db, user, response)


@router.post("/refresh", dependencies=[Depends(limiter("refresh", 60, 300))])
async def refresh(request: Request, response: Response, body: RefreshIn | None = None, db: AsyncSession = Depends(get_db)):
    token = (body.refresh_token if body else None) or request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Missing refresh token")
    try:
        data = decode_token(token, "refresh")
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired refresh token")
    if await is_denied(data["jti"]):
        raise HTTPException(401, "Refresh token already used or revoked")
    user = await db.get(User, uuid.UUID(data["sub"]))
    if not user or user.deleted_at or not user.is_active:
        raise HTTPException(401, "User not found or inactive")
    await _deny(data["jti"], data["exp"])  # rotation: old refresh token is single-use
    return await issue_tokens(db, user, response)


@router.post("/logout")
async def logout(request: Request, response: Response, body: RefreshIn | None = None):
    rt = (body.refresh_token if body else None) or request.cookies.get(COOKIE)
    for tok, kind in ((rt, "refresh"), (request.headers.get("authorization", "")[7:] or None, "access")):
        if tok:
            try:
                d = decode_token(tok, kind)
                await _deny(d["jti"], d["exp"])
            except jwt.PyJWTError:
                pass
    response.delete_cookie(COOKIE, path="/api/v1/auth")
    return {"ok": True}


@router.post("/forgot-password", dependencies=[Depends(limiter("forgot", 5, 900))])
async def forgot_password(body: ForgotIn, db: AsyncSession = Depends(get_db)):
    await hit(f"forgot-id:{body.email.lower()}", 3, 900)  # stop mail-bombing one address from many IPs
    user = (await db.execute(select(User).where(User.email == body.email.lower(), User.deleted_at.is_(None)))).scalars().first()
    out: dict = {"ok": True, "detail": "If that email exists, a reset link has been sent."}
    if user and user.is_active:
        token = create_purpose_token(str(user.id), "reset", 30)
        link = f"{settings.frontend_url}/reset-password?token={token}"
        fire_and_forget(send_email(user.email, "Reset your FitMindFlows password",
                                   f"Use this link to reset your password (valid 30 minutes):\n{link}"))
        if not settings.is_prod:
            out["dev_reset_token"] = token
    return out


@router.post("/reset-password", dependencies=[Depends(limiter("reset", 10, 900))])
async def reset_password(body: ResetIn, db: AsyncSession = Depends(get_db)):
    try:
        data = decode_token(body.token, "reset")
    except jwt.PyJWTError:
        raise HTTPException(400, "Reset link is invalid or has expired")
    user = await db.get(User, uuid.UUID(data["sub"]))
    if not user or user.deleted_at:
        raise HTTPException(400, "Reset link is invalid or has expired")
    if not await _consume(data["jti"], data["exp"]):  # atomic SET NX: a token can be redeemed exactly once
        raise HTTPException(400, "Reset link has already been used")
    user.password_hash = hash_password(body.new_password)
    return {"ok": True}


@router.post("/verify-email", dependencies=[Depends(limiter("verify-email", 30, 900))])
async def verify_email(body: VerifyEmailIn, db: AsyncSession = Depends(get_db)):
    try:
        data = decode_token(body.token, "verify")
    except jwt.PyJWTError:
        raise HTTPException(400, "Verification link is invalid or has expired")
    user = await db.get(User, uuid.UUID(data["sub"]))
    if not user or user.deleted_at or user.email != data.get("email"):
        raise HTTPException(400, "Verification link is invalid or has expired")
    if user.is_verified:
        return {"ok": True, "already_verified": True}
    if not await _consume(data["jti"], data["exp"]):
        raise HTTPException(400, "Verification link has already been used")
    user.is_verified = True
    return {"ok": True, "already_verified": False}


@router.post("/resend-verification", dependencies=[Depends(limiter("resend-verify", 5, 3600))])
async def resend_verification(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await hit(f"resend-verify-user:{au.id}", 3, 3600)
    user = await db.get(User, au.id)
    if user.is_verified:
        return {"ok": True, "already_verified": True}
    token = send_verification_email(user)
    out: dict = {"ok": True, "already_verified": False}
    if token and not settings.is_prod:
        out["dev_verify_token"] = token
    return out


@router.post("/change-password")
async def change_password(body: ChangePwIn, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    u = await db.get(User, au.id)
    if u.password_hash and not verify_password(body.current_password or "", u.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    u.password_hash = hash_password(body.new_password)
    return {"ok": True}


@router.get("/me")
async def me(au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return await me_out(db, au)


@router.patch("/me")
async def update_me(body: ProfileIn, request: Request, au: AuthUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if "phone" in data:
        data["phone"] = normalize_phone(data["phone"])
    u = await db.get(User, au.id)
    for k, v in data.items():
        setattr(u, k, v)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "That phone number is already in use")
    return await me_out(db, AuthUser(u, au.role))
