from dotenv import load_dotenv

load_dotenv()

from db import init_db  # noqa: E402


if __name__ == "__main__":
    ok = init_db()
    if not ok:
        raise SystemExit("DATABASE_URL is not set. Skipping migrations.")
    print("Database migrations applied successfully.")
