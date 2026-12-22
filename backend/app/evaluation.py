"""Server-side answer checks for the implemented Cyber Escape missions."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any


class InvalidAttempt(ValueError):
    """The stage or answer shape is not part of the published game."""


MISSION_STAGES = {
    1: {"identity"},
    2: {"detective", "build", "secure"},
    3: {"inspect", "decision"},
    5: {"decision"},
}

_IDENTITY_PRIVATE = {"name", "school", "address", "routine", "photo"}
_PASSWORD_CASES = {
    "alex123": "risky",
    "12345678": "weak",
    "password2026": "weak",
    "MyDog2020": "risky",
    "Blue!River#Moon47": "stronger",
    "Sun-Coffee-Planet-82": "stronger",
}
_PASSWORD_TILES = {"River", "Planet", "Tiger", "Purple", "Cloud", "Rocket", "47", "82", "!", "#"}
_PERSONAL_INFO = {"alex", "rivera", "birthday", "school", "max", "dog", "may14"}
_SAFE_ACCOUNT_ACTIONS = {"change", "two-factor", "sessions", "logout", "recovery"}
_MISSION3_CLUES = {"address", "signin"}

_COMMON_PASSWORD = re.compile(r"(?:password|qwerty|letmein|welcome|admin|abc123|0123|1234|123456|1111|0000)", re.I)
_SEQUENCE = re.compile(r"(?:0123|1234|2345|3456|4567|5678|6789|7890|9876|8765)")
_REPEATED_CHARS = re.compile(r"(.)\1{2,}", re.I)


def _string_list(value: Any, *, field: str, maximum: int = 80) -> list[str]:
    if not isinstance(value, list) or len(value) > maximum or any(not isinstance(item, str) for item in value):
        raise InvalidAttempt(f"{field} must be a list of strings")
    if any(len(item) > 80 for item in value):
        raise InvalidAttempt(f"{field} contains an oversized value")
    return value


def _password_is_secure(parts: Sequence[str]) -> bool:
    value = "".join(parts)
    lower = value.lower()
    words = [part for part in parts if re.search(r"[a-z]", part, re.I)]
    distinct_words = {word.lower() for word in words}
    classes = {
        "word" if re.search(r"[a-z]", part, re.I) else "number" if re.search(r"\d", part) else "symbol"
        for part in parts
    }
    repeated_words = len(distinct_words) != len(words)
    repeated_tiles = len({part.lower() for part in parts}) != len(parts)
    repeated = repeated_words or repeated_tiles or bool(_REPEATED_CHARS.search(value))
    common = bool(_COMMON_PASSWORD.search(lower))
    sequential = bool(_SEQUENCE.search(lower))

    personal = False
    for term in _PERSONAL_INFO:
        escaped = re.escape(term)
        if any(part.lower() == term for part in parts) or re.search(
            rf"(?:^|[^a-z0-9]){escaped}(?:$|[^a-z0-9])", value, re.I
        ):
            personal = True
            break

    long_enough = len(value) >= 20
    varied = len(classes) >= 3 and len(words) >= 4
    unique = bool(words) and len(distinct_words) == len(words) and not repeated_tiles
    unpredictable = bool(value) and not common and not sequential and not personal
    return long_enough and unique and varied and unpredictable and not repeated


def evaluate_attempt(mission_id: int, stage: str, answers: Any) -> bool:
    """Validate an answer payload and return its server-computed correctness."""
    if mission_id not in MISSION_STAGES or stage not in MISSION_STAGES[mission_id]:
        raise InvalidAttempt("Unknown mission stage")

    if mission_id == 1:
        selected = _string_list(answers, field="selected")
        if len(selected) != len(set(selected)) or any(item not in {
            "name", "school", "address", "routine", "hobby", "photo", "snack"
        } for item in selected):
            raise InvalidAttempt("Unknown identity detail")
        return set(selected) == _IDENTITY_PRIVATE

    if mission_id == 2 and stage == "detective":
        if not isinstance(answers, Mapping) or set(answers) != set(_PASSWORD_CASES):
            raise InvalidAttempt("Detective answers must classify every evidence card")
        if any(not isinstance(value, str) or value not in {"weak", "risky", "stronger"} for value in answers.values()):
            raise InvalidAttempt("Unknown password classification")
        return dict(answers) == _PASSWORD_CASES

    if mission_id == 2 and stage == "build":
        selected = _string_list(answers, field="tiles")
        if any(tile not in _PASSWORD_TILES for tile in selected):
            raise InvalidAttempt("Unknown password tile")
        return _password_is_secure(selected)

    if mission_id == 2 and stage == "secure":
        if not isinstance(answers, Mapping) or set(answers) != {"selected", "transfer"}:
            raise InvalidAttempt("Security answers must include selected actions and transfer choice")
        selected = _string_list(answers["selected"], field="selected")
        transfer = answers["transfer"]
        if len(selected) != len(set(selected)) or any(item not in _SAFE_ACCOUNT_ACTIONS | {"ignore", "share"} for item in selected):
            raise InvalidAttempt("Unknown account action")
        if not isinstance(transfer, str) or transfer not in {"logout", "leave", "friend"}:
            raise InvalidAttempt("Unknown shared-computer choice")
        return set(selected) == _SAFE_ACCOUNT_ACTIONS and transfer == "logout"

    if mission_id == 3 and stage == "inspect":
        selected = _string_list(answers, field="selected")
        if len(selected) != len(set(selected)) or any(item not in {"name", "mission2", "address", "signin", "professional"} for item in selected):
            raise InvalidAttempt("Unknown message clue")
        return set(selected) == _MISSION3_CLUES

    if mission_id == 3 and stage == "decision":
        if not isinstance(answers, str) or answers not in {"open", "share", "profile"}:
            raise InvalidAttempt("Unknown Mission 3 decision")
        return answers == "profile"

    if mission_id == 5 and stage == "decision":
        if not isinstance(answers, str) or answers not in {"stop_report", "share_personal_info"}:
            raise InvalidAttempt("Unknown Mission 5 decision")
        return answers == "stop_report"

    raise InvalidAttempt("Unknown mission stage")
