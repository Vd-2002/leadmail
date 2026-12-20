# MailCompass

MailCompass helps teams import Excel/CSV company lists, research each company online, generate personalized outreach emails using AI, review/edit every draft, and send directly through each user's authorized Gmail account.

> **Data Retention Policy:** Imported company records and their generated email drafts are automatically deleted **24 hours after import** via a MySQL Scheduled Event (`mailcompass_cleanup_expired_companies`). User accounts, Google identity, and encrypted Gmail authorization are permanent until explicitly disconnected or deleted by the user.

---

## Architecture

- **Frontend / API Layer (`frontend/`):** Next.js 14 (App Router, JavaScript, Tailwind CSS)
  - Google OAuth 2.0 / OpenID Connect login (separate from Gmail send authorization)
  - Server-side sessions stored in MySQL (`sessions`) with `HttpOnly`, `SameSite=Lax` signed cookies
  - Persistent company import, editing, deletion, and 24-hour UTC expiration enforcement via MySQL (`companies`)
  - Gmail API sending with AES-256-GCM encrypted OAuth tokens (stored in `gmail_connections` with `user_sub` AAD)
  - Upstash Redis used for sending rate limits, daily quotas, deduplication, and unsubscribe suppression lists
- **AI Research & Generation Backend (`backend/`):** Python FastAPI service
  - Parses uploaded `.csv`, `.xlsx`, and `.xls` files (`/api/upload`)
  - Researches companies and generates personalized emails (`/api/generate`)
  - Preserved unchanged from the existing implementation
- **Database:** MySQL 8.0+ (FreeDB)

---

## Required Environment Variables

### Frontend (`frontend/.env.local` / Vercel Environment Variables)

```env
# Google OAuth 2.0 Web Client
GOOGLE_CLIENT_ID=
NEXT_PUBLIC_GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://YOUR-DOMAIN.com/api/auth/google/callback

# MySQL Database (FreeDB)
MYSQL_HOST=sql.freedb.tech
MYSQL_PORT=3306
MYSQL_DATABASE=your_database_name
MYSQL_USER=your_database_user
MYSQL_PASSWORD=your_database_password
# Optional: MYSQL_SSL=true (auto-enabled for remote hosts with rejectUnauthorized: false for FreeDB self-signed certs; set to false for local non-TLS MySQL or strict for full CA verification)

# Upstash Redis REST API (rate limits, deduplication, suppression list)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Security Secrets (generate strong random strings >= 32 chars)
TOKEN_ENCRYPTION_KEY=
SESSION_SECRET=

# App URLs
NEXT_PUBLIC_APP_URL=https://YOUR-DOMAIN.com
BACKEND_URL=https://your-python-backend-url
```

> **Note:** Never commit `.env` or `.env.local` files or hardcode credentials in source code.

### Backend (`backend/.env` / Render Environment Variables)

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
# Or ANTHROPIC_API_KEY= / ANTHROPIC_MODEL=
FRONTEND_URL=https://YOUR-DOMAIN.com
```

---

## Database Setup & Migrations

### Active Tables
| Table | Purpose |
| --- | --- |
| `users` | Permanent Google-authenticated accounts (keyed by verified OIDC `sub`) |
| `sessions` | Server-side authenticated sessions |
| `oauth_states` | Short-lived OAuth PKCE & CSRF state tokens |
| `gmail_connections` | AES-256-GCM encrypted Gmail API OAuth tokens (separate from login) |
| `user_profiles` | Sender profile & AI persona settings |
| `companies` | Temporary imported company records & generated drafts (24h UTC TTL) |

### Migration Files
- `backend/db/schema.sql` — Full current schema including the scheduled event
- `backend/db/migrations/001_mailcompass_companies_and_event.sql` — Non-destructive migration adding `companies` and the `mailcompass_cleanup_expired_companies` scheduled event
- `backend/db/migrations/rollback_001.sql` — Rollback script for migration 001
- `backend/db/migrations/002_cleanup_unused_tables_MANUAL_APPROVAL.sql` — Commented cleanup script for confirmed obsolete tables (`campaigns`, `rate_limits`, `send_dedupes`, `suppressions`, `unsubscribe_tokens`, `user_workspaces`). Take a backup before running manually.

---

## MySQL Scheduled Event (24-Hour Expiration)

MailCompass automatically deletes expired imported company records every **5 minutes** using UTC timestamps:

```sql
CREATE EVENT IF NOT EXISTS `mailcompass_cleanup_expired_companies`
  ON SCHEDULE EVERY 5 MINUTE
  STARTS UTC_TIMESTAMP()
  ON COMPLETION PRESERVE
  ENABLE
  DO
    DELETE FROM `companies` WHERE `expires_at` <= UTC_TIMESTAMP();
```

### Verification Queries

```sql
SHOW VARIABLES LIKE 'event_scheduler';
SHOW EVENTS;

SELECT EVENT_NAME, STATUS, EVENT_DEFINITION, INTERVAL_VALUE, INTERVAL_FIELD, LAST_EXECUTED
FROM information_schema.EVENTS
WHERE EVENT_SCHEMA = DATABASE()
  AND EVENT_NAME = 'mailcompass_cleanup_expired_companies';
```

In addition to the scheduled event, every company query in MailCompass strictly includes:

```sql
WHERE user_id = ? AND expires_at > UTC_TIMESTAMP()
```

so expired records are never visible or accessible even before the next 5-minute cleanup sweep runs.

### FreeDB Compatibility Notes
- FreeDB runs MySQL 8.0 with `caching_sha2_password` and requires TLS (with a self-signed certificate chain). `frontend/lib/db.js` automatically enables TLS for remote hosts.
- Verified on FreeDB: `event_scheduler` is `ON` and database users have `EVENT` privileges through `ALL PRIVILEGES ON <db>.*`.

---

## Manual Deletion

From the dashboard, users can:
- **Delete individual company** (confirmation dialog)
- **Delete selected companies** using checkboxes (confirmation dialog)
- **Clear All Data** button (confirmation dialog explaining all imported company data and generated emails will be permanently deleted)

All deletion endpoints derive `user_id` strictly from the authenticated server session. Clearing data never logs the user out or deletes their MailCompass account or Gmail authorization.

---

## Google Cloud Console Configuration

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Open your OAuth 2.0 Web Client ID.
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000` (local development)
   - `https://YOUR-DOMAIN.com` (production)
4. Under **Authorized redirect URIs**, add:
   - `http://localhost:3000/api/auth/google/callback` (local development)
   - `https://YOUR-DOMAIN.com/api/auth/google/callback` (production)
5. Ensure the **Gmail API** is enabled and the `https://www.googleapis.com/auth/gmail.send` scope is configured in the OAuth consent screen.
6. Update the app display name on the OAuth consent screen from **LeadMail** to **MailCompass** if desired.

---

## Local Development

### Backend (Python 3.10+)
```bash
cd backend
python -m venv venv
venv\Scripts\activate      # Windows (or source venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend (Node 18+)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Production Deployment

1. **Backend (Render):** Keep the existing FastAPI service deployed; set `FRONTEND_URL` to your production frontend origin.
2. **Frontend (Vercel):**
   - Set all required environment variables from `frontend/.env.local` in Vercel Project Settings.
   - Ensure `GOOGLE_REDIRECT_URI` and `NEXT_PUBLIC_APP_URL` match your exact production domain.
   - Ensure `TOKEN_ENCRYPTION_KEY` is preserved if you want existing encrypted Gmail tokens to stay decryptable.
3. **Database (FreeDB):**
   - Run `backend/db/migrations/001_mailcompass_companies_and_event.sql` (already applied on the configured FreeDB instance).
   - Periodically verify `event_scheduler = ON` and `mailcompass_cleanup_expired_companies` status is `ENABLED`.

---

## Troubleshooting

- **`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` from MySQL:** Ensure `MYSQL_SSL` is not set to `false` for FreeDB. Remote hosts default to TLS automatically.
- **Google re-login error after logout:** Clear browser cookies for the site and verify `GOOGLE_REDIRECT_URI` matches the exact URL in Google Cloud Console.
- **Gmail send fails with expired/revoked error:** You can still sign in to MailCompass normally; go to **Settings → Reconnect Gmail** to re-authorize sending without recreating your account.
- **Scheduled event not executing:** Check `SHOW VARIABLES LIKE 'event_scheduler';` and `SHOW EVENTS;`. If `event_scheduler` is `OFF`, contact your MySQL host to enable it.
