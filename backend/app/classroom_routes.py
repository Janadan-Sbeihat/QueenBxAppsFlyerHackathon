"""HTTP routes for class join, teacher accounts, and the teacher dashboard."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Path
from supabase import Client

from .classroom_store import ClassroomStore
from .dashboard import MISSION_IDS, build_dashboard, mission_unlocked
from .models import ClassCreate, ClassJoin, HintRequest, TeacherLogin, TeacherSignup

router = APIRouter()


def get_store(client: Client) -> ClassroomStore:
    return ClassroomStore(client)


def bearer_token(authorization: str | None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 128:
        raise HTTPException(status_code=401, detail="A valid bearer session is required", headers={"WWW-Authenticate": "Bearer"})
    return token


def optional_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    return token


def register_classroom_routes(app, database, authenticated_player):
    def store_dep(client: Client = Depends(database)) -> ClassroomStore:
        return ClassroomStore(client)

    Store = Annotated[ClassroomStore, Depends(store_dep)]

    def current_teacher(
        authorization: Annotated[str | None, Header()] = None,
        store: ClassroomStore = Depends(store_dep),
    ) -> dict:
        return store.teacher_from_token(bearer_token(authorization))

    Teacher = Annotated[dict, Depends(current_teacher)]

    @app.post("/api/teachers/signup", status_code=201)
    def teacher_signup(data: TeacherSignup, store: Store):
        teacher = store.create_teacher(data.email, data.display_name, data.password)
        token = store.issue_teacher_session(teacher["id"])
        return {**store.public_teacher(teacher), "session_token": token}

    @app.post("/api/teachers/login")
    def teacher_login(data: TeacherLogin, store: Store):
        teacher = store.authenticate_teacher(data.email, data.password)
        token = store.issue_teacher_session(teacher["id"])
        return {**store.public_teacher(teacher), "session_token": token}

    @app.get("/api/teachers/me")
    def teacher_me(teacher: Teacher, store: Store):
        return store.public_teacher(teacher)

    @app.get("/api/teachers/classes")
    def list_classes(teacher: Teacher, store: Store):
        return store.list_classes(teacher["id"])

    @app.post("/api/teachers/classes", status_code=201)
    def create_class(data: ClassCreate, teacher: Teacher, store: Store):
        return store.create_class(teacher["id"], data.title)

    @app.get("/api/teachers/classes/{class_id}")
    def read_class(class_id: Annotated[int, Path(ge=1)], teacher: Teacher, store: Store):
        return store.public_class(store.owned_class(teacher["id"], class_id))

    @app.post("/api/teachers/classes/{class_id}/rotate-code")
    def rotate_code(class_id: Annotated[int, Path(ge=1)], teacher: Teacher, store: Store):
        return store.rotate_code(teacher["id"], class_id)

    @app.post("/api/teachers/classes/{class_id}/disable-code")
    def disable_code(class_id: Annotated[int, Path(ge=1)], teacher: Teacher, store: Store):
        return store.set_code_active(teacher["id"], class_id, False)

    @app.post("/api/teachers/classes/{class_id}/enable-code")
    def enable_code(class_id: Annotated[int, Path(ge=1)], teacher: Teacher, store: Store):
        return store.set_code_active(teacher["id"], class_id, True)

    @app.get("/api/teachers/classes/{class_id}/dashboard")
    def class_dashboard(class_id: Annotated[int, Path(ge=1)], teacher: Teacher, store: Store):
        classroom = store.owned_class(teacher["id"], class_id)
        memberships, results, starts, hints = store.dashboard_rows(classroom["id"])
        return build_dashboard(classroom, memberships, results, starts, hints)

    @app.get("/api/teachers/classes/{class_id}/students/{player_id}")
    def class_student(
        class_id: Annotated[int, Path(ge=1)],
        player_id: Annotated[int, Path(ge=1)],
        teacher: Teacher,
        store: Store,
    ):
        classroom = store.owned_class(teacher["id"], class_id)
        membership = store.membership_for_player(player_id)
        if not membership or membership["class_id"] != classroom["id"]:
            raise HTTPException(status_code=404, detail="Student not found")
        dashboard = build_dashboard(classroom, [membership], *store.dashboard_rows(classroom["id"])[1:])
        student = next((row for row in dashboard["students"] if row["player_id"] == player_id), None)
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
        return student

    @app.post("/api/classes/join", status_code=201)
    def join_class(
        data: ClassJoin,
        store: Store,
        authorization: Annotated[str | None, Header()] = None,
    ):
        token = optional_bearer(authorization)
        if data.player_id and not token:
            raise HTTPException(status_code=401, detail="A valid bearer session is required")
        return store.join_class(
            data.class_code,
            data.nickname,
            data.join_request_id,
            existing_player_id=data.player_id,
            existing_token=token,
        )

    @app.post("/api/players/{player_id}/missions/{mission_id}/start")
    def start_mission(
        mission_id: Annotated[int, Path(ge=1, le=5)],
        store: Store,
        player: dict = Depends(authenticated_player),
        client: Client = Depends(database),
    ):
        if mission_id not in MISSION_IDS:
            raise HTTPException(status_code=404, detail="Mission is not available")
        completed_rows = (
            client.table("mission_results")
            .select("mission_id")
            .eq("player_id", player["id"])
            .eq("completed", True)
            .execute()
            .data
        )
        completed = {row["mission_id"] for row in completed_rows}
        if mission_id not in completed and not mission_unlocked(mission_id, completed):
            raise HTTPException(status_code=409, detail="Complete the previous mission first")
        return store.record_mission_start(player["id"], mission_id)

    @app.post("/api/players/{player_id}/safi/hint-requests")
    def record_hint(
        body: HintRequest,
        store: Store,
        player: dict = Depends(authenticated_player),
        client: Client = Depends(database),
    ):
        completed_rows = (
            client.table("mission_results")
            .select("mission_id")
            .eq("player_id", player["id"])
            .eq("completed", True)
            .execute()
            .data
        )
        completed = {row["mission_id"] for row in completed_rows}
        if body.mission_id not in completed and not mission_unlocked(body.mission_id, completed):
            raise HTTPException(status_code=409, detail="Complete the previous mission first")
        return store.record_hint_request(player["id"], body.mission_id, body.request_id)
