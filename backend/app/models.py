import re
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


MISSION_COUNT = 5
PLAYABLE_MISSION_IDS = {1, 2, 3, 5}


class Player(BaseModel):
    id: int
    nickname: str
    created_at: datetime


class TeacherSignup(BaseModel):
    email: str = Field(min_length=3, max_length=120, strict=True)
    display_name: str = Field(min_length=1, max_length=40, strict=True)
    password: str = Field(min_length=8, max_length=72, strict=True)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Enter a valid email address")
        return value

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Display name is required")
        return value


class TeacherLogin(BaseModel):
    email: str = Field(min_length=3, max_length=120, strict=True)
    password: str = Field(min_length=1, max_length=72, strict=True)


class ClassCreate(BaseModel):
    title: str = Field(min_length=1, max_length=60, strict=True)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Class title is required")
        return value


class ClassJoin(BaseModel):
    class_code: str = Field(min_length=1, max_length=32, strict=True)
    nickname: str = Field(min_length=1, max_length=20, strict=True)
    join_request_id: UUID
    player_id: int | None = Field(default=None, ge=1)

    @field_validator("nickname")
    @classmethod
    def strip_join_nickname(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Nickname is required")
        return value


class HintRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mission_id: int = Field(ge=1, le=5)
    request_id: UUID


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
    result: Literal["safe", "risky", "uncertain", "coach"] | None = None
    caption: str = ""
    suggested_reply: str = ""
    message: str = ""


_COACH_SIGNAL = (
    r"(?:EMPTY|LENGTH_SHORT|LENGTH_OK|REPEATED|UNIQUE|PERSONAL|NO_PERSONAL|"
    r"COMMON|UNCOMMON|VARIED|NOT_VARIED)"
)


class CoachEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mission_id: Literal[1, 2, 3, 5]
    challenge_id: str = Field(min_length=1, max_length=32, strict=True)
    event_id: str = Field(min_length=1, max_length=32, strict=True)
    signals: list[str] = Field(default_factory=list, max_length=12)

    @field_validator("signals")
    @classmethod
    def allowlisted_signals(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("Coach signals must be unique.")
        for signal in value:
            if not isinstance(signal, str) or not re.fullmatch(_COACH_SIGNAL, signal):
                raise ValueError("Coach signals must be allowlisted.")
        return value

    @model_validator(mode="after")
    def known_scenario(self):
        from .safi_scenarios import scenario_for, signals_are_safe

        if scenario_for(self.mission_id, self.challenge_id, self.event_id) is None:
            raise ValueError("Safi only accepts a known mission, challenge, and event.")
        if not signals_are_safe(self.mission_id, self.challenge_id, self.signals):
            raise ValueError("Safi only accepts allowlisted signals for this challenge.")
        return self


class ResolveRound(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: int = Field(ge=1)
    outcome: Literal["safe_reply"]


class ChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=600, strict=True)


class SafiChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=200, strict=True)
    mission_id: int | None = Field(default=None, ge=1, le=MISSION_COUNT)
    challenge_id: str | None = Field(default=None, max_length=32)
    # Earlier turns of the conversation; only the last few are sent on.
    history: list[ChatTurn] = Field(default_factory=list, max_length=12)

    @field_validator("message")
    @classmethod
    def not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message is required")
        return value


class SafiChatResponse(BaseModel):
    available: bool
    reply: str
    # personal_info: blocked before OpenAI. password_hidden: a possible password was hidden.
    # unsafe: moderation stopped the message or reply. trusted_adult: the child may need help.
    notice: Literal["personal_info", "password_hidden", "unsafe", "trusted_adult"] | None = None
    sent_to_ai: bool
