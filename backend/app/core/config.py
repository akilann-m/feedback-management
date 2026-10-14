from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List

class Settings(BaseSettings):
    PROJECT_NAME: str = "Opsdesk API"
    VERSION: str = "2.4.0"
    API_V1_STR: str = "/api/v1"
    
    # Security & Keys
    SECRET_KEY: str = "opsdesk-super-secret-zero-trust-key-2026"
    WEBHOOK_SECRET: str = "whsec_opsdesk_enterprise_secret_a7b9c1d2e3"
    
    # Email Subaddressing & Inbound Domain
    SUPPORT_EMAIL_LOCAL: str = "support"
    SUPPORT_DOMAIN: str = "opsdesk.internal"
    
    # Email Outbound / Notifications Provider
    # Supported: "smtp", "gmail", "office365", "ses", "sendgrid", "console", "mock"
    EMAIL_PROVIDER: str = "smtp"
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
    
    # ClamAV Antivirus
    CLAMAV_HOST: str = "localhost"
    CLAMAV_PORT: int = 3310
    CLAMAV_POLICY: str = "required"  # "required" (fail-closed) or "off"
    
    # Backend URL
    BACKEND_URL: str = "https://marble-ohio-highlights-inf.trycloudflare.com"
    BACKEND_BASE_URL: str = "https://marble-ohio-highlights-inf.trycloudflare.com"
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://10.10.183.9:5173",
        "http://10.10.183.9:8000",
        "http://10.10.183.9:3000",
        "https://production-somerset-amended-senior.trycloudflare.com",
        "https://fighters-cigarette-cheats-vice.trycloudflare.com",
        "https://ventures-out-expanding-gnome.trycloudflare.com",
        "https://marble-ohio-highlights-inf.trycloudflare.com"
    ]

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )

settings = Settings()

