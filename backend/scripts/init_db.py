"""Initialize the MailCompass MySQL database schema from backend/db/schema.sql."""

import os
import sys
from pathlib import Path
from dotenv import load_dotenv
import pymysql


def main() -> int:
    backend_dir = Path(__file__).resolve().parent.parent
    load_dotenv(backend_dir / ".env")

    host = os.getenv("MYSQL_HOST", "").strip()
    port = int(os.getenv("MYSQL_PORT", "3306") or 3306)
    user = os.getenv("MYSQL_USER", "").strip()
    password = os.getenv("MYSQL_PASSWORD", "")
    database = os.getenv("MYSQL_DATABASE", "").strip()

    if not all([host, user, database]):
        print("ERROR: MYSQL_HOST, MYSQL_USER, and MYSQL_DATABASE must be set in backend/.env")
        return 1

    schema_path = backend_dir / "db" / "schema.sql"
    sql_text = schema_path.read_text(encoding="utf-8")

    # Strip comments and split statements cleanly
    statements = []
    current = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        current.append(line)
        if stripped.endswith(";"):
            stmt = "\n".join(current).strip().rstrip(";")
            if stmt:
                statements.append(stmt)
            current = []

    print(f"Connecting to MySQL at {host}:{port} (database={database}, user={user})...")

    # Try creating DB if user has privileges; ignore if pre-provisioned by shared host
    try:
        conn_root = pymysql.connect(
            host=host,
            port=port,
            user=user,
            password=password,
            connect_timeout=15,
            autocommit=True,
        )
        with conn_root.cursor() as cur:
            cur.execute(
                f"CREATE DATABASE IF NOT EXISTS `{database}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        conn_root.close()
        print(f"Database `{database}` ensured.")
    except Exception as exc:
        print(f"Note: Skipping CREATE DATABASE ({exc}); connecting directly to `{database}`.")

    try:
        conn = pymysql.connect(
            host=host,
            port=port,
            user=user,
            password=password,
            database=database,
            connect_timeout=15,
            autocommit=True,
            charset="utf8mb4",
        )
    except Exception as exc:
        print(f"ERROR: Could not connect to MySQL `{database}` on {host}:{port}: {exc}")
        print("If using shared hosting (e.g. ByetHost), ensure remote MySQL access is enabled or run schema.sql in phpMyAdmin.")
        return 1

    try:
        with conn.cursor() as cur:
            for stmt in statements:
                upper = stmt.lstrip().upper()
                if upper.startswith("CREATE DATABASE") or upper.startswith("USE "):
                    continue
                cur.execute(stmt)
        print("All MailCompass tables created/verified successfully:")
        with conn.cursor() as cur:
            cur.execute("SHOW TABLES")
            for row in cur.fetchall():
                print(f"  - {row[0]}")
    finally:
        conn.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
