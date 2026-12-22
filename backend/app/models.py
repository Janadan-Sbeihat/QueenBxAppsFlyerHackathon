from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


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


class SocialSession(BaseModel):
    session_id: int
    mission_id: int = 4
    round_id: Literal["phone", "school", "done"]
    phone_resolved: bool
    school_resolved: bool
    completed: bool


_SUMMARY_TOKEN = (
    r"(?:AGREE|DECLINE|GREETING|INTENT_TO_SHARE|NEGATION|OFFER|REFUSAL|SAFE_CHAT|"
    r"TOPIC_\[PHONE\]|TOPIC_\[PLACE\]|TOPIC_\[SCHOOL\]|UNCLEAR)"
)


class HintEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: int = Field(ge=1)
    round_id: Literal["phone", "school"]
    context_id: Literal["riley_asked_phone", "riley_asked_school"]
    summary: str = Field(min_length=1, max_length=180, pattern=rf"^{_SUMMARY_TOKEN}(?: {_SUMMARY_TOKEN})*$")

    @model_validator(mode="after")
    def context_matches_round(self):
        expected = {"phone": "riley_asked_phone", "school": "riley_asked_school"}[self.round_id]
        parts = self.summary.split(" ")
        if self.context_id != expected or len(parts) != len(set(parts)):
            raise ValueError("Mission 4 hint context does not match the round.")
        return self


class HintResponse(BaseModel):
    available: bool
    result: Literal["safe", "risky", "uncertain"] | None = None
    caption: str = ""
    suggested_reply: str = ""
    message: str = ""


class ResolveRound(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: int = Field(ge=1)
    outcome: Literal["safe_reply"]
