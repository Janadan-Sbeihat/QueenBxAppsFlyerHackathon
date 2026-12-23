from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from postgrest.exceptions import APIError

from app.main import app, database


class Result:
    def __init__(self, data):
        self.data = data


class Query:
    def __init__(self, client, table):
        self.client = client
        self.table_name = table
        self.operation = "select"
        self.payload = None
        self.filters = []
        self.maximum = None
        self.order_key = None

    def select(self, _columns):
        self.operation = "select"
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.operation = "update"
        self.payload = payload
        return self

    def eq(self, key, value):
        self.filters.append((key, value))
        return self

    def limit(self, value):
        self.maximum = value
        return self

    def order(self, key):
        self.order_key = key
        return self

    def execute(self):
        rows = self.client.tables.setdefault(self.table_name, [])
        if self.operation == "insert":
            row = dict(self.payload)
            if self.table_name == "players":
                row.update(id=self.client.next_player_id, created_at=datetime.now(timezone.utc))
                row.setdefault("play_mode", "solo")
                self.client.next_player_id += 1
            if self.table_name == "mission_sessions":
                row.setdefault("id", self.client.next_session_id)
                self.client.next_session_id += 1
            if self.table_name == "mission_results":
                row.setdefault("score", 0)
            if self.table_name in {"teachers", "classes", "class_memberships"}:
                row.setdefault("id", self.client.next_row_id)
                self.client.next_row_id += 1
                row.setdefault("created_at", datetime.now(timezone.utc))
            if self.table_name == "classes":
                row.setdefault("join_code_active", True)
            if self.table_name == "teachers" and any(item.get("email") == row.get("email") for item in rows):
                raise APIError({"message": "duplicate email", "code": "23505", "hint": None, "details": None})
            if self.table_name == "classes" and any(item.get("join_code") == row.get("join_code") for item in rows):
                raise APIError({"message": "duplicate join_code", "code": "23505", "hint": None, "details": None})
            if self.table_name == "class_memberships" and any(item.get("player_id") == row.get("player_id") for item in rows):
                raise APIError({"message": "duplicate membership", "code": "23505", "hint": None, "details": None})
            if self.table_name == "mission_starts" and any(
                item.get("player_id") == row.get("player_id") and item.get("mission_id") == row.get("mission_id")
                for item in rows
            ):
                raise APIError({"message": "duplicate start", "code": "23505", "hint": None, "details": None})
            if self.table_name == "safi_hint_requests" and any(
                item.get("player_id") == row.get("player_id") and item.get("request_id") == row.get("request_id")
                for item in rows
            ):
                raise APIError({"message": "duplicate hint", "code": "23505", "hint": None, "details": None})
            if self.table_name == "class_join_requests" and any(item.get("request_id") == row.get("request_id") for item in rows):
                raise APIError({"message": "duplicate join request", "code": "23505", "hint": None, "details": None})
            rows.append(row)
            return Result([row])

        matches = [row for row in rows if all(row.get(key) == value for key, value in self.filters)]
        if self.operation == "update":
            for row in matches:
                row.update(self.payload)
            return Result(matches)
        if self.order_key:
            matches.sort(key=lambda row: row.get(self.order_key))
        if self.maximum is not None:
            matches = matches[:self.maximum]
        return Result(matches)


class LegacyAttemptRpc:
    def __init__(self, client, args):
        self.client = client
        self.args = args

    def execute(self):
        player_id = self.args["p_player_id"]
        mission_id = self.args["p_mission_id"]
        correct = self.args["p_correct"]
        missions = self.client.tables.setdefault("mission_results", [])
        mission_row = next((row for row in missions if (
            row["player_id"], row["mission_id"]
        ) == (player_id, mission_id)), None)
        if mission_row:
            mission_row["attempts"] += 1
            mission_row["completed"] = mission_row["completed"] or correct
            mission_row.setdefault("score", 0)
        else:
            mission_row = {
                "player_id": player_id,
                "mission_id": mission_id,
                "attempts": 1,
                "completed": correct,
                "score": 0,
            }
            missions.append(mission_row)
        return Result(mission_row)


class Rpc:
    def __init__(self, client, name, args):
        self.client = client
        self.name = name
        self.args = args

    def execute(self):
        if self.name == "get_player_leaderboard":
            totals = []
            for player in self.client.tables["players"]:
                if player.get("play_mode", "solo") != "solo":
                    continue
                missions = [row for row in self.client.tables["mission_results"]
                            if row["player_id"] == player["id"] and row["completed"]]
                totals.append({"nickname": player["nickname"], "total_score": sum(r["score"] for r in missions),
                               "completed_mission_count": len(missions)})
            totals.sort(key=lambda row: (-row["total_score"], row["nickname"]))
            previous, rank = None, 0
            for index, row in enumerate(totals, 1):
                if row["total_score"] != previous:
                    rank = index
                row["rank"] = rank
                previous = row["total_score"]
            return Result(totals[:self.args["p_limit"]])

        player_id = self.args["p_player_id"]
        mission_id = self.args["p_mission_id"]
        stage = self.args["p_stage_key"]
        correct = self.args["p_correct"]
        request_id = self.args["p_request_id"]
        receipts = self.client.tables.setdefault("mission_attempt_requests", {})
        receipt_key = (player_id, request_id)
        if receipt_key in receipts:
            cached_mission, cached_stage, response = receipts[receipt_key]
            assert (cached_mission, cached_stage) == (mission_id, stage)
            return Result(response)
        stage_rows = self.client.tables.setdefault("mission_stage_results", [])
        stage_row = next((row for row in stage_rows if (
            row["player_id"], row["mission_id"], row["stage_key"]
        ) == (player_id, mission_id, stage)), None)
        if stage_row and stage_row["completed"]:
            correct = True
            stage_score = stage_row["score"]
            attempts = stage_row["attempts"]
        else:
            previous_attempts = stage_row["attempts"] if stage_row else 0
            attempts = previous_attempts + 1
            stage_score = max(55, 100 - 15 * previous_attempts) if correct else 0
            if stage_row:
                stage_row.update(attempts=attempts, completed=correct, score=stage_score)
            else:
                stage_rows.append({
                    "player_id": player_id,
                    "mission_id": mission_id,
                    "stage_key": stage,
                    "attempts": attempts,
                    "completed": correct,
                    "score": stage_score,
                })

            final_stages = {1: "identity", 2: "secure", 3: "decision", 5: "decision"}
            mission_done = correct and stage == final_stages[mission_id]
            missions = self.client.tables.setdefault("mission_results", [])
            mission_row = next((row for row in missions if (
                row["player_id"], row["mission_id"]
            ) == (player_id, mission_id)), None)
            if mission_row:
                mission_row["attempts"] += 1
                mission_row["completed"] = mission_row["completed"] or mission_done
                mission_row["score"] += stage_score
            else:
                mission_row = {
                    "player_id": player_id,
                    "mission_id": mission_id,
                    "attempts": 1,
                    "completed": mission_done,
                    "score": stage_score,
                }
                missions.append(mission_row)

        mission_rows = self.client.tables.setdefault("mission_results", [])
        mission = next(row for row in mission_rows if row["player_id"] == player_id and row["mission_id"] == mission_id)
        completed_rows = [row for row in mission_rows if row["player_id"] == player_id and row["completed"]]
        response = {
            "correct": correct,
            "attempts": attempts,
            "mission_completed": mission["completed"],
            "stage_score": stage_score,
            "mission_score": mission["score"],
            "total_score": sum(row["score"] for row in completed_rows),
            "completed_mission_ids": sorted(row["mission_id"] for row in completed_rows),
            "mission_scores": {row["mission_id"]: row["score"] for row in completed_rows},
        }
        receipts[receipt_key] = (mission_id, stage, response)
        return Result(response)


class CompleteMission4Rpc:
    def __init__(self, client, args):
        self.client = client
        self.args = args

    def execute(self):
        player_id = self.args["p_player_id"]
        sessions = [
            row for row in self.client.tables.get("mission_sessions", [])
            if row["player_id"] == player_id and row["mission_id"] == 4
        ]
        session = sessions[0] if sessions else None
        if (
            not session
            or not session.get("phone_resolved")
            or not session.get("school_resolved")
            or not session.get("completed")
            or session.get("current_round") != "done"
        ):
            raise AssertionError("Finish both Social Hub rounds first")
        missions = self.client.tables.setdefault("mission_results", [])
        mission_row = next((row for row in missions if (
            row["player_id"], row["mission_id"]
        ) == (player_id, 4)), None)
        if mission_row:
            if not mission_row.get("completed"):
                mission_row["attempts"] = (mission_row.get("attempts") or 0) + 1
            mission_row["completed"] = True
            if not mission_row.get("score"):
                mission_row["score"] = 200
        else:
            mission_row = {
                "player_id": player_id,
                "mission_id": 4,
                "attempts": 1,
                "completed": True,
                "score": 200,
            }
            missions.append(mission_row)
        completed_rows = [row for row in missions if row["player_id"] == player_id and row["completed"]]
        return Result({
            "mission_completed": True,
            "mission_score": mission_row["score"],
            "total_score": sum(row["score"] for row in completed_rows),
            "completed_mission_ids": sorted(row["mission_id"] for row in completed_rows),
            "mission_scores": {row["mission_id"]: row["score"] for row in completed_rows},
        })


class RateLimitRpc:
    """Mirrors hit_rate_limits: one shared window per bucket, first exceeded bucket wins."""

    def __init__(self, client, args):
        self.client = client
        self.args = args

    def execute(self):
        if self.client.missing_rate_limits:
            raise APIError({
                "message": "Could not find the function public.hit_rate_limits",
                "code": "PGRST202",
                "hint": None,
                "details": None,
            })
        blocked = None
        for bucket, limit in zip(self.args["p_buckets"], self.args["p_limits"]):
            hits = self.client.rate_limit_hits.get(bucket, 0) + 1
            self.client.rate_limit_hits[bucket] = hits
            if hits > limit and blocked is None:
                blocked = bucket
        return Result(blocked)


class FakeClient:
    def __init__(self):
        self.tables = {
            "players": [],
            "player_sessions": [],
            "mission_results": [],
            "mission_stage_results": [],
            "mission_sessions": [],
            "teachers": [],
            "teacher_sessions": [],
            "classes": [],
            "class_memberships": [],
            "class_join_requests": [],
            "mission_starts": [],
            "safi_hint_requests": [],
        }
        self.next_player_id = 1
        self.next_session_id = 1
        self.next_row_id = 1
        self.missing_complete_mission_4 = False
        self.rate_limit_hits = {}
        self.missing_rate_limits = False

    def table(self, name):
        return Query(self, name)

    def rpc(self, name, args):
        if name == "hit_rate_limits":
            return RateLimitRpc(self, args)
        if name == "record_mission_attempt":
            return LegacyAttemptRpc(self, args)
        if name == "complete_mission_4":
            if self.missing_complete_mission_4:
                raise APIError({
                    "message": "Could not find the function public.complete_mission_4",
                    "code": "PGRST202",
                    "hint": None,
                    "details": None,
                })
            return CompleteMission4Rpc(self, args)
        return Rpc(self, name, args)


@pytest.fixture
def api():
    client = FakeClient()
    app.dependency_overrides[database] = lambda: client
    with TestClient(app) as test_client:
        yield test_client, client
    app.dependency_overrides.clear()


def create_player(api):
    response = api.post("/api/players", json={"nickname": "Luna"})
    assert response.status_code == 201
    return response.json()


def test_player_create_returns_random_token_but_stores_only_its_hash(api):
    test_client, client = api
    player = create_player(test_client)
    assert len(player["session_token"]) >= 40
    assert client.tables["player_sessions"][0]["token_hash"] != player["session_token"]
    assert len(client.tables["player_sessions"][0]["token_hash"]) == 64


def test_progress_requires_the_player_bearer_token(api):
    test_client, _ = api
    player = create_player(test_client)
    assert test_client.get(f"/api/players/{player['id']}/progress").status_code == 401
    response = test_client.get(
        f"/api/players/{player['id']}/progress",
        headers={"Authorization": f"Bearer {player['session_token']}"},
    )
    assert response.status_code == 200
    assert response.json() == {"completed_mission_ids": [], "mission_scores": {}, "total_score": 0}


def test_server_evaluates_answers_and_awards_score_from_server_attempt_count(api):
    test_client, _ = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}
    url = f"/api/players/{player['id']}/missions/1/attempts"
    wrong_id = str(uuid4())
    right_id = str(uuid4())
    wrong = test_client.post(url, headers=headers, json={"stage": "identity", "answers": ["name"], "request_id": wrong_id})
    assert wrong.status_code == 200
    assert wrong.json()["correct"] is False
    right = test_client.post(url, headers=headers, json={
        "stage": "identity",
        "answers": ["name", "school", "address", "routine", "photo"],
        "request_id": right_id,
    })
    assert right.status_code == 200
    assert right.json()["mission_completed"] is True
    assert right.json()["stage_score"] == 85
    progress = test_client.get(
        f"/api/players/{player['id']}/progress",
        headers=headers,
    )
    assert progress.status_code == 200
    assert progress.json() == {
        "completed_mission_ids": [1],
        "mission_scores": {"1": 85},
        "total_score": 85,
    }


def test_client_cannot_send_a_correct_claim_or_score(api):
    test_client, _ = api
    player = create_player(test_client)
    response = test_client.post(
        f"/api/players/{player['id']}/missions/1/attempts",
        headers={"Authorization": f"Bearer {player['session_token']}"},
        json={"stage": "identity", "answers": [], "request_id": str(uuid4()), "correct": True, "score": 9999},
    )
    assert response.status_code == 422


def test_mission_4_is_unavailable_and_mission_2_requires_mission_1(api):
    test_client, _ = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}
    unavailable = test_client.post(
        f"/api/players/{player['id']}/missions/4/attempts",
        headers=headers,
        json={"stage": "decision", "answers": "profile", "request_id": str(uuid4())},
    )
    assert unavailable.status_code == 404
    out_of_order = test_client.post(
        f"/api/players/{player['id']}/missions/2/attempts",
        headers=headers,
        json={
            "stage": "detective",
            "request_id": str(uuid4()),
            "answers": {
                "alex123": "risky",
                "12345678": "weak",
                "password2026": "weak",
                "MyDog2020": "risky",
                "Blue!River#Moon47": "stronger",
                "Sun-Coffee-Planet-82": "stronger",
            },
        },
    )
    assert out_of_order.status_code == 409


def test_mission_3_requires_both_mission_1_and_2(api):
    test_client, client = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}
    url = f"/api/players/{player['id']}/missions/3/attempts"
    payload = {"stage": "inspect", "answers": ["address", "signin"], "request_id": str(uuid4())}
    assert test_client.post(url, headers=headers, json=payload).status_code == 409
    client.tables["mission_results"].append({"player_id": player["id"], "mission_id": 1, "completed": True, "score": 100})
    assert test_client.post(url, headers=headers, json={**payload, "request_id": str(uuid4())}).status_code == 409
    client.tables["mission_results"].append({"player_id": player["id"], "mission_id": 2, "completed": True, "score": 300})
    assert test_client.post(url, headers=headers, json={**payload, "request_id": str(uuid4())}).status_code == 200


def test_legacy_boolean_completion_endpoint_is_disabled(api):
    test_client, _ = api
    player = create_player(test_client)
    response = test_client.post(
        f"/api/players/{player['id']}/missions/1",
        headers={"Authorization": f"Bearer {player['session_token']}"},
        json={"correct": True},
    )
    assert response.status_code == 410


def test_mission_3_and_5_award_points_and_persist_them(api):
    test_client, client = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}

    def submit(mission, stage, answers, request_id=None):
        return test_client.post(
            f"/api/players/{player['id']}/missions/{mission}/attempts",
            headers=headers,
            json={"stage": stage, "answers": answers, "request_id": request_id or str(uuid4())},
        )

    assert submit(1, "identity", ["name", "school", "address", "routine", "photo"]).json()["mission_score"] == 100
    assert submit(2, "detective", {"alex123": "risky", "12345678": "weak", "password2026": "weak", "MyDog2020": "risky", "Blue!River#Moon47": "stronger", "Sun-Coffee-Planet-82": "stronger"}).status_code == 200
    assert submit(2, "build", ["River", "Planet", "Tiger", "Purple", "47", "!"]).status_code == 200
    m2 = submit(2, "secure", {"selected": ["change", "two-factor", "sessions", "logout", "recovery"], "transfer": "logout"})
    assert m2.json()["mission_score"] == 300
    wrong = submit(3, "inspect", ["address"])
    assert wrong.json()["stage_score"] == 0
    inspected = submit(3, "inspect", ["address", "signin"])
    assert inspected.json()["stage_score"] == 85
    decision = submit(3, "decision", "profile")
    assert decision.json()["mission_completed"] is True
    assert decision.json()["mission_score"] == 185
    blocked = submit(5, "decision", "stop_report")
    assert blocked.status_code == 409
    client.tables["mission_results"].append({
        "player_id": player["id"], "mission_id": 4, "completed": True, "score": 0, "attempts": 1,
    })
    assert submit(5, "decision", "share_personal_info").json()["stage_score"] == 0
    final = submit(5, "decision", "stop_report")
    assert final.json()["mission_score"] == 85
    assert final.json()["total_score"] == 670
    progress = test_client.get(f"/api/players/{player['id']}/progress", headers=headers).json()
    assert progress["mission_scores"] == {"1": 100, "2": 300, "3": 185, "4": 0, "5": 85}
    assert len(client.tables["mission_stage_results"]) == 7


def test_request_id_retry_is_idempotent_and_new_request_after_lost_response_is_counted_once(api):
    test_client, _ = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}
    url = f"/api/players/{player['id']}/missions/1/attempts"
    request_id = str(uuid4())
    payload = {"stage": "identity", "answers": ["name"], "request_id": request_id}
    first = test_client.post(url, headers=headers, json=payload).json()
    retry = test_client.post(url, headers=headers, json=payload).json()
    assert first == retry
    assert retry["attempts"] == 1
    successful = test_client.post(url, headers=headers, json={
        "stage": "identity", "answers": ["name", "school", "address", "routine", "photo"], "request_id": str(uuid4()),
    }).json()
    assert successful["attempts"] == 2
    assert successful["stage_score"] == 85
    replay = test_client.post(url, headers=headers, json={
        "stage": "identity", "answers": ["name"], "request_id": str(uuid4()),
    }).json()
    assert replay["attempts"] == 2
    assert replay["stage_score"] == 85


def test_leaderboard_ties_use_shared_rank_and_never_expose_player_ids(api):
    test_client, client = api
    first = create_player(test_client)
    second_response = test_client.post("/api/players", json={"nickname": "Ari"})
    third_response = test_client.post("/api/players", json={"nickname": "Noa"})
    second, third = second_response.json(), third_response.json()
    client.tables["mission_results"].extend([
        {"player_id": first["id"], "mission_id": 1, "completed": True, "score": 100},
        {"player_id": second["id"], "mission_id": 1, "completed": True, "score": 100},
        {"player_id": third["id"], "mission_id": 1, "completed": True, "score": 85},
    ])
    response = test_client.get("/api/leaderboard?limit=3")
    assert response.status_code == 200
    rows = response.json()
    assert [row["rank"] for row in rows] == [1, 1, 3]
    assert [row["nickname"] for row in rows] == ["Ari", "Luna", "Noa"]
    assert all("id" not in row and "player_id" not in row for row in rows)
