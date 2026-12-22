from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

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
