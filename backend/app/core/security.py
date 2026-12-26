import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

_ph = PasswordHasher()


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(pw: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return _ph.verify(hashed, pw)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def _encode(sub: str, kind: str, ttl: timedelta, extra: dict | None = None) -> tuple[str, str, int]:
    now = datetime.now(UTC)
    jti = uuid.uuid4().hex
    exp = now + ttl
    payload = {"sub": sub, "type": kind, "jti": jti, "iat": now, "exp": exp, **(extra or {})}
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, jti, int(ttl.total_seconds())


def create_access_token(user_id: str) -> tuple[str, str, int]:
    return _encode(user_id, "access", timedelta(minutes=settings.access_token_minutes))


def create_refresh_token(user_id: str) -> tuple[str, str, int]:
    return _encode(user_id, "refresh", timedelta(days=settings.refresh_token_days))


def create_purpose_token(user_id: str, purpose: str, minutes: int, extra: dict | None = None) -> str:
    return _encode(user_id, purpose, timedelta(minutes=minutes), extra)[0]


def decode_token(token: str, expected: str) -> dict:
    """Raises jwt.PyJWTError on any problem."""
    data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    if data.get("type") != expected:
        raise jwt.InvalidTokenError("wrong token type")
    return data


def random_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def hmac_sha256(secret: str, msg: str | bytes) -> str:
    b = msg.encode() if isinstance(msg, str) else msg
    return hmac.new(secret.encode(), b, hashlib.sha256).hexdigest()
