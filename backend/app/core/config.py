import os
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Opsdesk Dynamic Project Platform"
    VERSION: str = "3.0.0"
    API_V1_STR: str = "/api/v1"

    # Database & Redis
    DATABASE_URL: str = "postgresql+asyncpg://opsdesk:opsdesk_dev_pass@127.0.0.1:5439/opsdesk"
    REDIS_URL: str = "redis://localhost:6379/0"
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_TIMEOUT_SECONDS: int = 15
    DB_POOL_RECYCLE_SECONDS: int = 1800
    DB_STATEMENT_TIMEOUT_MS: int = 30000

    # Security & JWT Auth
    SECRET_KEY: str = "opsdesk-dev-secret-key-change-in-production-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    COOKIE_SECURE: bool = False
    WEBHOOK_SECRET: str = "whsec_opsdesk_enterprise_secret_a7b9c1d2e3"

    # Private Evidence Storage
    VAULT_STORAGE_DIR: str = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "vault_storage",
    )
    MAX_UPLOAD_SIZE_BYTES: int = 50 * 1024 * 1024

    # Email Subaddressing & Inbound Domain
    SUPPORT_EMAIL_LOCAL: str = "support"
    SUPPORT_DOMAIN: str = "opsdesk.internal"

    # Email Outbound / Notifications Provider
    # Supported: "smtp", "gmail", "office365", "sendgrid", "console", "mock"
    EMAIL_PROVIDER: str = "mock"
    EMAIL_NOTIFICATIONS_ENABLED: bool = True
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False
    EMAIL_FROM_NAME: str = "Opsdesk Support"
    EMAIL_FROM_ADDRESS: str = "notifications@opsdesk.internal"
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    EMAIL_RETRY_ATTEMPTS: int = 3
    EMAIL_DEDUPLICATION_WINDOW_SECONDS: int = 60

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )


settings = Settings()
