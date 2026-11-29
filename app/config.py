from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings
from functools import lru_cache
from pathlib import Path

# Project-root .env, resolved from this file so it is found no matter which
# directory the app is started from. Real environment variables still win.
ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    # App
    APP_NAME: str = "iCruise API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    # Database — required, read from the .env file. Deliberately has no default
    # so a missing/misconfigured .env fails loudly instead of silently pointing
    # the app at some other database.
    DATABASE_URL: str

    # JWT
    SECRET_KEY: str = "your-super-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours (one session day)

    # CORS — the allowed origins come from .env only, nothing is hardcoded here.
    # Comma-separated, read from ALLOWED_ORIGINS or, failing that,
    # BACKEND_CORS_ORIGINS (the key the app's CORS middleware already uses):
    #   ALLOWED_ORIGINS=http://localhost:8080,http://YOUR_SERVER_IP:3000
    # Kept as a raw string so a comma-separated value doesn't have to be JSON.
    ALLOWED_ORIGINS_RAW: str = Field(
        "",
        validation_alias=AliasChoices("ALLOWED_ORIGINS", "BACKEND_CORS_ORIGINS"),
    )

    @property
    def ALLOWED_ORIGINS(self) -> list[str]:
        origins = [o.strip() for o in self.ALLOWED_ORIGINS_RAW.split(",") if o.strip()]
        if not origins:
            raise RuntimeError(
                "No CORS origins configured. Add ALLOWED_ORIGINS=... "
                "(or BACKEND_CORS_ORIGINS=...) to the .env file."
            )
        return origins

    class Config:
        env_file = str(ENV_FILE)
        env_file_encoding = "utf-8"
        # .env also holds keys for other settings objects (email, OAuth, Stripe,
        # LangChain...). Ignore them instead of failing validation.
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
