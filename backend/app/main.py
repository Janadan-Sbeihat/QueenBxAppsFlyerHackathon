from typing import Annotated

from fastapi import FastAPI, HTTPException, Path, Request
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError

from .db import supabase
from .models import MISSION_COUNT, MissionAttempt, MissionResult, Player, PlayerCreate, Progress

app = FastAPI(title="Cyber Escape API")


@app.exception_handler(APIError)
def supabase_error(_request: Request, error: APIError):
    # Surface database errors (e.g. missing grants) instead of a bare 500.
    return JSONResponse(status_code=502, content={"detail": f"Database error {error.code}: {error.message}"})

MissionId = Annotated[int, Path(ge=1, le=MISSION_COUNT)]


def get_player(player_id: int) -> dict:
    rows = supabase.table("players").select("*").eq("id", player_id).limit(1).execute().data
    if not rows:
        raise HTTPException(status_code=404, detail="Player not found")
    return rows[0]


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/players", status_code=201, response_model=Player)
def create_player(data: PlayerCreate):
    nickname = data.nickname.strip()
    if not nickname:
        raise HTTPException(status_code=422, detail="Nickname is required")

    return supabase.table("players").insert({"nickname": nickname}).execute().data[0]


@app.get("/api/players/{player_id}", response_model=Player)
def read_player(player_id: int):
    return get_player(player_id)


@app.get("/api/players/{player_id}/progress", response_model=Progress)
def read_progress(player_id: int):
    get_player(player_id)
    rows = (
        supabase.table("mission_results")
        .select("mission_id")
        .eq("player_id", player_id)
        .eq("completed", True)
        .order("mission_id")
        .execute()
        .data
    )
    return Progress(completed_mission_ids=[row["mission_id"] for row in rows])


@app.post("/api/players/{player_id}/missions/{mission_id}", response_model=MissionResult)
def record_attempt(player_id: int, mission_id: MissionId, attempt: MissionAttempt):
    get_player(player_id)
    # One atomic upsert in Postgres (see backend/supabase/schema.sql).
    result = supabase.rpc(
        "record_mission_attempt",
        {"p_player_id": player_id, "p_mission_id": mission_id, "p_correct": attempt.correct},
    ).execute().data
    return result[0] if isinstance(result, list) else result
