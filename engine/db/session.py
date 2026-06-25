"""Engine + session factory. DATABASE_URL picks the backend (SQLite local, Postgres prod)."""
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from .models import Base

load_dotenv(encoding="utf-8")

# Default: a local SQLite file in engine/. Override with DATABASE_URL for Postgres.
_DEFAULT_DB = f"sqlite:///{(Path(__file__).resolve().parent.parent / 'kochi.db')}"
DATABASE_URL = os.getenv("DATABASE_URL", _DEFAULT_DB)

# SQLite + FastAPI's threadpool need check_same_thread off; Postgres ignores it.
_connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=_connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db() -> None:
    """Create tables if they don't exist. (Migrations come later, with Alembic, at M2.)"""
    Base.metadata.create_all(engine)
