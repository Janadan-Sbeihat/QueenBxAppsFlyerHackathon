import hashlib
import logging
import secrets
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Query
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError
from supabase import Client

from .db import DatabaseNotConfigured, get_supabase
from .evaluation import InvalidAttempt, evaluate_attempt
from .models import (
    MISSION_COUNT,
    PLAYABLE_MISSION_IDS,
    MissionAttempt,
    MissionAttemptResult,
    LeaderboardEntry,
    Player,
    PlayerCreate,
    PlayerSession,
    Progress,
)

logger = logging.getLogger(__name__)
app = FastAPI(title="Cyber Escape API", version="2.0.0")
MissionId = Annotated[int, Path(ge=1, le=MISSION_COUNT)]


def database() -> Client:
    try:
        return get_supabase()
    except DatabaseNotConfigured as error:
        raise HTTPException(status_code=503, detail="Database is not configured") from error


@app.exception_handler(APIError)
def supabase_error(_request, error: APIError):
    logger.exception("Supabase request failed: %s", error)
    return JSONResponse(status_code=502, content={"detail": "Database request failed"})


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


@app.get("/api/health")
def health(client: Client = Depends(database)):
    client.table("players").select("id").limit(1).execute()
    return {"status": "ok", "database": "connected"}


@app.post("/api/players", status_code=201, response_model=PlayerSession)
def create_player(data: PlayerCreate, client: Client = Depends(database)):
    rows = client.table("players").insert({"nickname": data.nickname}).execute().data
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
    required_missions = {2: {1}, 3: {1, 2}, 5: {1, 2, 3}}.get(mission_id, set())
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
