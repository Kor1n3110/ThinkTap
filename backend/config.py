from __future__ import annotations

import os
import secrets
import warnings
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent
DEVELOPMENT_SECRET_FILE = BASE_DIR / "data" / ".dev-secret"
load_dotenv(PROJECT_DIR / ".env", override=False)


def _as_bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    environment: str
    secret_key: str
    database_path: Path
    cookie_secure: bool
    allowed_hosts: tuple[str, ...]
    allowed_origins: tuple[str, ...]
    smtp_host: str
    smtp_port: int
    smtp_username: str
    smtp_password: str
    smtp_from_email: str
    smtp_use_tls: bool
    smtp_use_ssl: bool
    notification_timeout: float
    sms_webhook_url: str
    sms_api_key: str
    sms_sender: str


def load_settings() -> Settings:
    environment = os.getenv("THINKTAP_ENV", "development").lower()
    secret_key = os.getenv("THINKTAP_SECRET_KEY", "")
    database_value = os.getenv("THINKTAP_DATABASE_PATH", "")

    if environment == "production" and len(secret_key) < 32:
        raise RuntimeError("THINKTAP_SECRET_KEY must contain at least 32 characters in production")
    if environment == "production" and not database_value:
        raise RuntimeError("THINKTAP_DATABASE_PATH must point outside the project in production")
    if not secret_key:
        DEVELOPMENT_SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
        try:
            secret_key = DEVELOPMENT_SECRET_FILE.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            secret_key = secrets.token_urlsafe(48)
            try:
                DEVELOPMENT_SECRET_FILE.write_text(secret_key, encoding="utf-8")
                os.chmod(DEVELOPMENT_SECRET_FILE, 0o600)
            except OSError:
                warnings.warn(
                    "Could not persist the development secret; sessions may expire after restart.",
                    RuntimeWarning,
                    stacklevel=2,
                )
        if len(secret_key) < 32:
            raise RuntimeError("Development secret must contain at least 32 characters")

    database_path = Path(database_value).expanduser().resolve() if database_value else BASE_DIR / "data" / "thinktap.db"
    hosts = tuple(filter(None, os.getenv("THINKTAP_ALLOWED_HOSTS", "127.0.0.1,localhost,testserver").split(",")))
    origins = tuple(filter(None, os.getenv("THINKTAP_ALLOWED_ORIGINS", "http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5190,http://localhost:5190").split(",")))
    smtp_host = os.getenv("THINKTAP_SMTP_HOST", "").strip()
    smtp_from_email = os.getenv("THINKTAP_SMTP_FROM_EMAIL", "").strip()
    smtp_use_ssl = _as_bool("THINKTAP_SMTP_USE_SSL")
    smtp_use_tls = _as_bool("THINKTAP_SMTP_USE_TLS", not smtp_use_ssl)
    if smtp_use_ssl and smtp_use_tls:
        raise RuntimeError("SMTP SSL and STARTTLS cannot be enabled at the same time")
    if environment == "production" and smtp_host and not smtp_from_email:
        raise RuntimeError("THINKTAP_SMTP_FROM_EMAIL is required when SMTP is configured")

    return Settings(
        environment=environment,
        secret_key=secret_key,
        database_path=database_path,
        cookie_secure=_as_bool("THINKTAP_COOKIE_SECURE", environment == "production"),
        allowed_hosts=hosts,
        allowed_origins=origins,
        smtp_host=smtp_host,
        smtp_port=int(os.getenv("THINKTAP_SMTP_PORT", "465" if smtp_use_ssl else "587")),
        smtp_username=os.getenv("THINKTAP_SMTP_USERNAME", "").strip(),
        smtp_password=os.getenv("THINKTAP_SMTP_PASSWORD", ""),
        smtp_from_email=smtp_from_email,
        smtp_use_tls=smtp_use_tls,
        smtp_use_ssl=smtp_use_ssl,
        notification_timeout=float(os.getenv("THINKTAP_NOTIFICATION_TIMEOUT", "10")),
        sms_webhook_url=os.getenv("THINKTAP_SMS_WEBHOOK_URL", "").strip(),
        sms_api_key=os.getenv("THINKTAP_SMS_API_KEY", ""),
        sms_sender=os.getenv("THINKTAP_SMS_SENDER", "ThinkTap").strip(),
    )


settings = load_settings()
