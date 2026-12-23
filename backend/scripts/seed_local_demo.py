"""Populate the isolated local Cyber Escape demo.

Uses the local API on port 8001 and local Postgres only. Re-running does not
create duplicate teachers, classes, players, starts, completions, or hints.
"""

from __future__ import annotations

import json
import os
import sys
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import psycopg

API = os.getenv("DEMO_API_URL", "http://127.0.0.1:8001").rstrip("/")
DSN = os.getenv("LOCAL_DATABASE_URL", "postgresql://cyber@127.0.0.1:55432/cyber_escape")
TEACHER_EMAIL = "grade5.demo@local.test"
TEACHER_PASSWORD = "DemoClass5!"
TEACHER_NAME = "Ms. Haddad"
CLASS_TITLE = "Grade 5 — Demo Class"
NAMESPACE = uuid.UUID("8f3c1d2a-6b47-4e91-9c0a-2d7e5b184f30")

M1_OK = ["name", "school", "address", "routine", "photo"]
M2_DETECTIVE = {
    "alex123": "risky",
    "12345678": "weak",
    "password2026": "weak",
    "MyDog2020": "risky",
    "Blue!River#Moon47": "stronger",
    "Sun-Coffee-Planet-82": "stronger",
}
M2_BUILD = ["River", "Planet", "Tiger", "Purple", "47", "!"]
M2_SECURE = {"selected": ["change", "two-factor", "sessions", "logout", "recovery"], "transfer": "logout"}
M3_INSPECT = ["address", "signin"]

# completed missions, currently started unfinished mission, hint counts by mission
CLASS_STUDENTS = [
    {"nickname": "Maya", "completed": [], "started": None, "hints": {}},
    {"nickname": "Lina", "completed": [], "started": None, "hints": {}},
    {"nickname": "Omar", "completed": [], "started": None, "hints": {}},
    {"nickname": "Hana", "completed": [], "started": 1, "hints": {1: 1}},
    {"nickname": "Zain", "completed": [1], "started": 2, "hints": {1: 1, 2: 1}},
    {"nickname": "Rami", "completed": [1], "started": 2, "hints": {2: 2}},
    {"nickname": "Dina", "completed": [1, 2], "started": 3, "hints": {2: 1, 3: 2}},
    {"nickname": "Tala", "completed": [1, 2], "started": 3, "hints": {3: 3}},
    {"nickname": "Karim", "completed": [1, 2], "started": 3, "hints": {3: 2}},
    {"nickname": "Jude", "completed": [1, 2, 3], "started": 4, "hints": {3: 1, 4: 2}},
    {"nickname": "Nour", "completed": [1, 2, 3, 4], "started": 5, "hints": {3: 1, 4: 1, 5: 1}},
    {"nickname": "Adam", "completed": [1, 2, 3, 4, 5], "started": None, "hints": {4: 1}},
    {"nickname": "Noor", "completed": [1, 2, 3, 4, 5], "started": None, "hints": {4: 1}},
    {"nickname": "Yara", "completed": [1, 2, 3, 4, 5], "started": None, "hints": {5: 1}},
    {"nickname": "Sami", "completed": [1, 2, 3, 4, 5], "started": None, "hints": {5: 1}},
]

# fails: mission -> stage -> wrong attempts before the correct one
SOLO_PLAYERS = [
    {"nickname": "Leo", "completed": [1, 2, 3, 4, 5], "fails": {}},
    {"nickname": "Mira", "completed": [1, 2, 3, 4, 5], "fails": {1: {"identity": 1}}},
    {"nickname": "Samir", "completed": [1, 2, 3, 4, 5], "fails": {2: {"detective": 1}, 3: {"inspect": 1}, 5: {"decision": 1}}},
    {"nickname": "Aya", "completed": [1, 2, 3, 4], "fails": {}},
    {"nickname": "Faris", "completed": [1, 2], "fails": {}},
]


def demo_uuid(*parts: str) -> str:
    return str(uuid.uuid5(NAMESPACE, ":".join(parts)))


def request(path: str, method: str = "GET", body=None, token: str | None = None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = Request(API + path, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=20) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw else None
    except HTTPError as error:
        raw = error.read().decode()
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = raw
        return error.code, payload


def require(path: str, method: str = "GET", body=None, token: str | None = None, ok=(200, 201)):
    status, payload = request(path, method, body, token)
    if status not in ok:
        raise RuntimeError(f"{method} {path} failed: {status} {payload}")
    return payload


def guard_local() -> None:
    if "127.0.0.1:8001" not in API and "localhost:8001" not in API:
        raise SystemExit("Demo setup only talks to the isolated local API on port 8001.")
    if "55432" not in DSN or "cyber_escape" not in DSN:
        raise SystemExit("Demo setup only uses the isolated local Postgres database.")
    health = require("/api/health")
    if health.get("database") != "connected":
        raise SystemExit("Local API is not connected to Postgres.")


def db():
    return psycopg.connect(DSN)


def teacher_session() -> str:
    status, payload = request("/api/teachers/login", "POST", {
        "email": TEACHER_EMAIL,
        "password": TEACHER_PASSWORD,
    })
    if status == 200:
        return payload["session_token"]
    created = require("/api/teachers/signup", "POST", {
        "email": TEACHER_EMAIL,
        "display_name": TEACHER_NAME,
        "password": TEACHER_PASSWORD,
    })
    return created["session_token"]


def demo_class(token: str) -> dict:
    classes = require("/api/teachers/classes", token=token)
    for row in classes:
        if row["title"] == CLASS_TITLE:
            return row
    return require("/api/teachers/classes", "POST", {"title": CLASS_TITLE}, token)


def lookup_player(nickname: str, play_mode: str) -> dict | None:
    with db() as conn:
        row = conn.execute(
            """
            select id, nickname, play_mode
            from public.players
            where nickname = %s and play_mode = %s
            order by id
            limit 1
            """,
            (nickname, play_mode),
        ).fetchone()
    if not row:
        return None
    return {"id": row[0], "nickname": row[1], "play_mode": row[2]}


def issue_session(player_id: int) -> str:
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
    from app.classroom_store import ClassroomStore
    from app.local_db import get_local_postgres

    os.environ["CYBER_ESCAPE_STORE"] = "postgres"
    os.environ["LOCAL_DATABASE_URL"] = DSN
    return ClassroomStore(get_local_postgres()).issue_player_session(player_id)


def class_player(classroom: dict, nickname: str) -> dict:
    existing = lookup_player(nickname, "class")
    if existing:
        with db() as conn:
            membership = conn.execute(
                "select class_id from public.class_memberships where player_id = %s",
                (existing["id"],),
            ).fetchone()
        if not membership or membership[0] != classroom["id"]:
            raise RuntimeError(f"{nickname} already exists outside {CLASS_TITLE}")
        return {"id": existing["id"], "session_token": issue_session(existing["id"]), "nickname": nickname}

    joined = require("/api/classes/join", "POST", {
        "class_code": classroom["join_code"],
        "nickname": nickname,
        "join_request_id": demo_uuid("join", nickname),
    })
    return {"id": joined["id"], "session_token": joined["session_token"], "nickname": nickname}


def solo_player(nickname: str) -> dict:
    existing = lookup_player(nickname, "solo")
    if existing:
        return {"id": existing["id"], "session_token": issue_session(existing["id"]), "nickname": nickname}
    created = require("/api/players", "POST", {"nickname": nickname})
    return {"id": created["id"], "session_token": created["session_token"], "nickname": nickname}


def start_mission(player: dict, mission_id: int) -> None:
    require(
        f"/api/players/{player['id']}/missions/{mission_id}/start",
        "POST",
        token=player["session_token"],
    )


def record_hints(player: dict, hints: dict[int, int]) -> None:
    for mission_id, count in hints.items():
        for index in range(count):
            require(
                f"/api/players/{player['id']}/safi/hint-requests",
                "POST",
                {
                    "mission_id": mission_id,
                    "request_id": demo_uuid("hint", player["nickname"], str(mission_id), str(index)),
                },
                token=player["session_token"],
            )


def attempt(player: dict, mission_id: int, stage: str, answers, key: str) -> dict:
    return require(
        f"/api/players/{player['id']}/missions/{mission_id}/attempts",
        "POST",
        {"stage": stage, "answers": answers, "request_id": demo_uuid("attempt", player["nickname"], key)},
        token=player["session_token"],
    )


def fail_then_pass(player: dict, mission_id: int, stage: str, wrong, right, fails: int) -> None:
    for index in range(fails):
        result = attempt(player, mission_id, stage, wrong, f"{mission_id}:{stage}:fail:{index}")
        if result["correct"]:
            raise RuntimeError(f"Expected a failed {stage} attempt")
    result = attempt(player, mission_id, stage, right, f"{mission_id}:{stage}:pass")
    if not result["correct"]:
        raise RuntimeError(f"Expected a correct {stage} attempt")


def complete_mission(player: dict, mission_id: int, fails: dict | None = None) -> None:
    fails = fails or {}
    start_mission(player, mission_id)
    progress = require(f"/api/players/{player['id']}/progress", token=player["session_token"])
    if mission_id in progress["completed_mission_ids"]:
        return

    if mission_id == 1:
        fail_then_pass(player, 1, "identity", ["name"], M1_OK, fails.get("identity", 0))
    elif mission_id == 2:
        fail_then_pass(player, 2, "detective", {**M2_DETECTIVE, "alex123": "weak"}, M2_DETECTIVE, fails.get("detective", 0))
        fail_then_pass(player, 2, "build", ["River"], M2_BUILD, fails.get("build", 0))
        fail_then_pass(
            player, 2, "secure",
            {"selected": ["change"], "transfer": "logout"},
            M2_SECURE,
            fails.get("secure", 0),
        )
    elif mission_id == 3:
        fail_then_pass(player, 3, "inspect", ["address"], M3_INSPECT, fails.get("inspect", 0))
        fail_then_pass(player, 3, "decision", "open", "profile", fails.get("decision", 0))
    elif mission_id == 4:
        session = require(
            f"/api/players/{player['id']}/missions/4/session",
            "POST",
            token=player["session_token"],
        )
        for round_id in ("phone", "school"):
            require(
                f"/api/players/{player['id']}/missions/4/rounds/{round_id}/resolve",
                "POST",
                {"session_id": session["session_id"], "outcome": "safe_reply"},
                token=player["session_token"],
            )
            session = require(
                f"/api/players/{player['id']}/missions/4/session",
                "POST",
                token=player["session_token"],
            )
    elif mission_id == 5:
        fail_then_pass(player, 5, "decision", "share_personal_info", "stop_report", fails.get("decision", 0))
    else:
        raise RuntimeError(f"Unknown mission {mission_id}")


def play_progress(player: dict, completed: list[int], started: int | None, fails: dict | None = None) -> None:
    fails = fails or {}
    for mission_id in completed:
        complete_mission(player, mission_id, fails.get(mission_id, {}))
    if started:
        start_mission(player, started)


def expected_dashboard() -> dict:
    return {
        "joined_students": 15,
        "started_students": 12,
        "finished_students": 4,
        "explicit_hint_requests": 23,
        "not_started": 3,
        "in_progress": 8,
        "completed": 4,
        "missions": {
            1: (12, 11, 2),
            2: (11, 9, 4),
            3: (9, 6, 9),
            4: (6, 5, 5),
            5: (5, 4, 3),
        },
    }


def verify(token: str, class_id: int) -> dict:
    dashboard = require(f"/api/teachers/classes/{class_id}/dashboard", token=token)
    expected = expected_dashboard()
    summary = dashboard["summary"]
    status = dashboard["status"]
    if summary["joined_students"] != expected["joined_students"]:
        raise RuntimeError(f"joined mismatch: {summary}")
    if summary["started_students"] != expected["started_students"]:
        raise RuntimeError(f"started mismatch: {summary}")
    if summary["finished_students"] != expected["finished_students"]:
        raise RuntimeError(f"finished mismatch: {summary}")
    if summary["explicit_hint_requests"] != expected["explicit_hint_requests"]:
        raise RuntimeError(f"hint mismatch: {summary}")
    if (status["not_started"], status["in_progress"], status["completed"]) != (3, 8, 4):
        raise RuntimeError(f"status mismatch: {status}")
    for mission in dashboard["missions"]:
        started, completed, hints = expected["missions"][mission["mission_id"]]
        if (mission["started"], mission["completed"], mission["hint_count"]) != (started, completed, hints):
            raise RuntimeError(f"mission mismatch: {mission}")
    if len(dashboard["students"]) != 15:
        raise RuntimeError("student row mismatch")

    leaderboard = require("/api/leaderboard?limit=20")
    names = [row["nickname"] for row in leaderboard]
    class_names = {student["nickname"] for student in CLASS_STUDENTS}
    leaked = [name for name in names if name in class_names]
    if leaked:
        raise RuntimeError(f"class players appeared on the public leaderboard: {leaked}")
    solo = {row["nickname"]: row for row in leaderboard if row["nickname"] in {p["nickname"] for p in SOLO_PLAYERS}}
    if set(solo) != {p["nickname"] for p in SOLO_PLAYERS}:
        raise RuntimeError(f"solo leaderboard mismatch: {leaderboard}")
    return {"dashboard": dashboard, "leaderboard": leaderboard, "solo": solo}


def main() -> None:
    guard_local()
    token = teacher_session()
    classroom = demo_class(token)

    for student in CLASS_STUDENTS:
        player = class_player(classroom, student["nickname"])
        play_progress(player, student["completed"], student["started"])
        record_hints(player, student["hints"])

    for solo in SOLO_PLAYERS:
        player = solo_player(solo["nickname"])
        play_progress(player, solo["completed"], None, solo["fails"])

    result = verify(token, classroom["id"])
    print(json.dumps({
        "class_id": classroom["id"],
        "class_title": classroom["title"],
        "join_code": classroom["join_code"],
        "summary": result["dashboard"]["summary"],
        "status": result["dashboard"]["status"],
        "missions": [
            {
                "mission_id": row["mission_id"],
                "started": row["started"],
                "completed": row["completed"],
                "hint_count": row["hint_count"],
            }
            for row in result["dashboard"]["missions"]
        ],
        "students": [row["nickname"] for row in result["dashboard"]["students"]],
        "solo_scores": [
            {
                "nickname": row["nickname"],
                "total_score": row["total_score"],
                "completed_mission_count": row["completed_mission_count"],
            }
            for row in result["leaderboard"]
            if row["nickname"] in {player["nickname"] for player in SOLO_PLAYERS}
        ],
        "leaderboard": result["leaderboard"],
    }, indent=2))


if __name__ == "__main__":
    try:
        main()
    except URLError as error:
        raise SystemExit(f"Local API is not reachable: {error}") from error
