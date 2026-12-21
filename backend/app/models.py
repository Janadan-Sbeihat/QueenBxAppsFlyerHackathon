from datetime import datetime

from pydantic import BaseModel, Field

MISSION_COUNT = 5


class Player(BaseModel):
    id: int
    nickname: str
    created_at: datetime


class MissionResult(BaseModel):
    id: int
    player_id: int
    mission_id: int
    completed: bool
    attempts: int
    completed_at: datetime | None


class PlayerCreate(BaseModel):
    nickname: str = Field(min_length=1, max_length=20)


class MissionAttempt(BaseModel):
    correct: bool


class Progress(BaseModel):
    completed_mission_ids: list[int]
