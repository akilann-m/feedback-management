from __future__ import annotations
import datetime
import uuid
from typing import Any, Dict, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from redis.asyncio import Redis

from app.core.config import settings

ph = PasswordHasher()

_redis_client: Optional[Redis] = None


def get_redis() -> Redis:
    """Returns a shared async Redis client."""
    global _redis_client
    if _redis_client is None:
        _redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis_client


def hash_password(password: str) -> str:
    """Hashes a plaintext password with Argon2id."""
    return ph.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verifies a plaintext password against an Argon2id hash."""
    try:
        return ph.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def create_token(
    subject: str,
    token_type: str,
    expires_delta: datetime.timedelta,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> tuple[str, str]:
    """Creates a signed JWT and returns (encoded_jwt, jti)."""
    now = datetime.datetime.now(datetime.timezone.utc)
    jti = str(uuid.uuid4())
    payload: Dict[str, Any] = {
        "sub": subject,
        "type": token_type,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)

    encoded = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded, jti


def decode_token(token: str) -> Dict[str, Any]:
    """Decodes and validates a JWT token."""
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])


async def revoke_token_jti(jti: str, ttl_seconds: int) -> None:
    """Stores a revoked token JTI in Redis until its natural expiry."""
    if ttl_seconds <= 0:
        return
    try:
        r = get_redis()
        await r.setex(f"revoked_jti:{jti}", ttl_seconds, "1")
    except Exception:
        pass


async def is_token_revoked(jti: str) -> bool:
    """Checks Redis to see whether a JWT JTI has been revoked."""
    try:
        r = get_redis()
        return bool(await r.exists(f"revoked_jti:{jti}"))
    except Exception:
        return False
