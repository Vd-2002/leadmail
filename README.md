# LeadMail

Upload Excel/CSV -> auto-detect emails -> web research per lead -> AI detects needs -> personalised email (subject, preview text, greeting, body, CTA, signature).

## Run backend (Python 3.10+)
cd backend
python -m venv venv && source venv/bin/activate     # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                  # fill GEMINI_API_KEY or ANTHROPIC_API_KEY
uvicorn main:app --reload --port 8000

## Run frontend (Node 18+)
cd frontend
npm install
npm run dev                                           # open http://localhost:3000

## Notes
- Email detection scans every cell, so any column layout works.
- Name/address columns are guessed from headers (company, business, name, address, city...).
- Gmail sending needs 2-step verification + an App Password; ~500 emails/day limit.
- Review every draft before sending. Respect anti-spam laws (include an opt-out line if emailing at scale).
# leadmail
# leadmail
# leadmail
# leadmail
# leadmail
# leadmail
