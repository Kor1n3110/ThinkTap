from __future__ import annotations

import re
import sqlite3
import time
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StrictBool, field_validator, model_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

from config import settings
from database import get_connection, initialize_database
from rate_limit import rate_limiter
from notifications import send_reset_code
from security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    create_reset_code,
    create_reset_token,
    create_session_token,
    decode_access_token,
    hash_password,
    hash_secret,
    verify_password,
)


ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIST_DIR = ROOT_DIR / "web" / "dist"
WEB_INDEX_FILE = WEB_DIST_DIR / "index.html"
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
PHONE_PATTERN = re.compile(r"^[\d\s+()-]+$")
REFRESH_COOKIE = "thinktap_refresh"
LEGACY_SESSION_COOKIE = "thinktap_session"
RESET_COOKIE = "thinktap_reset"
MAX_REQUEST_BYTES = 16 * 1024
MAX_UPLOAD_BYTES = 6 * 1024 * 1024
MAX_QUIZ_BYTES = 5 * 1024 * 1024

app = FastAPI(
    title="ThinkTap API",
    version="1.1.0",
    docs_url=None if settings.environment == "production" else "/docs",
    redoc_url=None if settings.environment == "production" else "/redoc",
    openapi_url=None if settings.environment == "production" else "/openapi.json",
)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(settings.allowed_hosts))
logger = logging.getLogger("thinktap.auth")


class RegisterRequest(BaseModel):
    nickname: str = Field(min_length=2, max_length=40, pattern=r"^[\w.-]+$")
    emailOrPhone: str = Field(min_length=5, max_length=100)
    password: str = Field(min_length=12, max_length=128)
    passwordConfirmation: str = Field(min_length=12, max_length=128)
    acceptedTerms: StrictBool
    role: Literal["organizer", "participant"] = "organizer"

    @field_validator("nickname", "emailOrPhone")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()


class LoginRequest(BaseModel):
    emailOrPhone: str = Field(min_length=5, max_length=100)
    password: str = Field(min_length=6, max_length=128)


class ForgotPasswordRequest(BaseModel):
    emailOrPhone: str = Field(min_length=5, max_length=100)


class VerifyCodeRequest(BaseModel):
    emailOrPhone: str = Field(min_length=5, max_length=100)
    code: str = Field(pattern=r"^\d{6}$")


class ResetPasswordRequest(BaseModel):
    newPassword: str = Field(min_length=12, max_length=128)
    passwordConfirmation: str = Field(min_length=12, max_length=128)


class ProfileUpdateRequest(BaseModel):
    nickname: str | None = Field(default=None, min_length=2, max_length=40, pattern=r"^[\w.-]+$")
    email: str | None = Field(default=None, min_length=5, max_length=100)
    currentPassword: str | None = Field(default=None, min_length=6, max_length=128)

    @field_validator("nickname", "email", "currentPassword")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_changes(self):
        if self.nickname is None and self.email is None:
            raise ValueError("Нет изменений для сохранения")
        return self


def normalize_identity(value: str) -> tuple[str, str]:
    value = value.strip()
    if "@" in value:
        normalized = value.lower()
        if not EMAIL_PATTERN.fullmatch(normalized):
            raise HTTPException(status_code=422, detail="Некорректный email или номер телефона")
        return normalized, "email"
    if not PHONE_PATTERN.fullmatch(value):
        raise HTTPException(status_code=422, detail="Некорректный email или номер телефона")
    digits = re.sub(r"\D", "", value)
    if len(digits) == 10:
        digits = "7" + digits
    elif len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    if not 11 <= len(digits) <= 15:
        raise HTTPException(status_code=422, detail="Некорректный email или номер телефона")
    return f"+{digits}", "phone"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_db_time(value: datetime) -> str:
    return value.isoformat()


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=24 * 60 * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/",
    )


def create_session(response: Response, user_id: int, nickname: str) -> str:
    token = create_session_token()
    with get_connection() as connection:
        cursor = connection.execute(
            "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
            (user_id, hash_secret(token), as_db_time(utc_now() + timedelta(hours=24))),
        )
        session_id = cursor.lastrowid
        connection.execute(
            """
            UPDATE sessions SET revoked_at=?
            WHERE user_id=? AND revoked_at IS NULL AND id NOT IN (
                SELECT id FROM sessions WHERE user_id=? AND revoked_at IS NULL
                ORDER BY created_at DESC,id DESC LIMIT 10
            )
            """,
            (as_db_time(utc_now()), user_id, user_id),
        )
    set_refresh_cookie(response, token)
    return create_access_token(user_id, nickname, session_id)


def current_user(request: Request) -> sqlite3.Row | None:
    authorization = request.headers.get("authorization", "")
    if authorization:
        if not authorization.startswith("Bearer "):
            return None
        payload = decode_access_token(authorization[7:])
        if not payload:
            return None
        with get_connection() as connection:
            row = connection.execute(
                """
                SELECT users.id,users.nickname,users.identity,users.identity_type,
                       users.email,users.role,sessions.expires_at
                FROM sessions JOIN users ON users.id=sessions.user_id
                WHERE sessions.id=? AND sessions.user_id=? AND sessions.revoked_at IS NULL
                """,
                (int(payload["sid"]), int(str(payload["sub"]))),
            ).fetchone()
            if not row or datetime.fromisoformat(row["expires_at"]) <= utc_now():
                return None
            return row
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        return None
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT users.id, users.nickname, users.identity, users.identity_type,
                   users.email, users.role,
                   sessions.id AS session_id, sessions.expires_at
            FROM sessions JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.revoked_at IS NULL
            """,
            (hash_secret(token),),
        ).fetchone()
        if not row or datetime.fromisoformat(row["expires_at"]) <= utc_now():
            return None
        return row


from quizzes import UPLOAD_DIR, create_router
from live_quiz import create_live_router, register_live_websocket
from social import create_social_router

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.include_router(create_router(current_user))
app.include_router(create_live_router(current_user))
app.include_router(create_social_router(current_user))


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if request.url.path == "/api/upload":
                limit = MAX_UPLOAD_BYTES
            elif request.url.path.startswith("/api/quizzes") or request.url.path.startswith("/api/questions"):
                limit = MAX_QUIZ_BYTES
            else:
                limit = MAX_REQUEST_BYTES
            if int(content_length) > limit:
                return JSONResponse({"detail": "Request body too large"}, status_code=413)
        except ValueError:
            return JSONResponse({"detail": "Invalid Content-Length"}, status_code=400)

    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        if origin and origin not in settings.allowed_origins:
            return JSONResponse({"detail": "Origin is not allowed"}, status_code=403)

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; "
        "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
    if request.url.path.startswith("/api/") or request.url.path.endswith(".html"):
        response.headers["Cache-Control"] = "no-store"
    if settings.cookie_secure:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.on_event("startup")
def startup() -> None:
    initialize_database()


register_live_websocket(app)


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response) -> dict[str, str]:
    rate_limiter.check(f"register:ip:{client_ip(request)}", limit=5, window_seconds=3600)
    if not payload.acceptedTerms:
        raise HTTPException(status_code=422, detail="Необходимо принять условия и политику конфиденциальности")
    if payload.password != payload.passwordConfirmation:
        raise HTTPException(status_code=422, detail="Пароли не совпадают")
    identity, identity_type = normalize_identity(payload.emailOrPhone)
    try:
        with get_connection() as connection:
            if connection.execute(
                "SELECT 1 FROM users WHERE identity=? OR email=?", (identity, identity)
            ).fetchone():
                raise HTTPException(status_code=409, detail="Email или номер телефона уже используется")
            cursor = connection.execute(
                "INSERT INTO users (nickname, identity, identity_type, email, role, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
                (payload.nickname, identity, identity_type, identity if identity_type == "email" else None, payload.role, hash_password(payload.password)),
            )
            user_id = cursor.lastrowid
    except sqlite3.IntegrityError as error:
        raise HTTPException(status_code=409, detail="Не удалось создать аккаунт с указанными данными") from error
    access_token = create_session(response, user_id, payload.nickname)
    return {"message": "Регистрация успешно выполнена", "accessToken": access_token, "tokenType": "bearer", "role": payload.role}


@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request, response: Response) -> dict[str, str]:
    identity, _ = normalize_identity(payload.emailOrPhone)
    ip = client_ip(request)
    rate_limiter.check(f"login:ip:{ip}", limit=20, window_seconds=900)
    rate_limiter.check(f"login:identity:{hash_secret(identity)}", limit=5, window_seconds=900)
    with get_connection() as connection:
        user = connection.execute(
            "SELECT id, nickname, password_hash FROM users WHERE identity = ? OR email = ? LIMIT 1",
            (identity, identity),
        ).fetchone()
    password_hash = user["password_hash"] if user else DUMMY_PASSWORD_HASH
    valid = verify_password(payload.password, password_hash)
    if not user or not valid:
        raise HTTPException(status_code=401, detail="Неверный email, номер телефона или пароль")
    access_token = create_session(response, user["id"], user["nickname"])
    return {"message": "Вход выполнен", "nickname": user["nickname"], "accessToken": access_token, "tokenType": "bearer"}


@app.post("/api/auth/refresh")
def refresh_access_token(request: Request, response: Response) -> dict[str, str]:
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Refresh token недействителен")
    with get_connection() as connection:
        session = connection.execute(
            """
            SELECT sessions.id, sessions.user_id, sessions.expires_at, users.nickname
            FROM sessions JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.revoked_at IS NULL
            """,
            (hash_secret(token),),
        ).fetchone()
        if not session or datetime.fromisoformat(session["expires_at"]) <= utc_now():
            raise HTTPException(status_code=401, detail="Refresh token недействителен")
        consumed = connection.execute(
            "UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
            (as_db_time(utc_now()), session["id"]),
        )
        if consumed.rowcount != 1:
            raise HTTPException(status_code=401, detail="Refresh token недействителен")
    access_token = create_session(response, session["user_id"], session["nickname"])
    return {"accessToken": access_token, "tokenType": "bearer"}


@app.post("/api/auth/logout", status_code=204)
def logout(request: Request, response: Response) -> Response:
    token = request.cookies.get(REFRESH_COOKIE)
    authorization = request.headers.get("authorization", "")
    access_payload = decode_access_token(authorization[7:]) if authorization.startswith("Bearer ") else None
    if token or access_payload:
        with get_connection() as connection:
            if token:
                connection.execute(
                    "UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL",
                    (as_db_time(utc_now()), hash_secret(token)),
                )
            if access_payload:
                connection.execute(
                    "UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
                    (as_db_time(utc_now()), int(access_payload["sid"]), int(str(access_payload["sub"]))),
                )
    response.delete_cookie(REFRESH_COOKIE, path="/", secure=settings.cookie_secure, samesite="strict")
    response.delete_cookie(LEGACY_SESSION_COOKIE, path="/", secure=settings.cookie_secure, samesite="strict")
    response.status_code = 204
    return response


@app.get("/api/auth/me")
def me(request: Request) -> dict[str, str | None]:
    user = current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Требуется вход")
    return {
        "nickname": user["nickname"],
        "identity": user["identity"],
        "identityType": user["identity_type"],
        "phone": user["identity"] if user["identity_type"] == "phone" else None,
        "email": user["email"],
        "role": user["role"],
    }


@app.patch("/api/profile")
def update_profile(payload: ProfileUpdateRequest, request: Request) -> dict[str, str | None]:
    user = current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Требуется вход")
    rate_limiter.check(f"profile:update:user:{user['id']}", limit=20, window_seconds=3600)
    nickname = payload.nickname if payload.nickname is not None else user["nickname"]
    email = user["email"]

    if payload.email is not None:
        normalized_email, identity_type = normalize_identity(payload.email)
        if identity_type != "email":
            raise HTTPException(status_code=422, detail="Введите корректный email")
        if user["identity_type"] == "email" and normalized_email != user["identity"]:
            raise HTTPException(status_code=422, detail="Основной email нельзя изменить в этом разделе")
        if normalized_email != email:
            if not payload.currentPassword:
                raise HTTPException(status_code=422, detail="Введите текущий пароль для привязки email")
            with get_connection() as connection:
                password_row = connection.execute(
                    "SELECT password_hash FROM users WHERE id=?", (user["id"],)
                ).fetchone()
            if not password_row or not verify_password(payload.currentPassword, password_row["password_hash"]):
                raise HTTPException(status_code=403, detail="Текущий пароль указан неверно")
        email = normalized_email

    try:
        with get_connection() as connection:
            if email and connection.execute(
                "SELECT 1 FROM users WHERE id<>? AND (identity=? OR email=?)",
                (user["id"], email, email),
            ).fetchone():
                raise HTTPException(status_code=409, detail="Этот email уже используется")
            connection.execute(
                "UPDATE users SET nickname=?,email=?,updated_at=? WHERE id=?",
                (nickname, email, as_db_time(utc_now()), user["id"]),
            )
    except sqlite3.IntegrityError as error:
        raise HTTPException(status_code=409, detail="Этот никнейм уже используется") from error

    return {
        "nickname": nickname,
        "identity": user["identity"],
        "identityType": user["identity_type"],
        "phone": user["identity"] if user["identity_type"] == "phone" else None,
        "email": email,
        "role": user["role"],
    }


def deliver_password_reset(identity: str, identity_type: str, reset_code: str) -> None:
    try:
        delivered = send_reset_code(identity, identity_type, reset_code)
        if not delivered:
            logger.warning("Password reset delivery provider is not configured for %s", identity_type)
    except Exception:
        # Never expose provider details or the existence of an account to the client.
        logger.exception("Password reset delivery failed for channel %s", identity_type)


@app.post("/api/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, background_tasks: BackgroundTasks) -> dict[str, str]:
    started = time.perf_counter()
    identity, identity_type = normalize_identity(payload.emailOrPhone)
    rate_limiter.check(f"forgot:ip:{client_ip(request)}", limit=20, window_seconds=3600)
    rate_limiter.check(f"forgot:identity:{hash_secret(identity)}", limit=5, window_seconds=900)
    reset_code = create_reset_code()
    code_hash = hash_secret(reset_code)
    with get_connection() as connection:
        user = connection.execute(
            "SELECT id FROM users WHERE identity = ? OR email = ? LIMIT 1", (identity, identity)
        ).fetchone()
        if user:
            connection.execute(
                "UPDATE password_reset_codes SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
                (as_db_time(utc_now()), user["id"]),
            )
            connection.execute(
                "INSERT INTO password_reset_codes (user_id, code_hash, expires_at) VALUES (?, ?, ?)",
                (user["id"], code_hash, as_db_time(utc_now() + timedelta(minutes=10))),
            )
            background_tasks.add_task(deliver_password_reset, identity, identity_type, reset_code)
    remaining = 0.35 - (time.perf_counter() - started)
    if remaining > 0:
        time.sleep(remaining)
    return {"message": "Если аккаунт существует, мы отправили инструкцию по восстановлению пароля."}


@app.post("/api/auth/verify-code")
def verify_code(payload: VerifyCodeRequest, request: Request, response: Response) -> dict[str, str]:
    identity, _ = normalize_identity(payload.emailOrPhone)
    rate_limiter.check(f"verify:ip:{client_ip(request)}", limit=20, window_seconds=900)
    rate_limiter.check(f"verify:identity:{hash_secret(identity)}", limit=5, window_seconds=900)
    now = utc_now()
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT password_reset_codes.id, password_reset_codes.user_id,
                   password_reset_codes.code_hash, password_reset_codes.expires_at,
                   password_reset_codes.attempt_count
            FROM password_reset_codes
            JOIN users ON users.id = password_reset_codes.user_id
            WHERE (users.identity = ? OR users.email = ?)
              AND password_reset_codes.used_at IS NULL
            ORDER BY password_reset_codes.created_at DESC LIMIT 1
            """,
            (identity, identity),
        ).fetchone()
        valid = bool(
            row
            and row["attempt_count"] < 5
            and datetime.fromisoformat(row["expires_at"]) >= now
            and row["code_hash"] == hash_secret(payload.code)
        )
        if not valid:
            if row:
                attempts = row["attempt_count"] + 1
                used_at = as_db_time(now) if attempts >= 5 else None
                connection.execute(
                    "UPDATE password_reset_codes SET attempt_count = ?, used_at = COALESCE(?, used_at) WHERE id = ?",
                    (attempts, used_at, row["id"]),
                )
            raise HTTPException(status_code=400, detail="Неверный или просроченный код")

        consumed = connection.execute(
            "UPDATE password_reset_codes SET used_at = ? WHERE id = ? AND used_at IS NULL",
            (as_db_time(now), row["id"]),
        )
        if consumed.rowcount != 1:
            raise HTTPException(status_code=400, detail="Неверный или просроченный код")
        token = create_reset_token()
        connection.execute(
            "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
            (row["user_id"], hash_secret(token), as_db_time(now + timedelta(minutes=15))),
        )
    response.set_cookie(
        RESET_COOKIE,
        token,
        max_age=15 * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/api/auth/reset-password",
    )
    return {"message": "Код подтверждён"}


@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, response: Response) -> dict[str, str]:
    rate_limiter.check(f"reset:ip:{client_ip(request)}", limit=5, window_seconds=900)
    if payload.newPassword != payload.passwordConfirmation:
        raise HTTPException(status_code=422, detail="Пароли не совпадают")
    token = request.cookies.get(RESET_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Сессия восстановления недействительна")
    now = utc_now()
    with get_connection() as connection:
        token_row = connection.execute(
            "SELECT id, user_id, expires_at FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL",
            (hash_secret(token),),
        ).fetchone()
        if not token_row or datetime.fromisoformat(token_row["expires_at"]) < now:
            raise HTTPException(status_code=400, detail="Сессия восстановления недействительна")
        consumed = connection.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL",
            (as_db_time(now), token_row["id"]),
        )
        if consumed.rowcount != 1:
            raise HTTPException(status_code=400, detail="Сессия восстановления недействительна")
        connection.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
            (hash_password(payload.newPassword), as_db_time(now), token_row["user_id"]),
        )
        connection.execute(
            "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
            (as_db_time(now), token_row["user_id"]),
        )
        connection.execute(
            "UPDATE password_reset_codes SET used_at = COALESCE(used_at, ?) WHERE user_id = ?",
            (as_db_time(now), token_row["user_id"]),
        )
        connection.execute(
            "UPDATE password_reset_tokens SET used_at = COALESCE(used_at, ?) WHERE user_id = ?",
            (as_db_time(now), token_row["user_id"]),
        )
    response.delete_cookie(RESET_COOKIE, path="/api/auth/reset-password", secure=settings.cookie_secure, samesite="strict")
    return {"message": "Пароль успешно изменён"}


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


if (WEB_DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=WEB_DIST_DIR / "assets"), name="web-assets")


@app.get("/{spa_path:path}", include_in_schema=False)
def react_spa(spa_path: str):
    """Serve Vite assets and let React Router handle application routes."""
    if spa_path == "api" or spa_path.startswith(("api/", "uploads/", "ws/")):
        raise HTTPException(status_code=404, detail="Not found")
    if not WEB_INDEX_FILE.is_file():
        raise HTTPException(
            status_code=503,
            detail="Frontend is not built. Run `pnpm --dir web build` before the integrated server.",
        )
    requested_file = (WEB_DIST_DIR / spa_path).resolve()
    if WEB_DIST_DIR.resolve() in requested_file.parents and requested_file.is_file():
        return FileResponse(requested_file)
    return FileResponse(WEB_INDEX_FILE, headers={"Cache-Control": "no-store"})
