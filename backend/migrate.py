import sys
from pathlib import Path

from dotenv import load_dotenv

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

load_dotenv()

from db import init_db  # noqa: E402


if __name__ == "__main__":
    ok = init_db()
    if not ok:
        raise SystemExit("DATABASE_URL is not set. Skipping migrations.")
    print("Database migrations applied successfully.")
