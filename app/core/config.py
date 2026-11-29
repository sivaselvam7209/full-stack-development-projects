from typing import List
import os
from pathlib import Path
from dotenv import load_dotenv

# Project-root .env, resolved from this file so it is found no matter which
# directory the app is started from. Real environment variables still win.
ENV_FILE = Path(__file__).resolve().parent.parent.parent / ".env"
load_dotenv(ENV_FILE if ENV_FILE.exists() else None)


def _env_required(name: str) -> str:
    """Read a setting that must come from .env — no hardcoded fallback."""
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} is not set. Add {name}=... to the .env file.")
    return value


class Settings:
    # Application
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "iCruise Backend")
    DEBUG: bool = os.getenv("DEBUG", "False") == "True"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    
    # Database — the connection string comes from .env (DATABASE_URL). No URL or
    # credential is hardcoded here; the POSTGRES_* parts below are only used to
    # compose a URL for environments that set the pieces instead of a full URL.
    POSTGRES_SERVER: str = os.getenv("POSTGRES_SERVER", "")
    POSTGRES_USER: str = os.getenv("POSTGRES_USER", "")
    POSTGRES_PASSWORD: str = os.getenv("POSTGRES_PASSWORD", "")
    POSTGRES_DB: str = os.getenv("POSTGRES_DB", "")
    POSTGRES_PORT: str = os.getenv("POSTGRES_PORT", "")

    @property
    def DATABASE_URL(self) -> str:
        url = os.getenv("DATABASE_URL", "").strip()
        if url:
            return url
        # Fallback for environments that set the parts instead of a full URL —
        # every part still comes from .env, nothing defaults to localhost.
        parts = {
            "POSTGRES_USER": self.POSTGRES_USER,
            "POSTGRES_PASSWORD": self.POSTGRES_PASSWORD,
            "POSTGRES_SERVER": self.POSTGRES_SERVER,
            "POSTGRES_PORT": self.POSTGRES_PORT,
            "POSTGRES_DB": self.POSTGRES_DB,
        }
        if all(parts.values()):
            return (
                f"postgresql://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
                f"@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
            )
        missing = ", ".join(k for k, v in parts.items() if not v)
        raise RuntimeError(
            "DATABASE_URL is not set in the .env file. Add DATABASE_URL=... "
            f"(or set the missing parts: {missing})."
        )


    # JWT
    SECRET_KEY: str = os.getenv("SECRET_KEY", "supersecretkey123456")
    ALGORITHM: str = os.getenv("ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", 480))
    
    # CORS
    # BACKEND_CORS_ORIGINS: List[str] = os.getenv("BACKEND_CORS_ORIGINS", "").split(",") if os.getenv("BACKEND_CORS_ORIGINS") else []
    BACKEND_CORS_ORIGINS: List[str] = [origin.strip() for origin in os.getenv("BACKEND_CORS_ORIGINS", "").split(",")] if os.getenv("BACKEND_CORS_ORIGINS") else []
    
    # Email
    EMAIL_USERNAME: str = os.getenv("EMAIL_USERNAME", "")
    EMAIL_PASSWORD: str = os.getenv("EMAIL_PASSWORD", "")
    EMAIL_HOST: str = os.getenv("EMAIL_HOST", "smtp.gmail.com")
    EMAIL_PORT: int = int(os.getenv("EMAIL_PORT", 465))

    # Uploads
    UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", "uploads")
    
    # Frontend URL (used in emails, OAuth redirects) — must come from .env, or
    # a deployed server silently mails out localhost links.
    FRONTEND_URL: str = _env_required("FRONTEND_URL")

    # i add this for oauth login
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")
    GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI")

    # Web Push (VAPID) — traveler push notifications. Generate a keypair once with
    # `python app/scripts/generate_vapid_keys.py` and paste the values into .env.
    # Left optional (not _env_required) so the app still boots without them —
    # push sending just no-ops with a warning until they're configured.
    VAPID_PUBLIC_KEY: str  = os.getenv("VAPID_PUBLIC_KEY", "").strip()
    VAPID_PRIVATE_KEY: str = os.getenv("VAPID_PRIVATE_KEY", "").strip()
    # "mailto:" contact required by the Web Push protocol so a push service can
    # reach the sender about a misbehaving endpoint. Falls back to EMAIL_USERNAME.
    VAPID_CLAIM_EMAIL: str  = os.getenv("VAPID_CLAIM_EMAIL", "").strip() or os.getenv("EMAIL_USERNAME", "").strip()


settings = Settings()