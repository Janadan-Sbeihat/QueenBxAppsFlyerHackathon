from uuid import uuid4

from fastapi.testclient import TestClient

from app.dashboard import build_dashboard
from app.main import app, database
from test_api import FakeClient, create_player


def setup_api():
    client = FakeClient()
    app.dependency_overrides[database] = lambda: client
    return TestClient(app), client


def teardown_api():
    app.dependency_overrides.clear()


def signup(api, email, name="Teacher"):
    response = api.post("/api/teachers/signup", json={
        "email": email,
        "display_name": name,
        "password": "classroom-pass",
    })
    assert response.status_code == 201, response.text
    return response.json()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_teacher_signup_login_and_class_code_cannot_open_dashboard():
    api, _store = setup_api()
    try:
        teacher = signup(api, "ada@school.test", "Ada")
        created = api.post("/api/teachers/classes", headers=auth(teacher["session_token"]), json={"title": "Period 3"})
        assert created.status_code == 201
        classroom = created.json()
        assert len(classroom["join_code"]) == 6

        denied = api.get(f"/api/teachers/classes/{classroom['id']}/dashboard")
        assert denied.status_code == 401

        code_as_token = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(classroom["join_code"]),
        )
        assert code_as_token.status_code == 401

        login = api.post("/api/teachers/login", json={"email": "Ada@school.test", "password": "classroom-pass"})
        assert login.status_code == 200
        dashboard = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(login.json()["session_token"]),
        )
        assert dashboard.status_code == 200
        assert dashboard.json()["summary"]["joined_students"] == 0
    finally:
        teardown_api()


def test_join_retries_do_not_duplicate_membership_and_nickname_cannot_take_over():
    api, store = setup_api()
    try:
        teacher = signup(api, "join@school.test")
        classroom = api.post(
            "/api/teachers/classes",
            headers=auth(teacher["session_token"]),
            json={"title": "Lab"},
        ).json()
        request_id = str(uuid4())
        payload = {
            "class_code": f"  {classroom['join_code'].lower()}  ",
            "nickname": "Luna",
            "join_request_id": request_id,
        }
        first = api.post("/api/classes/join", json=payload)
        assert first.status_code == 201, first.text
        retry = api.post("/api/classes/join", json=payload)
        assert retry.status_code == 201
        assert retry.json()["id"] == first.json()["id"]
        assert len(store.tables["class_memberships"]) == 1
        assert len([row for row in store.tables["players"] if row.get("play_mode") == "class"]) == 1

        takeover = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "Luna",
            "join_request_id": str(uuid4()),
        })
        assert takeover.status_code == 409

        restored = api.post(
            "/api/classes/join",
            headers=auth(first.json()["session_token"]),
            json={
                "class_code": classroom["join_code"],
                "nickname": "Luna",
                "join_request_id": str(uuid4()),
                "player_id": first.json()["id"],
            },
        )
        assert restored.status_code == 201
        assert restored.json()["id"] == first.json()["id"]
        assert restored.json()["completed_mission_ids"] == []
    finally:
        teardown_api()


def test_existing_solo_progress_is_not_counted_as_class_activity():
    api, store = setup_api()
    try:
        solo = create_player(api)
        headers = auth(solo["session_token"])
        complete = api.post(
            f"/api/players/{solo['id']}/missions/1/attempts",
            headers=headers,
            json={
                "stage": "identity",
                "answers": ["name", "school", "address", "routine", "photo"],
                "request_id": str(uuid4()),
            },
        )
        assert complete.status_code == 200

        teacher = signup(api, "solo@school.test")
        classroom = api.post(
            "/api/teachers/classes",
            headers=auth(teacher["session_token"]),
            json={"title": "Solo join"},
        ).json()
        joined = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "Luna",
            "join_request_id": str(uuid4()),
        })
        assert joined.status_code == 201
        assert joined.json()["id"] != solo["id"]
        assert joined.json()["completed_mission_ids"] == []

        dashboard = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(teacher["session_token"]),
        ).json()
        assert dashboard["summary"]["joined_students"] == 1
        assert dashboard["summary"]["started_students"] == 0
        assert dashboard["students"][0]["status"] == "not_started"

        solo_progress = api.get(f"/api/players/{solo['id']}/progress", headers=headers).json()
        assert solo_progress["completed_mission_ids"] == [1]
        assert store.tables["players"][0]["play_mode"] == "solo"
    finally:
        teardown_api()


def test_teacher_cannot_read_another_teachers_class_or_student():
    api, _store = setup_api()
    try:
        teacher_a = signup(api, "a@school.test", "A")
        teacher_b = signup(api, "b@school.test", "B")
        class_a = api.post("/api/teachers/classes", headers=auth(teacher_a["session_token"]), json={"title": "A"}).json()
        class_b = api.post("/api/teachers/classes", headers=auth(teacher_b["session_token"]), json={"title": "B"}).json()
        student = api.post("/api/classes/join", json={
            "class_code": class_a["join_code"],
            "nickname": "Noa",
            "join_request_id": str(uuid4()),
        }).json()

        forbidden_dashboard = api.get(
            f"/api/teachers/classes/{class_a['id']}/dashboard",
            headers=auth(teacher_b["session_token"]),
        )
        assert forbidden_dashboard.status_code == 404
        forbidden_student = api.get(
            f"/api/teachers/classes/{class_a['id']}/students/{student['id']}",
            headers=auth(teacher_b["session_token"]),
        )
        assert forbidden_student.status_code == 404
        swapped = api.get(
            f"/api/teachers/classes/{class_b['id']}/students/{student['id']}",
            headers=auth(teacher_b["session_token"]),
        )
        assert swapped.status_code == 404
        rotate = api.post(
            f"/api/teachers/classes/{class_a['id']}/rotate-code",
            headers=auth(teacher_b["session_token"]),
        )
        assert rotate.status_code == 404
    finally:
        teardown_api()


def test_disabled_and_rotated_codes_and_existing_students_keep_progress():
    api, _store = setup_api()
    try:
        teacher = signup(api, "codes@school.test")
        classroom = api.post("/api/teachers/classes", headers=auth(teacher["session_token"]), json={"title": "Codes"}).json()
        student = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "Ari",
            "join_request_id": str(uuid4()),
        }).json()
        disabled = api.post(
            f"/api/teachers/classes/{classroom['id']}/disable-code",
            headers=auth(teacher["session_token"]),
        )
        assert disabled.status_code == 200
        blocked = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "New",
            "join_request_id": str(uuid4()),
        })
        assert blocked.status_code == 404
        progress = api.get(
            f"/api/players/{student['id']}/progress",
            headers=auth(student["session_token"]),
        )
        assert progress.status_code == 200

        api.post(f"/api/teachers/classes/{classroom['id']}/enable-code", headers=auth(teacher["session_token"]))
        rotated = api.post(
            f"/api/teachers/classes/{classroom['id']}/rotate-code",
            headers=auth(teacher["session_token"]),
        ).json()
        assert rotated["join_code"] != classroom["join_code"]
        old = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "OldCode",
            "join_request_id": str(uuid4()),
        })
        assert old.status_code == 404
        still_in = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(teacher["session_token"]),
        ).json()
        assert still_in["summary"]["joined_students"] == 1
        restored = api.post(
            "/api/classes/join",
            headers=auth(student["session_token"]),
            json={
                "class_code": rotated["join_code"],
                "nickname": "Ari",
                "join_request_id": str(uuid4()),
                "player_id": student["id"],
            },
        )
        assert restored.status_code == 201
        assert restored.json()["id"] == student["id"]
    finally:
        teardown_api()


def test_hint_requests_are_idempotent_and_automatic_coaching_is_not_counted():
    api, store = setup_api()
    try:
        teacher = signup(api, "hints@school.test")
        classroom = api.post("/api/teachers/classes", headers=auth(teacher["session_token"]), json={"title": "Hints"}).json()
        student = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "HintKid",
            "join_request_id": str(uuid4()),
        }).json()
        headers = auth(student["session_token"])
        request_id = str(uuid4())
        first = api.post(
            f"/api/players/{student['id']}/safi/hint-requests",
            headers=headers,
            json={"mission_id": 1, "request_id": request_id},
        )
        retry = api.post(
            f"/api/players/{student['id']}/safi/hint-requests",
            headers=headers,
            json={"mission_id": 1, "request_id": request_id},
        )
        second = api.post(
            f"/api/players/{student['id']}/safi/hint-requests",
            headers=headers,
            json={"mission_id": 1, "request_id": str(uuid4())},
        )
        coach = api.post(
            f"/api/players/{student['id']}/safi/hints",
            headers=headers,
            json={"mission_id": 1, "challenge_id": "identity", "event_id": "incorrect_choice"},
        )
        assert first.json()["counted"] is True
        assert retry.json()["counted"] is False
        assert second.json()["counted"] is True
        assert coach.status_code == 200
        dashboard = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(teacher["session_token"]),
        ).json()
        assert dashboard["summary"]["explicit_hint_requests"] == 2
        assert dashboard["students"][0]["hint_count"] == 2
        assert dashboard["missions"][0]["hint_count"] == 2
        dumped = str(dashboard)
        assert "incorrect_choice" not in dumped
        assert "caption" not in dumped
        assert "password" not in dumped
        assert len(store.tables["safi_hint_requests"]) == 2
    finally:
        teardown_api()


def test_mission_start_and_completion_update_dashboard_once():
    api, _store = setup_api()
    try:
        teacher = signup(api, "progress@school.test")
        classroom = api.post("/api/teachers/classes", headers=auth(teacher["session_token"]), json={"title": "Progress"}).json()
        student = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "Starter",
            "join_request_id": str(uuid4()),
        }).json()
        headers = auth(student["session_token"])
        start = api.post(f"/api/players/{student['id']}/missions/1/start", headers=headers)
        again = api.post(f"/api/players/{student['id']}/missions/1/start", headers=headers)
        assert start.json()["recorded"] is True
        assert again.json()["recorded"] is False
        locked = api.post(f"/api/players/{student['id']}/missions/2/start", headers=headers)
        assert locked.status_code == 409

        dashboard = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(teacher["session_token"]),
        ).json()
        assert dashboard["status"]["in_progress"] == 1
        assert dashboard["missions"][0]["started"] == 1
        assert dashboard["missions"][0]["started_not_completed"] == 1
        assert dashboard["support"]["missions"][0]["message"] == "1 of 1 students who started Mission 1 haven't finished."

        api.post(
            f"/api/players/{student['id']}/missions/1/attempts",
            headers=headers,
            json={
                "stage": "identity",
                "answers": ["name", "school", "address", "routine", "photo"],
                "request_id": str(uuid4()),
            },
        )
        dashboard = api.get(
            f"/api/teachers/classes/{classroom['id']}/dashboard",
            headers=auth(teacher["session_token"]),
        ).json()
        assert dashboard["missions"][0]["completed"] == 1
        assert dashboard["missions"][0]["started_not_completed"] == 0
        assert dashboard["students"][0]["completed_count"] == 1
        assert dashboard["students"][0]["next_mission"] == "Next: Mission 2"
    finally:
        teardown_api()


def test_class_players_stay_off_the_public_leaderboard():
    api, store = setup_api()
    try:
        solo = create_player(api)
        store.tables["mission_results"].append({
            "player_id": solo["id"], "mission_id": 1, "completed": True, "score": 100,
        })
        teacher = signup(api, "board@school.test")
        classroom = api.post("/api/teachers/classes", headers=auth(teacher["session_token"]), json={"title": "Board"}).json()
        student = api.post("/api/classes/join", json={
            "class_code": classroom["join_code"],
            "nickname": "ClassStar",
            "join_request_id": str(uuid4()),
        }).json()
        store.tables["mission_results"].append({
            "player_id": student["id"], "mission_id": 1, "completed": True, "score": 100,
        })
        rows = api.get("/api/leaderboard").json()
        nicknames = [row["nickname"] for row in rows]
        assert "Luna" in nicknames
        assert "ClassStar" not in nicknames
        assert all("class" not in row for row in rows)
    finally:
        teardown_api()


def test_dashboard_aggregation_handles_ties_and_empty_starts():
    empty = build_dashboard(
        {"id": 1, "title": "Empty", "join_code": "ABC234", "join_code_active": True},
        [],
        [],
        [],
        [],
    )
    assert empty["summary"]["joined_students"] == 0
    assert empty["support"]["available"] is False

    memberships = [
        {"player_id": 1, "nickname": "A"},
        {"player_id": 2, "nickname": "B"},
    ]
    starts = [
        {"player_id": 1, "mission_id": 1},
        {"player_id": 2, "mission_id": 1},
        {"player_id": 1, "mission_id": 2},
        {"player_id": 2, "mission_id": 2},
    ]
    results = [
        {"player_id": 1, "mission_id": 1, "completed": True, "score": 100},
        {"player_id": 2, "mission_id": 1, "completed": True, "score": 85},
    ]
    hints = [
        {"player_id": 1, "mission_id": 3, "request_id": "1"},
        {"player_id": 2, "mission_id": 4, "request_id": "2"},
    ]
    dashboard = build_dashboard(
        {"id": 1, "title": "Ties", "join_code": "ABC234", "join_code_active": True},
        memberships,
        results,
        starts,
        hints,
    )
    assert dashboard["status"] == {"denominator": 2, "not_started": 0, "in_progress": 2, "completed": 0}
    assert dashboard["support"]["tied"] is False
    assert dashboard["support"]["missions"][0]["mission_id"] == 2
    assert dashboard["hint_focus"]["tied"] is True
    assert {item["mission_id"] for item in dashboard["hint_focus"]["missions"]} == {3, 4}
