# QueenBxAppsFlyerHackathon

**Cyber Escape** is a game that teaches kids to stay safe online.

- `frontend/`: React + Vite
- `backend/`: FastAPI + Supabase (Python SDK), storing players and mission progress

## One-time Supabase setup

1. Create a project on supabase.com.
2. In the SQL Editor, run [backend/supabase/schema.sql](backend/supabase/schema.sql).
3. Add these to the repo-root `.env` (from Project Settings → API Keys):
   ```
   SUPABASE_URL=https://xxxxxxxx.supabase.co
   SUPABASE_SECRET_KEY=sb_secret_...
   ```
   The secret key bypasses RLS, so it stays on the server only and never goes into the frontend.

## Running locally

Run the backend and the frontend in two separate terminals.

**Backend** (Python 3.10+), first time only:
```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
```
Starting it:
```bash
cd backend
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
```
The API docs are at http://127.0.0.1:8000/docs

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```
The game runs at http://localhost:5173. Vite forwards requests for `/api` to the backend.
If the backend isn't running, the game still works and keeps progress in the browser only.

## API

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/players` | Creates a player (`{"nickname": "Luna"}`) |
| `GET` | `/api/players/{id}/progress` | Returns the completed missions |
| `POST` | `/api/players/{id}/missions/{mission_id}` | Records an attempt (`{"correct": true}`) |
| `POST` | `/api/players/{id}/missions/4/session` | Starts or resumes the Social Hub chat |
| `POST` | `/api/players/{id}/missions/4/hints` | Asks Safi to judge an allowlisted summary |
| `POST` | `/api/players/{id}/missions/4/rounds/{round_id}/resolve` | Saves a safe reply for that round |

Mission 4 hint requests carry a session id, round id, fictional context id, and an allowlisted summary such as `REFUSAL` or `TOPIC_[PHONE]`. Resolve requests carry a session id and `safe_reply`. Neither includes the player's draft.

If the database was created before Mission 4, run the `mission_sessions` section at the bottom of [backend/supabase/schema.sql](backend/supabase/schema.sql) again.

Safi's spoken hints use `OPENAI_API_KEY` in the repo-root `.env`. `OPENAI_MODEL` defaults to `gpt-4o-mini`, and `SAFI_HINT_TIMEOUT_SECONDS` defaults to `8`. With no key, or if the provider is slow, Safi shows a short availability message and the browser still blocks a clearly risky reply. `CYBER_ESCAPE_STORE=memory` runs the API without Supabase for a local check.

Secrets (such as the OpenAI key) go in `.env`, which git ignores.
