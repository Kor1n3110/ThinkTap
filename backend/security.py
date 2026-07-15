from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time

from config import settings


PBKDF2_ITERATIONS = 600_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt_b64, digest_b64 = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        salt = base64.b64decode(salt_b64, validate=True)
        expected = base64.b64decode(digest_b64, validate=True)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(iterations))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def hash_secret(value: str) -> str:
    return hmac.new(settings.secret_key.encode(), value.encode(), hashlib.sha256).hexdigest()


def create_reset_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def create_reset_token() -> str:
    return secrets.token_urlsafe(32)


def create_session_token() -> str:
    return secrets.token_urlsafe(48)


def _base64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode()


def _base64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_access_token(user_id: int, nickname: str, session_id: int, lifetime_seconds: int = 600) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {"sub": str(user_id), "sid": session_id, "nickname": nickname, "iat": now, "exp": now + lifetime_seconds, "iss": "thinktap", "type": "access"}
    encoded_header = _base64url_encode(json.dumps(header, separators=(",", ":")).encode())
    encoded_payload = _base64url_encode(json.dumps(payload, separators=(",", ":")).encode())
    signature = hmac.new(settings.secret_key.encode(), f"{encoded_header}.{encoded_payload}".encode(), hashlib.sha256).digest()
    return f"{encoded_header}.{encoded_payload}.{_base64url_encode(signature)}"


def decode_access_token(token: str) -> dict[str, object] | None:
    try:
        encoded_header, encoded_payload, encoded_signature = token.split(".")
        expected = hmac.new(settings.secret_key.encode(), f"{encoded_header}.{encoded_payload}".encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _base64url_decode(encoded_signature)):
            return None
        header = json.loads(_base64url_decode(encoded_header))
        payload = json.loads(_base64url_decode(encoded_payload))
        if header.get("alg") != "HS256" or payload.get("iss") != "thinktap" or payload.get("type") != "access":
            return None
        now = int(time.time())
        issued_at = int(payload["iat"])
        expires_at = int(payload["exp"])
        if issued_at > now + 60 or expires_at <= now or expires_at <= issued_at:
            return None
        if int(payload["sid"]) <= 0 or int(str(payload["sub"])) <= 0:
            return None
        return payload
    except (ValueError, TypeError, KeyError, json.JSONDecodeError):
        return None


DUMMY_PASSWORD_HASH = hash_password("not-a-real-user-password")
