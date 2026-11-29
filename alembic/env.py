from logging.config import fileConfig
from sqlalchemy import engine_from_config
from sqlalchemy import pool
from alembic import context

import sys
import os

# Add project root to path
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

# Import Base and models
from app.models.base import Base
from app import models
from app.core.config import settings

# Alembic Config object
config = context.config

# Connection URL comes from the .env file (DATABASE_URL), never from alembic.ini.
# It is applied to the config section directly rather than via set_main_option so
# a '%' in the password isn't treated as configparser interpolation.
DB_URL = settings.DATABASE_URL

# Setup Python logging
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Provide metadata for autogenerate
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in offline mode."""

    context.configure(
        url=DB_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in online mode."""

    section = config.get_section(config.config_ini_section, {}) or {}
    section["sqlalchemy.url"] = DB_URL

    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:

        context.configure(
            connection=connection,
            target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()