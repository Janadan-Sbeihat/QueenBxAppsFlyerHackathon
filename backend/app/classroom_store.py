"""Database access for teachers, classes, memberships, starts, and hints."""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException
from postgrest.exceptions import APIError

from .classroom_codes import generate_class_code, is_valid_class_code, normalize_class_code
from .teacher_auth import hash_password, hash_token, new_session_token, normalize_email, verify_password


def _now():
    return datetime.now(timezone.utc).isoformat()


def _one(rows):
    return rows[0] if rows else None


class ClassroomStore:
    def __init__(self, client):
        self.client = client

    def create_teacher(self, email: str, display_name: str, password: str) -> dict:
        email = normalize_email(email)
        existing = _one(self.client.table("teachers").select("id").eq("email", email).limit(1).execute().data)
        if existing:
            raise HTTPException(status_code=409, detail="A teacher account already uses that email")
        rows = self.client.table("teachers").insert({
            "email": email,
            "display_name": display_name.strip(),
            "password_hash": hash_password(password),
        }).execute().data
        if not rows:
            raise HTTPException(status_code=502, detail="Could not create teacher")
        return rows[0]

    def authenticate_teacher(self, email: str, password: str) -> dict:
        teacher = _one(
            self.client.table("teachers").select("*").eq("email", normalize_email(email)).limit(1).execute().data
        )
        if not teacher or not verify_password(password, teacher["password_hash"]):
            raise HTTPException(status_code=401, detail="Email or password is incorrect")
        return teacher

    def issue_teacher_session(self, teacher_id: int) -> str:
        token = new_session_token()
        self.client.table("teacher_sessions").insert({
            "teacher_id": teacher_id,
            "token_hash": hash_token(token),
        }).execute()
        return token

    def teacher_from_token(self, token: str) -> dict:
        if not token or len(token) > 128:
            raise HTTPException(status_code=401, detail="A valid teacher session is required")
        session = _one(
            self.client.table("teacher_sessions")
            .select("teacher_id")
            .eq("token_hash", hash_token(token))
            .limit(1)
            .execute()
            .data
        )
        if not session:
            raise HTTPException(status_code=401, detail="Teacher session is invalid or expired")
        teacher = _one(
            self.client.table("teachers").select("id,email,display_name,created_at").eq("id", session["teacher_id"]).limit(1).execute().data
        )
        if not teacher:
            raise HTTPException(status_code=401, detail="Teacher session is invalid or expired")
        return teacher

    def public_teacher(self, teacher: dict) -> dict:
        return {
            "id": teacher["id"],
            "email": teacher["email"],
            "display_name": teacher["display_name"],
        }

    def list_classes(self, teacher_id: int) -> list[dict]:
        rows = self.client.table("classes").select("*").eq("teacher_id", teacher_id).order("id").execute().data
        return [self.public_class(row) for row in rows]

    def public_class(self, row: dict) -> dict:
        return {
            "id": row["id"],
            "title": row["title"],
            "join_code": row["join_code"],
            "join_code_active": row["join_code_active"],
            "created_at": row.get("created_at"),
        }

    def owned_class(self, teacher_id: int, class_id: int) -> dict:
        row = _one(self.client.table("classes").select("*").eq("id", class_id).limit(1).execute().data)
        if not row or row["teacher_id"] != teacher_id:
            raise HTTPException(status_code=404, detail="Class not found")
        return row

    def create_class(self, teacher_id: int, title: str) -> dict:
        title = title.strip()
        if not title:
            raise HTTPException(status_code=422, detail="Class title is required")
        for _ in range(12):
            code = generate_class_code()
            try:
                rows = self.client.table("classes").insert({
                    "teacher_id": teacher_id,
                    "title": title,
                    "join_code": code,
                    "join_code_active": True,
                }).execute().data
            except APIError:
                continue
            if rows:
                return self.public_class(rows[0])
        raise HTTPException(status_code=502, detail="Could not allocate a class code")

    def rotate_code(self, teacher_id: int, class_id: int) -> dict:
        self.owned_class(teacher_id, class_id)
        for _ in range(12):
            code = generate_class_code()
            try:
                rows = (
                    self.client.table("classes")
                    .update({"join_code": code, "join_code_active": True})
                    .eq("id", class_id)
                    .eq("teacher_id", teacher_id)
                    .execute()
                    .data
                )
            except APIError:
                continue
            if rows:
                return self.public_class(rows[0])
        raise HTTPException(status_code=502, detail="Could not rotate the class code")

    def set_code_active(self, teacher_id: int, class_id: int, active: bool) -> dict:
        self.owned_class(teacher_id, class_id)
        rows = (
            self.client.table("classes")
            .update({"join_code_active": active})
            .eq("id", class_id)
            .eq("teacher_id", teacher_id)
            .execute()
            .data
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Class not found")
        return self.public_class(rows[0])

    def class_by_code(self, raw_code: str) -> dict:
        code = normalize_class_code(raw_code)
        if not is_valid_class_code(code):
            raise HTTPException(status_code=404, detail="That class code is invalid or inactive")
        row = _one(self.client.table("classes").select("*").eq("join_code", code).limit(1).execute().data)
        if not row or not row.get("join_code_active"):
            raise HTTPException(status_code=404, detail="That class code is invalid or inactive")
        return row

    def membership_for_player(self, player_id: int) -> dict | None:
        return _one(
            self.client.table("class_memberships").select("*").eq("player_id", player_id).limit(1).execute().data
        )

    def memberships_for_class(self, class_id: int) -> list[dict]:
        return (
            self.client.table("class_memberships")
            .select("*")
            .eq("class_id", class_id)
            .order("id")
            .execute()
            .data
        )

    def player_from_token(self, player_id: int, token: str) -> dict | None:
        if not token:
            return None
        sessions = (
            self.client.table("player_sessions")
            .select("player_id")
            .eq("token_hash", hash_token(token))
            .eq("player_id", player_id)
            .limit(1)
            .execute()
            .data
        )
        if not sessions:
            return None
        return _one(self.client.table("players").select("*").eq("id", player_id).limit(1).execute().data)

    def issue_player_session(self, player_id: int) -> str:
        token = new_session_token()
        self.client.table("player_sessions").insert({
            "player_id": player_id,
            "token_hash": hash_token(token),
        }).execute()
        return token

    def progress_payload(self, player_id: int) -> dict:
        rows = (
            self.client.table("mission_results")
            .select("mission_id,score")
            .eq("player_id", player_id)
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

    def join_class(
        self,
        raw_code: str,
        nickname: str,
        join_request_id: UUID,
        existing_player_id: int | None = None,
        existing_token: str | None = None,
    ) -> dict:
        classroom = self.class_by_code(raw_code)
        nickname = nickname.strip()
        if not nickname:
            raise HTTPException(status_code=422, detail="Nickname is required")

        if existing_player_id and existing_token:
            player = self.player_from_token(existing_player_id, existing_token)
            membership = self.membership_for_player(existing_player_id) if player else None
            if player and membership and membership["class_id"] == classroom["id"]:
                return self._session_response(player, classroom, existing_token, restored=True)
            if player and membership and membership["class_id"] != classroom["id"]:
                raise HTTPException(
                    status_code=409,
                    detail="This browser already has a class session for a different class. Leave that class session before joining another.",
                )

        cached = _one(
            self.client.table("class_join_requests")
            .select("*")
            .eq("request_id", str(join_request_id))
            .limit(1)
            .execute()
            .data
        )
        if cached:
            if cached["class_id"] != classroom["id"]:
                raise HTTPException(status_code=409, detail="That join request was already used for another class")
            player = _one(self.client.table("players").select("*").eq("id", cached["player_id"]).limit(1).execute().data)
            if not player:
                raise HTTPException(status_code=409, detail="The previous class join could not be restored")
            token = self.issue_player_session(player["id"])
            return self._session_response(player, classroom, token, restored=True)

        taken = [
            row for row in self.memberships_for_class(classroom["id"])
            if row["nickname"].lower() == nickname.lower()
        ]
        if taken:
            raise HTTPException(
                status_code=409,
                detail="That nickname is already used in this class. If this is you, restore the saved class session on this browser.",
            )

        player_rows = self.client.table("players").insert({
            "nickname": nickname,
            "play_mode": "class",
        }).execute().data
        if not player_rows:
            raise HTTPException(status_code=502, detail="Could not create class player")
        player = player_rows[0]
        self.client.table("class_memberships").insert({
            "class_id": classroom["id"],
            "player_id": player["id"],
            "nickname": nickname,
        }).execute()
        self.client.table("class_join_requests").insert({
            "request_id": str(join_request_id),
            "class_id": classroom["id"],
            "player_id": player["id"],
        }).execute()
        token = self.issue_player_session(player["id"])
        return self._session_response(player, classroom, token, restored=False)

    def _session_response(self, player: dict, classroom: dict, token: str, restored: bool) -> dict:
        return {
            "id": player["id"],
            "nickname": player["nickname"],
            "created_at": player["created_at"],
            "session_token": token,
            **self.progress_payload(player["id"]),
            "play_mode": "class",
            "class_id": classroom["id"],
            "class_title": classroom["title"],
            "class_code": classroom["join_code"],
            "restored": restored,
        }

    def record_mission_start(self, player_id: int, mission_id: int) -> dict:
        existing = _one(
            self.client.table("mission_starts")
            .select("*")
            .eq("player_id", player_id)
            .eq("mission_id", mission_id)
            .limit(1)
            .execute()
            .data
        )
        if existing:
            return {"mission_id": mission_id, "started": True, "recorded": False}
        try:
            self.client.table("mission_starts").insert({
                "player_id": player_id,
                "mission_id": mission_id,
            }).execute()
        except APIError:
            existing = _one(
                self.client.table("mission_starts")
                .select("*")
                .eq("player_id", player_id)
                .eq("mission_id", mission_id)
                .limit(1)
                .execute()
                .data
            )
            if not existing:
                raise
            return {"mission_id": mission_id, "started": True, "recorded": False}
        return {"mission_id": mission_id, "started": True, "recorded": True}

    def record_hint_request(self, player_id: int, mission_id: int, request_id: UUID) -> dict:
        existing = _one(
            self.client.table("safi_hint_requests")
            .select("*")
            .eq("player_id", player_id)
            .eq("request_id", str(request_id))
            .limit(1)
            .execute()
            .data
        )
        if existing:
            if existing["mission_id"] != mission_id:
                raise HTTPException(status_code=409, detail="That hint request id was reused for another mission")
            return {"mission_id": mission_id, "counted": False, "duplicate": True}
        try:
            self.client.table("safi_hint_requests").insert({
                "player_id": player_id,
                "request_id": str(request_id),
                "mission_id": mission_id,
            }).execute()
        except APIError:
            existing = _one(
                self.client.table("safi_hint_requests")
                .select("*")
                .eq("player_id", player_id)
                .eq("request_id", str(request_id))
                .limit(1)
                .execute()
                .data
            )
            if existing:
                return {"mission_id": mission_id, "counted": False, "duplicate": True}
            raise
        return {"mission_id": mission_id, "counted": True, "duplicate": False}

    def dashboard_rows(self, class_id: int) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
        memberships = self.memberships_for_class(class_id)
        player_ids = [row["player_id"] for row in memberships]
        results, starts, hints = [], [], []
        for player_id in player_ids:
            results.extend(
                self.client.table("mission_results").select("player_id,mission_id,completed,score").eq("player_id", player_id).execute().data
            )
            starts.extend(
                self.client.table("mission_starts").select("player_id,mission_id").eq("player_id", player_id).execute().data
            )
            hints.extend(
                self.client.table("safi_hint_requests").select("player_id,mission_id,request_id").eq("player_id", player_id).execute().data
            )
        return memberships, results, starts, hints
