import hashlib
import logging
import secrets
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Query, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from supabase import Client

from .classroom_routes import register_classroom_routes
from .db import DatabaseNotConfigured, get_database, load_env
from .evaluation import InvalidAttempt, evaluate_attempt
from .mission4_logic import public_session
from .models import (
    MISSION_COUNT,
    PLAYABLE_MISSION_IDS,
    CoachEvent,
    HintEvent,
    HintResponse,
    MissionAttempt,
    MissionAttemptResult,
    LeaderboardEntry,
    Player,
    PlayerCreate,
    PlayerSession,
    Progress,
    ResolveRound,
    SafiChatRequest,
    SafiChatResponse,
    SocialSession,
)
from . import rate_limit
from .repository import get_repository as load_repository
from .safi_chat import chat_reply
from .safi_hints import generate_coach, generate_hint

logger = logging.getLogger(__name__)
mission4_logger = logging.getLogger("cyber_escape.mission4")
load_env()
app = FastAPI(title="Cyber Escape API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://cyber-escape-2026.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
MissionId = Annotated[int, Path(ge=1, le=MISSION_COUNT)]


def database() -> Client:
    try:
        return get_database()
    except DatabaseNotConfigured as error:
        raise HTTPException(status_code=503, detail="Database is not configured") from error


def get_repository(client: Client = Depends(database)):
    return load_repository(client)


Repo = Annotated[object, Depends(get_repository)]


@app.exception_handler(APIError)
def supabase_error(_request, error: APIError):
    logger.exception("Supabase request failed: %s", error)
    return JSONResponse(status_code=502, content={"detail": "Database request failed"})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    # Mission 4 bodies stay structured. Do not echo a rejected payload.
    if "/missions/4" in request.url.path:
        return JSONResponse(status_code=422, content={"detail": "Mission 4 only accepts structured event fields."})
    if request.url.path.endswith("/safi/hints"):
        return JSONResponse(status_code=422, content={"detail": "Safi only accepts a known mission, challenge, and event."})
    if request.url.path.endswith("/safi/chat"):
        # Don't echo the child's text back in error details.
        return JSONResponse(status_code=422, content={"detail": "Messages to Safi must be 1 to 200 characters."})
    return await request_validation_exception_handler(request, error)


def get_player(client: Client, player_id: int) -> dict:
    rows = client.table("players").select("*").eq("id", player_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="Player not found")
    return rows[0]


def authenticated_player(
    player_id: int,
    authorization: Annotated[str | None, Header()] = None,
    client: Client = Depends(database),
) -> dict:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 128:
        raise HTTPException(status_code=401, detail="A valid bearer session is required", headers={"WWW-Authenticate": "Bearer"})

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    sessions = (
        client.table("player_sessions")
        .select("player_id")
        .eq("token_hash", token_hash)
        .eq("player_id", player_id)
        .limit(1)
        .execute()
        .data
    )
    if not sessions:
        raise HTTPException(status_code=401, detail="Session is invalid or expired", headers={"WWW-Authenticate": "Bearer"})
    return get_player(client, player_id)


def limit_player_creation(request: Request, client: Client = Depends(database)) -> None:
    rate_limit.enforce(client, request, "players", rate_limit.PLAYER_CREATION, rate_limit.PLAYER_CREATION_MESSAGE)


def limit_safi_hints(
    request: Request,
    player: dict = Depends(authenticated_player),
    client: Client = Depends(database),
) -> None:
    # Runs after authentication, so forged requests can't use up a real player's hints.
    # Both hint endpoints share one budget because both call OpenAI.
    rate_limit.enforce(client, request, "safi", rate_limit.SAFI_HINTS, rate_limit.SAFI_HINTS_MESSAGE, player["id"])


def limit_safi_chat(
    request: Request,
    player: dict = Depends(authenticated_player),
    client: Client = Depends(database),
) -> None:
    rate_limit.enforce(client, request, "chat", rate_limit.SAFI_CHAT, rate_limit.SAFI_CHAT_MESSAGE, player["id"])


@app.get("/api/health")
def health(client: Client = Depends(database)):
    client.table("players").select("id").limit(1).execute()
    return {"status": "ok", "database": "connected"}


@app.post(
    "/api/players",
    status_code=201,
    response_model=PlayerSession,
    dependencies=[Depends(limit_player_creation)],
)
def create_player(data: PlayerCreate, client: Client = Depends(database)):
    rows = client.table("players").insert({"nickname": data.nickname, "play_mode": "solo"}).execute().data
    if not rows:
        raise HTTPException(status_code=502, detail="Could not create player")
    player = rows[0]

    session_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(session_token.encode("utf-8")).hexdigest()
    client.table("player_sessions").insert({
        "player_id": player["id"],
        "token_hash": token_hash,
    }).execute()

    return {
        **player,
        "session_token": session_token,
        "completed_mission_ids": [],
        "mission_scores": {},
        "total_score": 0,
    }


@app.get("/api/players/{player_id}", response_model=Player)
def read_player(player: dict = Depends(authenticated_player)):
    return player


@app.get("/api/players/{player_id}/progress", response_model=Progress)
def read_progress(player: dict = Depends(authenticated_player), client: Client = Depends(database)):
    rows = (
        client.table("mission_results")
        .select("mission_id,score")
        .eq("player_id", player["id"])
        .eq("completed", True)
        .order("mission_id")
        .execute()
        .data
    )
    scores = {row["mission_id"]: row["score"] for row in rows}
    return {
        "completed_mission_ids": [row["mission_id"] for row in rows],
        "mission_scores": scores,
        "total_score": sum(scores.values()),
    }


@app.get("/api/leaderboard", response_model=list[LeaderboardEntry])
def read_leaderboard(
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    client: Client = Depends(database),
):
    rows = client.rpc("get_player_leaderboard", {"p_limit": limit}).execute().data
    if not isinstance(rows, list):
        raise HTTPException(status_code=502, detail="Invalid leaderboard response")
    return rows


def require_previous_progress(client: Client, player_id: int, mission_id: int, stage: str) -> None:
    rows = (
        client.table("mission_results")
        .select("mission_id")
        .eq("player_id", player_id)
        .eq("completed", True)
        .execute()
        .data
    )
    completed = {row["mission_id"] for row in rows}
    required_missions = {2: {1}, 3: {1, 2}, 5: {1, 2, 3, 4}}.get(mission_id, set())
    if not required_missions.issubset(completed):
        raise HTTPException(status_code=409, detail="Complete the previous mission first")

    required_stage = {
        (2, "build"): "detective",
        (2, "secure"): "build",
        (3, "decision"): "inspect",
    }.get((mission_id, stage))
    if required_stage:
        previous = (
            client.table("mission_stage_results")
            .select("completed")
            .eq("player_id", player_id)
            .eq("mission_id", mission_id)
            .eq("stage_key", required_stage)
            .limit(1)
            .execute()
            .data
        )
        if not previous or not previous[0]["completed"]:
            raise HTTPException(status_code=409, detail="Complete the previous mission stage first")


@app.post(
    "/api/players/{player_id}/missions/{mission_id}/attempts",
    response_model=MissionAttemptResult,
)
def submit_mission_attempt(
    attempt: MissionAttempt,
    mission_id: MissionId,
    player: dict = Depends(authenticated_player),
    client: Client = Depends(database),
):
    if mission_id not in PLAYABLE_MISSION_IDS:
        raise HTTPException(status_code=404, detail="Mission is not available")
    try:
        correct = evaluate_attempt(mission_id, attempt.stage, attempt.answers)
    except InvalidAttempt as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    require_previous_progress(client, player["id"], mission_id, attempt.stage)
    result = client.rpc(
        "record_mission_stage_attempt_v2",
        {
            "p_player_id": player["id"],
            "p_mission_id": mission_id,
            "p_stage_key": attempt.stage,
            "p_correct": correct,
            "p_request_id": str(attempt.request_id),
        },
    ).execute().data
    if not isinstance(result, dict):
        raise HTTPException(status_code=502, detail="Invalid database response")
    return result


@app.post("/api/players/{player_id}/missions/{mission_id}", status_code=410)
def legacy_mission_attempt():
    raise HTTPException(status_code=410, detail="Use the answer-validated attempts endpoint")


@app.post("/api/players/{player_id}/missions/4/session", response_model=SocialSession)
def start_social_hub(repo: Repo, player: dict = Depends(authenticated_player)):
    return public_session(repo.start_session(player["id"]))


@app.post(
    "/api/players/{player_id}/missions/4/hints",
    response_model=HintResponse,
    dependencies=[Depends(limit_safi_hints)],
)
def social_hub_hint(event: HintEvent, repo: Repo, player: dict = Depends(authenticated_player)):
    repo.assert_hint(player["id"], event.session_id, event.round_id)
    hint = generate_hint(event.round_id, event.context_id, event.summary)
    mission4_logger.info("mission4 hint available=%s result=%s", hint["available"], hint["result"])
    return hint


@app.post(
    "/api/players/{player_id}/safi/hints",
    response_model=HintResponse,
    dependencies=[Depends(limit_safi_hints)],
)
def safi_coach_hint(event: CoachEvent, player: dict = Depends(authenticated_player)):
    hint = generate_coach(event.mission_id, event.challenge_id, event.event_id, event.signals)
    mission4_logger.info(
        "safi coach mission=%s challenge=%s event=%s available=%s",
        event.mission_id,
        event.challenge_id,
        event.event_id,
        hint["available"],
    )
    return hint


@app.post(
    "/api/players/{player_id}/safi/chat",
    response_model=SafiChatResponse,
    dependencies=[Depends(limit_safi_chat)],
)
def safi_chat(body: SafiChatRequest, player: dict = Depends(authenticated_player)):
    """Free-text chat with Safi. Personal details are caught before OpenAI; nothing is stored."""
    history = [turn.model_dump() for turn in body.history]
    return chat_reply(body.message, history, body.mission_id, body.challenge_id)


@app.post("/api/players/{player_id}/missions/4/rounds/{round_id}/resolve", response_model=SocialSession)
def resolve_social_round(
    round_id: Literal["phone", "school"],
    body: ResolveRound,
    repo: Repo,
    player: dict = Depends(authenticated_player),
):
    return public_session(repo.resolve_round(player["id"], body.session_id, round_id))


register_classroom_routes(app, database, authenticated_player)
