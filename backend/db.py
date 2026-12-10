import os
from contextlib import contextmanager
from pathlib import Path

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def get_database_url() -> str:
    url = (os.getenv("DATABASE_URL") or "").strip()
    if not url:
        raise HTTPException(
            503,
            "Database is not configured. Set DATABASE_URL to a PostgreSQL connection string.",
        )
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if not url.startswith("postgresql://"):
        raise HTTPException(
            503,
            "Invalid DATABASE_URL. A PostgreSQL connection string is required.",
        )
    return url


@contextmanager
def get_conn():
    url = get_database_url()
    try:
        conn = psycopg.connect(url, row_factory=dict_row, connect_timeout=10)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, f"Database connection failed: {exc}") from exc
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    url = (os.getenv("DATABASE_URL") or "").strip()
    if not url:
        return False
    sql_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    if not sql_files:
        return True
    with get_conn() as conn:
        with conn.cursor() as cur:
            for path in sql_files:
                cur.execute(path.read_text(encoding="utf-8"))
    return True
