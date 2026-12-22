import logging
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Path, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError

from .mission4_logic import public_session
from .models import (
    MISSION_COUNT,
    HintEvent,
    HintResponse,
    MissionAttempt,
    MissionResult,
    Player,
    PlayerCreate,
    Progress,
    ResolveRound,
    SocialSession,
)
from .repository import get_repository
from .safi_hints import generate_hint

app = FastAPI(title="Cyber Escape API")
logger = logging.getLogger("cyber_escape.mission4")

MissionId = Annotated[int, Path(ge=1, le=MISSION_COUNT)]
Repo = Annotated[object, Depends(get_repository)]


@app.exception_handler(APIError)
def supabase_error(_request: Request, error: APIError):
    # Surface database errors (e.g. missing grants) instead of a bare 500.
    return JSONResponse(status_code=502, content={"detail": f"Database error {error.code}: {error.message}"})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    # Mission 4 bodies stay structured. Do not echo a rejected payload.
    if "/missions/4" in request.url.path:
        return JSONResponse(status_code=422, content={"detail": "Mission 4 only accepts structured event fields."})
    return await request_validation_exception_handler(request, error)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/players", status_code=201, response_model=Player)
def create_player(data: PlayerCreate, repo: Repo):
    nickname = data.nickname.strip()
    if not nickname:
        raise HTTPException(status_code=422, detail="Nickname is required")
    return repo.create_player(nickname)


@app.get("/api/players/{player_id}", response_model=Player)
def read_player(player_id: int, repo: Repo):
    return repo.get_player(player_id)


@app.get("/api/players/{player_id}/progress", response_model=Progress)
def read_progress(player_id: int, repo: Repo):
    return Progress(completed_mission_ids=repo.get_progress(player_id))


@app.post("/api/players/{player_id}/missions/{mission_id}", response_model=MissionResult)
def record_attempt(player_id: int, mission_id: MissionId, attempt: MissionAttempt, repo: Repo):
    return repo.record_attempt(player_id, mission_id, attempt.correct)


@app.post("/api/players/{player_id}/missions/4/session", response_model=SocialSession)
def start_social_hub(player_id: int, repo: Repo):
    return public_session(repo.start_session(player_id))


@app.post("/api/players/{player_id}/missions/4/hints", response_model=HintResponse)
def social_hub_hint(player_id: int, event: HintEvent, repo: Repo):
    repo.assert_hint(player_id, event.session_id, event.round_id)
    hint = generate_hint(event.round_id, event.context_id, event.summary)
    logger.info("mission4 hint available=%s result=%s", hint["available"], hint["result"])
    return hint


@app.post("/api/players/{player_id}/missions/4/rounds/{round_id}/resolve", response_model=SocialSession)
def resolve_social_round(
    player_id: int,
    round_id: Literal["phone", "school"],
    body: ResolveRound,
    repo: Repo,
):
    return public_session(repo.resolve_round(player_id, body.session_id, round_id))
