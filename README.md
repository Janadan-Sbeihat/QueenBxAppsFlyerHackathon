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

Secrets (such as the OpenAI key) go in `.env`, which git ignores.
