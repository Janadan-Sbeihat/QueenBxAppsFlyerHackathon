"""Player progress and Mission 4 sessions.

The default store is Supabase. Set CYBER_ESCAPE_STORE=memory to run without it.
"""

import logging
import os
from datetime import datetime, timezone

from fastapi import HTTPException
from postgrest.exceptions import APIError

from .db import DatabaseNotConfigured, get_database, get_supabase
from .mission4_logic import MISSION4_SCORE, apply_resolve, hint_status

logger = logging.getLogger(__name__)


def _now():
    return datetime.now(timezone.utc)


class MemoryRepository:
    def __init__(self):
        self.players = {}
        self.results = {}
        self.sessions = {}
        self._next_id = 1

    def _id(self) -> int:
        value = self._next_id
        self._next_id += 1
        return value

    def create_player(self, nickname: str) -> dict:
        player = {"id": self._id(), "nickname": nickname, "created_at": _now()}
        self.players[player["id"]] = player
        return player

    def get_player(self, player_id: int) -> dict:
        player = self.players.get(player_id)
        if not player:
            raise HTTPException(status_code=404, detail="Player not found")
        return player

    def get_progress(self, player_id: int) -> list[int]:
        self.get_player(player_id)
        ids = [
            mission_id
            for (owner, mission_id), row in self.results.items()
            if owner == player_id and row["completed"]
        ]
        return sorted(ids)

    def mission_completed(self, player_id: int, mission_id: int) -> bool:
        row = self.results.get((player_id, mission_id))
        return bool(row and row["completed"])

    def record_attempt(self, player_id: int, mission_id: int, correct: bool) -> dict:
        self.get_player(player_id)
        key = (player_id, mission_id)
        current = self.results.get(key)
        if current is None:
            current = {
                "id": self._id(),
                "player_id": player_id,
                "mission_id": mission_id,
                "completed": correct,
                "attempts": 1,
                "score": MISSION4_SCORE if correct and mission_id == 4 else 0,
                "completed_at": _now() if correct else None,
            }
        else:
            current = dict(current)
            current["attempts"] += 1
            if correct and not current["completed"]:
                current["completed"] = True
                current["completed_at"] = current["completed_at"] or _now()
            elif correct:
                current["completed"] = True
            if correct and mission_id == 4 and not current.get("score"):
                current["score"] = MISSION4_SCORE
        self.results[key] = current
        return current

    def _blank_session(self, player_id: int, session_id: int | None = None) -> dict:
        return {
            "id": session_id or self._id(),
            "player_id": player_id,
            "mission_id": 4,
            "current_round": "phone",
            "phone_resolved": False,
            "school_resolved": False,
            "completed": False,
        }

    def get_session(self, player_id: int) -> dict | None:
        return self.sessions.get(player_id)

    def start_session(self, player_id: int) -> dict:
        self.get_player(player_id)
        if not self.mission_completed(player_id, 3):
            raise HTTPException(status_code=403, detail="Complete Mission 3 before Mission 4")
        existing = self.get_session(player_id)
        if existing and existing["completed"]:
            reset = self._blank_session(player_id, existing["id"])
            self.sessions[player_id] = reset
            return reset
        if existing:
            return existing
        created = self._blank_session(player_id)
        self.sessions[player_id] = created
        return created

    def require_session(self, player_id: int, session_id: int) -> dict:
        self.get_player(player_id)
        session = self.get_session(player_id)
        if not session or session["id"] != session_id:
            raise HTTPException(status_code=404, detail="Mission session not found")
        return session

    def assert_hint(self, player_id: int, session_id: int, round_id: str) -> dict:
        session = self.require_session(player_id, session_id)
        status = hint_status(session, round_id)
        if status == "closed":
            raise HTTPException(status_code=409, detail="This mission is already complete")
        if status == "out_of_order":
            raise HTTPException(status_code=409, detail="That round is not available yet")
        return session

    def complete_mission_4(self, player_id: int) -> dict:
        session = self.get_session(player_id)
        if not session or not session["completed"] or session["current_round"] != "done":
            raise HTTPException(status_code=409, detail="Finish both Social Hub rounds first")
        if not self.mission_completed(player_id, 3):
            raise HTTPException(status_code=403, detail="Complete Mission 3 before Mission 4")
        row = self.results.get((player_id, 4))
        if row and row["completed"] and row.get("score", 0) > 0:
            return row
        return self.record_attempt(player_id, 4, True)

    def ensure_mission_complete(self, player_id: int) -> None:
        self.complete_mission_4(player_id)

    def resolve_round(self, player_id: int, session_id: int, round_id: str) -> dict:
        session = self.require_session(player_id, session_id)
        updated, status = apply_resolve(session, round_id)
        if status == "out_of_order":
            raise HTTPException(status_code=409, detail="That round is not available yet")
        if status == "idempotent":
            if session["completed"] or session["current_round"] == "done":
                self.ensure_mission_complete(player_id)
            return self.get_session(player_id)
        self.sessions[player_id] = updated
        if status == "completed_now":
            self.ensure_mission_complete(player_id)
        return updated


_fallback_sessions = {}
_fallback_next_id = 1
_sessions_table_missing = False


def _missing_sessions_table(error: Exception) -> bool:
    code = getattr(error, "code", None)
    message = str(getattr(error, "message", error))
    return code == "PGRST205" or "mission_sessions" in message


def _missing_complete_mission_4(error: Exception) -> bool:
    code = getattr(error, "code", None)
    message = str(getattr(error, "message", error)).lower()
    return code in {"PGRST202", "42883"} or "could not find the function" in message


def _blank_fallback_session(player_id: int, session_id: int) -> dict:
    return {
        "id": session_id,
        "player_id": player_id,
        "mission_id": 4,
        "current_round": "phone",
        "phone_resolved": False,
        "school_resolved": False,
        "completed": False,
    }


class SupabaseRepository:
    def __init__(self, client=None):
        self._client = client

    def client(self):
        if self._client is not None:
            return self._client
        try:
            return get_database()
        except DatabaseNotConfigured as error:
            raise HTTPException(status_code=503, detail="Database is not configured") from error

    def create_player(self, nickname: str) -> dict:
        return self.client().table("players").insert({"nickname": nickname}).execute().data[0]

    def get_player(self, player_id: int) -> dict:
        rows = self.client().table("players").select("*").eq("id", player_id).limit(1).execute().data
        if not rows:
            raise HTTPException(status_code=404, detail="Player not found")
        return rows[0]

    def get_progress(self, player_id: int) -> list[int]:
        self.get_player(player_id)
        rows = (
            self.client().table("mission_results")
            .select("mission_id")
            .eq("player_id", player_id)
            .eq("completed", True)
            .order("mission_id")
            .execute()
            .data
        )
        return [row["mission_id"] for row in rows]

    def mission_completed(self, player_id: int, mission_id: int) -> bool:
        rows = (
            self.client().table("mission_results")
            .select("mission_id")
            .eq("player_id", player_id)
            .eq("mission_id", mission_id)
            .eq("completed", True)
            .limit(1)
            .execute()
            .data
        )
        return bool(rows)

    def record_attempt(self, player_id: int, mission_id: int, correct: bool) -> dict:
        self.get_player(player_id)
        result = self.client().rpc(
            "record_mission_attempt",
            {"p_player_id": player_id, "p_mission_id": mission_id, "p_correct": correct},
        ).execute().data
        return result[0] if isinstance(result, list) else result

    def _mission4_result(self, player_id: int) -> dict | None:
        rows = (
            self.client().table("mission_results")
            .select("*")
            .eq("player_id", player_id)
            .eq("mission_id", 4)
            .limit(1)
            .execute()
            .data
        )
        return rows[0] if rows else None

    def _complete_mission_4_fallback(self, player_id: int) -> dict:
        if not self.mission_completed(player_id, 3):
            raise HTTPException(status_code=403, detail="Complete Mission 3 before Mission 4")
        session = self.get_session(player_id)
        if (
            not session
            or not session.get("phone_resolved")
            or not session.get("school_resolved")
            or not session.get("completed")
            or session.get("current_round") != "done"
        ):
            raise HTTPException(status_code=409, detail="Finish both Social Hub rounds first")

        current = self._mission4_result(player_id)
        if current and current.get("completed") and int(current.get("score") or 0) > 0:
            return current
        if current:
            updated = (
                self.client().table("mission_results")
                .update({
                    "completed": True,
                    "score": MISSION4_SCORE if int(current.get("score") or 0) == 0 else current["score"],
                    "completed_at": current.get("completed_at") or _now().isoformat(),
                    "attempts": current.get("attempts") or 1,
                })
                .eq("player_id", player_id)
                .eq("mission_id", 4)
                .execute()
                .data
            )
            return updated[0] if updated else self._mission4_result(player_id)
        inserted = (
            self.client().table("mission_results")
            .insert({
                "player_id": player_id,
                "mission_id": 4,
                "completed": True,
                "attempts": 1,
                "score": MISSION4_SCORE,
                "completed_at": _now().isoformat(),
            })
            .execute()
            .data
        )
        return inserted[0]

    def complete_mission_4(self, player_id: int) -> dict:
        self.get_player(player_id)
        try:
            result = self.client().rpc("complete_mission_4", {"p_player_id": player_id}).execute().data
        except APIError as error:
            if _missing_complete_mission_4(error):
                logger.warning("complete_mission_4 is unavailable; awarding Mission 4 from the API")
                return self._complete_mission_4_fallback(player_id)
            message = str(getattr(error, "message", error))
            if "Finish both Social Hub rounds first" in message:
                raise HTTPException(status_code=409, detail="Finish both Social Hub rounds first") from error
            if "Complete Mission 3 before Mission 4" in message:
                raise HTTPException(status_code=403, detail="Complete Mission 3 before Mission 4") from error
            raise
        return result[0] if isinstance(result, list) else result

    def _use_fallback_sessions(self, error: Exception) -> bool:
        global _sessions_table_missing
        if not _missing_sessions_table(error):
            return False
        if not _sessions_table_missing:
            logger.warning("mission_sessions is unavailable; using in-process Mission 4 sessions")
        _sessions_table_missing = True
        return True

    def get_session(self, player_id: int) -> dict | None:
        if _sessions_table_missing:
            session = _fallback_sessions.get(player_id)
            return dict(session) if session else None
        try:
            rows = (
                self.client().table("mission_sessions")
                .select("*")
                .eq("player_id", player_id)
                .eq("mission_id", 4)
                .limit(1)
                .execute()
                .data
            )
        except APIError as error:
            if self._use_fallback_sessions(error):
                return self.get_session(player_id)
            raise
        return rows[0] if rows else None

    def start_session(self, player_id: int) -> dict:
        self.get_player(player_id)
        if not self.mission_completed(player_id, 3):
            raise HTTPException(status_code=403, detail="Complete Mission 3 before Mission 4")
        existing = self.get_session(player_id)
        if existing and existing["completed"]:
            return self._update_session(existing["id"], player_id, {
                "current_round": "phone",
                "phone_resolved": False,
                "school_resolved": False,
                "completed": False,
            })
        if existing:
            return existing
        if _sessions_table_missing:
            return self._insert_fallback_session(player_id)
        try:
            inserted = (
                self.client().table("mission_sessions")
                .insert({
                    "player_id": player_id,
                    "mission_id": 4,
                    "current_round": "phone",
                    "phone_resolved": False,
                    "school_resolved": False,
                    "completed": False,
                })
                .execute()
                .data
            )
        except APIError as error:
            if self._use_fallback_sessions(error):
                return self._insert_fallback_session(player_id)
            raise
        return inserted[0]

    def _insert_fallback_session(self, player_id: int) -> dict:
        global _fallback_next_id
        session = _blank_fallback_session(player_id, _fallback_next_id)
        _fallback_next_id += 1
        _fallback_sessions[player_id] = session
        return dict(session)

    def _update_session(self, session_id: int, player_id: int, fields: dict, expected_round: str | None = None) -> dict | None:
        if _sessions_table_missing:
            current = _fallback_sessions.get(player_id)
            if not current or current["id"] != session_id:
                return None
            if expected_round and current["current_round"] != expected_round:
                return None
            current.update(fields)
            return dict(current)
        fields = {**fields, "updated_at": _now().isoformat()}
        query = (
            self.client().table("mission_sessions")
            .update(fields)
            .eq("id", session_id)
            .eq("player_id", player_id)
        )
        if expected_round:
            query = query.eq("current_round", expected_round)
        rows = query.execute().data
        return rows[0] if rows else None

    def require_session(self, player_id: int, session_id: int) -> dict:
        self.get_player(player_id)
        session = self.get_session(player_id)
        if not session or session["id"] != session_id:
            raise HTTPException(status_code=404, detail="Mission session not found")
        return session

    def assert_hint(self, player_id: int, session_id: int, round_id: str) -> dict:
        session = self.require_session(player_id, session_id)
        status = hint_status(session, round_id)
        if status == "closed":
            raise HTTPException(status_code=409, detail="This mission is already complete")
        if status == "out_of_order":
            raise HTTPException(status_code=409, detail="That round is not available yet")
        return session

    def ensure_mission_complete(self, player_id: int) -> None:
        self.complete_mission_4(player_id)

    def resolve_round(self, player_id: int, session_id: int, round_id: str) -> dict:
        session = self.require_session(player_id, session_id)
        updated, status = apply_resolve(session, round_id)
        if status == "out_of_order":
            raise HTTPException(status_code=409, detail="That round is not available yet")
        if status == "idempotent":
            if session["completed"] or session["current_round"] == "done":
                self.ensure_mission_complete(player_id)
            return self.require_session(player_id, session_id)
        saved = self._update_session(
            session_id,
            player_id,
            {
                "current_round": updated["current_round"],
                "phone_resolved": updated["phone_resolved"],
                "school_resolved": updated["school_resolved"],
                "completed": updated["completed"],
            },
            expected_round=session["current_round"],
        )
        if saved is None:
            current = self.require_session(player_id, session_id)
            if current["current_round"] == updated["current_round"] and current["completed"] == updated["completed"]:
                if status == "completed_now":
                    self.ensure_mission_complete(player_id)
                return current
            raise HTTPException(status_code=409, detail="That round is not available yet")
        if status == "completed_now":
            self.ensure_mission_complete(player_id)
        return saved


_memory_repository = MemoryRepository()


def get_repository(client=None):
    if os.getenv("CYBER_ESCAPE_STORE") == "memory":
        return _memory_repository
    if client is None:
        try:
            client = get_database()
        except DatabaseNotConfigured as error:
            raise HTTPException(status_code=503, detail="Database is not configured") from error
    return SupabaseRepository(client)
