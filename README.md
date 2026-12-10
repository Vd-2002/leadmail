# LeadMail

Upload Excel/CSV -> auto-detect emails -> web research per lead -> AI detects needs -> personalised email (subject, preview text, greeting, body, CTA, signature) -> send via each user's connected Gmail account (OAuth 2.0 + Gmail API).

## Run backend (Python 3.10+)

```bash
cd backend
python -m venv venv && source venv/bin/activate     # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                  # fill AI keys, DATABASE_URL, TOKEN_ENCRYPTION_KEY, Google OAuth vars
python migrate.py                                     # optional: migrations also run automatically at startup
uvicorn main:app --reload --port 8000
```

## Run frontend (Node 18+)

```bash
cd frontend
npm install
# For local development against port 8000, create frontend/.env.local with:
# BACKEND_URL=http://127.0.0.1:8000
npm run dev                                           # open http://localhost:3000
```

## Environment Variables (Backend / Render)

- `GEMINI_API_KEY` and/or `ANTHROPIC_API_KEY`: AI provider key for email generation.
- `DATABASE_URL`: PostgreSQL connection string (e.g. Neon, Supabase, or Render PostgreSQL).
- `TOKEN_ENCRYPTION_KEY`: Long random secret (>= 16 chars) used for AES-256-GCM encryption of stored Gmail refresh tokens and session signing.
- `GOOGLE_CLIENT_ID`: Google Cloud OAuth 2.0 Web Client ID.
- `GOOGLE_CLIENT_SECRET`: Google Cloud OAuth 2.0 Web Client Secret.
- `GOOGLE_REDIRECT_URI`: `https://leadmail-backend.onrender.com/api/auth/google/callback` (Connect Gmail OAuth callback; or `http://127.0.0.1:8000/api/auth/google/callback` locally).
- `GOOGLE_LOGIN_REDIRECT_URI`: Optional; defaults to `<base>/api/auth/google/login/callback` (e.g. `https://leadmail-backend.onrender.com/api/auth/google/login/callback`) for Continue with Google Sign-In.
- `FRONTEND_URL`: Deployed Vercel frontend URL (e.g. `https://your-app.vercel.app`) for OAuth redirects and CORS.

## Notes

- Email detection scans every cell, so any column layout works.
- Name/address/website columns are guessed from headers (`company`, `business`, `name`, `address`, `city`, `website`, ...).
- Each LeadMail user signs in to their own account and connects their own Gmail via Google OAuth (`gmail.send` scope). Refresh tokens are encrypted at rest in PostgreSQL using AES-256-GCM bound to the user ID.
- Review every draft before sending and follow anti-spam regulations.
