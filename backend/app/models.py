from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


MISSION_COUNT = 5
PLAYABLE_MISSION_IDS = {1, 2, 3, 5}


class Player(BaseModel):
    id: int
    nickname: str
    created_at: datetime


class PlayerCreate(BaseModel):
    nickname: str = Field(min_length=1, max_length=20, strict=True)

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Nickname is required")
        return value


class PlayerSession(Player):
    session_token: str
    completed_mission_ids: list[int]
    mission_scores: dict[int, int]
    total_score: int


class Progress(BaseModel):
    completed_mission_ids: list[int]
    mission_scores: dict[int, int]
    total_score: int


class MissionAttempt(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: str = Field(min_length=1, max_length=32, strict=True)
    request_id: UUID
    answers: Any

    @field_validator("answers")
    @classmethod
    def bound_answers(cls, value: Any) -> Any:
        if isinstance(value, str):
            valid = len(value) <= 80
        elif isinstance(value, list):
            valid = len(value) <= 80 and all(isinstance(item, str) and len(item) <= 80 for item in value)
        elif isinstance(value, dict):
            valid = len(value) <= 20 and all(
                isinstance(key, str)
                and len(key) <= 80
                and (
                    isinstance(item, str) and len(item) <= 80
                    or isinstance(item, list)
                    and len(item) <= 80
                    and all(isinstance(child, str) and len(child) <= 80 for child in item)
                )
                for key, item in value.items()
            )
        else:
            valid = False
        if not valid:
            raise ValueError("Answer payload is too large or has an unsupported shape")
        return value


class MissionAttemptResult(BaseModel):
    correct: bool
    attempts: int
    mission_completed: bool
    stage_score: int
    mission_score: int
    total_score: int
    completed_mission_ids: list[int]
    mission_scores: dict[int, int]


class LeaderboardEntry(BaseModel):
    rank: int
    nickname: str
    total_score: int
    completed_mission_count: int
