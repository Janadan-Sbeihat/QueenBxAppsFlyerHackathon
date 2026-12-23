# QueenBxAppsFlyerHackathon

**Cyber Escape** is a child-focused online safety game. The frontend introduces Safi, collects a nickname, and lets the player progress through Missions 1, 2, 3, 4, and 5. Mission 4 is a Social Hub chat with live Safi hints. Mission 5 is a phishing-awareness simulation and never collects card data.

## Project layout

- `frontend/`: React and Vite app.
- `backend/`: FastAPI API and Supabase client.
- `backend/supabase/schema.sql`: base schema for a new project.
- `backend/supabase/migrations/`: additive schema updates.

## Supabase setup

1. Create a Supabase project.
2. In its SQL Editor, run `backend/supabase/schema.sql` for a new database.
3. Run every SQL file in `backend/supabase/migrations/` in filename order: `0002_sessions_and_server_scoring.sql`, `0003_scoring_leaderboard_idempotency.sql`, `0004_mission4_sessions.sql`, `0005_mission4_scoring.sql`, `0007_classrooms.sql`, then `0008_rate_limits.sql`. On a database that already has the original schema, run the migrations only. Do not re-run `0003_scoring_leaderboard_idempotency.sql` on a database that already applied it; that file truncates player data. `0006_mission4_score_backfill.sql` is a proposed data repair for completed Mission 4 rows saved with score 0; do not run it without review.
4. Copy `.env.example` to the repository root as `.env`, then set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` from the project settings. The secret key is server-only and must never be placed in frontend code.

The API stores only nickname, mission stage choices, completion, attempts, scores, Mission 4 chat round state, and a hash of each random session token. It does not store passwords, card details, or Mission 4 chat drafts.

Safi's spoken hints use `OPENAI_API_KEY` in the repo-root `.env`. `OPENAI_MODEL` defaults to `gpt-4o-mini`, and `SAFI_HINT_TIMEOUT_SECONDS` defaults to `8`. With no key, or if the provider is slow, Safi shows a short availability message and the browser still blocks a clearly risky reply.

## Run locally on Windows

In a terminal at the repository root, install backend dependencies once:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

Start the backend in one terminal from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Start the frontend in another terminal from `frontend/`:

```powershell
npm.cmd install
npm.cmd run dev
```

Vite serves the app at `http://localhost:5173/` and proxies `/api` to FastAPI. The backend readiness check is `GET http://127.0.0.1:8000/api/health`; API docs are at `http://127.0.0.1:8000/docs`. Production serves the same `/api` routes from the Vercel project. Keep `SUPABASE_SECRET_KEY` and `OPENAI_API_KEY` on the backend only.

Without a working backend, the frontend still runs with browser-local progress. In that offline mode, progress is not server-verified.

## API

### Create an anonymous player session

`POST /api/players`

```json
{"nickname":"Luna"}
```

Returns `201` with the player, one-time bearer token, and current score summary:

```json
{
  "id": 12,
  "nickname": "Luna",
  "created_at": "2026-12-22T08:00:00Z",
  "session_token": "<opaque-random-token>",
  "completed_mission_ids": [],
  "mission_scores": {},
  "total_score": 0
}
```

The frontend stores the token in browser storage and sends it as `Authorization: Bearer <token>`. The database stores only its SHA-256 hash.

### Read progress

`GET /api/players/{player_id}/progress` requires the bearer token for that player. Example response:

```json
{
  "completed_mission_ids": [1, 2, 3],
  "mission_scores": {"1": 85, "2": 270, "3": 0},
  "total_score": 355
}
```

### Submit a mission stage

`POST /api/players/{player_id}/missions/{mission_id}/attempts` requires the bearer token. The server validates the stage answers, counts attempts, calculates scores, and decides whether the mission is complete. The client cannot submit a score or a `correct` claim.

```json
{"stage":"identity","answers":["name","school","address","routine","photo"]}
```

Response example:

```json
{
  "correct": true,
  "attempts": 2,
  "mission_completed": true,
  "stage_score": 85,
  "mission_score": 85,
  "total_score": 85,
  "completed_mission_ids": [1],
  "mission_scores": {"1": 85}
}
```

Supported stages are Mission 1 `identity`; Mission 2 `detective`, `build`, and `secure`; Mission 3 `inspect` and `decision`; Mission 5 `decision`. Mission 5 stores only the choice (`stop_report` or `share_personal_info`); it never receives simulated form contents. Mission 5 also requires Mission 4 to be complete.

### Play Mission 4

These routes require the same bearer token:

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/players/{id}/missions/4/session` | Starts or resumes the Social Hub chat |
| `POST` | `/api/players/{id}/missions/4/hints` | Asks Safi to judge an allowlisted summary |
| `POST` | `/api/players/{id}/missions/4/rounds/{round_id}/resolve` | Saves a safe reply for that round |

Mission 4 hint requests carry a session id, round id, fictional context id, and an allowlisted summary such as `REFUSAL` or `TOPIC_[PHONE]`. Resolve requests carry a session id and `safe_reply`. Neither includes the player's draft. Completing both rounds records Mission 4 and awards 200 points once. Hints, unfinished rounds, and duplicate completion requests do not add points.

### Ask Safi in Missions 1, 2, 3, and 5

`POST /api/players/{id}/safi/hints` requires the bearer token. It accepts a mission id, challenge id, event id, and, for the password builder only, allowlisted game signals. The server looks up the fictional scenario from those IDs. The request does not include drafts, passwords, or card details, and it does not change scores or unlocks.

### Chat with Safi

`POST /api/players/{id}/safi/chat` requires the bearer token. It's a free-text chat in the child's language (Hebrew or English).

```json
{"message": "What is phishing?", "mission_id": 3, "history": [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "Hi! How can I help?"}]}
```

```json
{"available": true, "reply": "Phishing is when someone tries to trick you...", "notice": null, "sent_to_ai": true}
```

Each message passes these checks (`backend/app/pii.py`, `backend/app/safi_chat.py`):

1. **Certain personal details are blocked before OpenAI**, using regex: email, Israeli phone numbers (local and +972), Israeli ID (with check digit), card numbers (Luhn), and explicitly shared passwords ("my password is…", "הסיסמה שלי היא…"). Safi answers with a fixed warning, `notice` is `personal_info` and `sent_to_ai` is `false`.
2. **Words that look like passwords** (8+ characters with 2+ digits or a symbol) are replaced with `[POSSIBLE_PASSWORD]`, and Safi reminds the child not to share passwords (`notice: password_hidden`). Mission 2's example passwords are allowed.
3. **OpenAI Moderation** checks the message. Self-harm sends the child to a trusted adult (`notice: trusted_adult`); other flags get a fixed reply (`notice: unsafe`).
4. **The reply is checked too**, with moderation and the same personal-detail rules, before the child sees it.

Only the last 6 history turns are sent, and they're rechecked on the server. Messages are never stored or logged. `SAFI_CHAT_TIMEOUT_SECONDS` (default `10`) sets the OpenAI timeout. The chat has its own rate limit, separate from hints.

### Status and errors

- `GET /api/health`: checks configuration and Supabase connectivity.
- `401`: missing or invalid bearer token.
- `403`: Mission 4 was opened before Mission 3 is complete.
- `404`: unknown player or unavailable mission.
- `409`: a previous mission or stage is incomplete.
- `422`: invalid nickname, stage, answer shape, or Mission 4 event fields.
- `429`: too many requests, with a `Retry-After` header. Player creation is limited per IP and overall. Safi hints (both endpoints share one budget, since both call OpenAI) are limited per player, per IP and overall. Limits live in `backend/app/rate_limit.py` and are counted in Supabase (`0008_rate_limits.sql`). If that migration hasn't run, the API logs a warning and skips the limits.
- `502`: Supabase request failed.
- `503`: Supabase environment is not configured.

The older `POST /api/players/{id}/missions/{mission_id}` boolean endpoint returns `410 Gone`; it cannot be used to claim completion.

## Tests and build

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

From `frontend/`:

```powershell
npm.cmd run build
npm test
node --test src/socialHubRules.test.mjs src/safi/coachEvent.test.mjs tests/missionRules.test.js
```

Backend tests use a fake Supabase client and do not need project credentials. Real database connectivity requires the Supabase environment variables and migrations above.
