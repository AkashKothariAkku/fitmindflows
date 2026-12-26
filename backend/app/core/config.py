from functools import lru_cache
from pathlib import Path

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]
BACKEND = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT / ".env"), str(BACKEND / ".env")), extra="ignore", case_sensitive=False
    )
    app_env: str = "development"
    app_name: str = "FitMindFlows"
    site_url: str = "http://localhost:3000"
    api_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:3000"
    database_url: str = "postgresql+asyncpg://fmf:fmf_dev_password@localhost:5432/fitmindflows"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = "change-me-to-a-long-random-string"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    refresh_token_days: int = 30
    seed_admin_email: str = "admin@fitmindflows.com"
    seed_admin_password: str = "ChangeMe@12345"
    google_client_id: str = ""
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    razorpay_api_base: str = "https://api.razorpay.com/v1"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True  # False for a local dev sink (MailHog/aiosmtpd) that does not speak TLS
    smtp_ssl: bool = False  # implicit TLS (port 465)
    email_from: str = "FitMindFlows <fitmindflows@gmail.com>"
    leads_notify_email: str = "fitmindflows@gmail.com"
    sms_provider: str = "console"
    msg91_auth_key: str = ""
    msg91_template_id: str = ""
    msg91_api_base: str = "https://control.msg91.com/api/v5"
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from: str = ""
    twilio_api_base: str = "https://api.twilio.com/2010-04-01"
    whatsapp_number: str = "918696610310"
    storage_backend: str = "local"
    upload_dir: str = "./uploads"
    s3_bucket: str = ""
    s3_region: str = ""
    s3_endpoint_url: str = ""
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_public_base_url: str = ""
    next_public_site_url: str = ""
    revalidate_secret: str = ""
    revalidate_url: str = ""  # where to POST /api/revalidate when the web app is not reachable at SITE_URL (docker: http://web:3000)
    rate_limit_enabled: bool = True
    cache_enabled: bool = True
    cookie_secure: bool = False
    jobs_enabled: bool = True
    jobs_interval_seconds: int = 300
    jobs_session_days: int = 14

    @field_validator("*", mode="before")
    @classmethod
    def _blank_if_comment(cls, v):
        # `KEY=    # [YOU] comment` in .env is parsed by dotenv as the comment text; treat as blank
        return "" if isinstance(v, str) and v.strip().startswith("#") else v

    @model_validator(mode="after")
    def _production_guards(self):
        if self.app_env == "production":
            weak = {"change-me-to-a-long-random-string", "change-me", "secret", "changeme", ""}
            if self.jwt_secret.strip().lower() in weak or len(self.jwt_secret) < 32:
                raise ValueError("JWT_SECRET must be set to a random string of at least 32 characters when APP_ENV=production")
            if "*" in [o.strip() for o in self.cors_origins.split(",")]:
                raise ValueError("CORS_ORIGINS must list explicit origins (no '*') when APP_ENV=production")
        return self

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_prod(self) -> bool:
        return self.app_env == "production"

    @property
    def frontend_url(self) -> str:
        return (self.next_public_site_url or self.site_url).rstrip("/")

    @property
    def upload_path(self) -> Path:
        p = Path(self.upload_dir)
        return p if p.is_absolute() else BACKEND / p


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
