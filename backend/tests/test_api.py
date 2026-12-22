from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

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
                self.client.next_player_id += 1
            if self.table_name == "mission_sessions":
                row.setdefault("id", self.client.next_session_id)
                self.client.next_session_id += 1
            if self.table_name == "mission_results":
                row.setdefault("score", 0)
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
    def __init__(self, client, args):
        self.client = client
        self.args = args

    def execute(self):
        player_id = self.args["p_player_id"]
        mission_id = self.args["p_mission_id"]
        stage = self.args["p_stage_key"]
        correct = self.args["p_correct"]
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
            stage_score = max(55, 100 - 15 * previous_attempts) if correct and mission_id in (1, 2) else 0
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
        return Result({
            "correct": correct,
            "attempts": attempts,
            "mission_completed": mission["completed"],
            "stage_score": stage_score,
            "mission_score": mission["score"],
            "total_score": sum(row["score"] for row in completed_rows),
            "completed_mission_ids": sorted(row["mission_id"] for row in completed_rows),
            "mission_scores": {row["mission_id"]: row["score"] for row in completed_rows},
        })


class FakeClient:
    def __init__(self):
        self.tables = {
            "players": [],
            "player_sessions": [],
            "mission_results": [],
            "mission_stage_results": [],
            "mission_sessions": [],
        }
        self.next_player_id = 1
        self.next_session_id = 1

    def table(self, name):
        return Query(self, name)

    def rpc(self, name, args):
        if name == "record_mission_attempt":
            return LegacyAttemptRpc(self, args)
        return Rpc(self, args)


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
    wrong = test_client.post(url, headers=headers, json={"stage": "identity", "answers": ["name"]})
    assert wrong.status_code == 200
    assert wrong.json()["correct"] is False
    right = test_client.post(url, headers=headers, json={
        "stage": "identity",
        "answers": ["name", "school", "address", "routine", "photo"],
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
        json={"stage": "identity", "answers": [], "correct": True, "score": 9999},
    )
    assert response.status_code == 422


def test_mission_4_is_unavailable_and_mission_2_requires_mission_1(api):
    test_client, _ = api
    player = create_player(test_client)
    headers = {"Authorization": f"Bearer {player['session_token']}"}
    unavailable = test_client.post(
        f"/api/players/{player['id']}/missions/4/attempts",
        headers=headers,
        json={"stage": "decision", "answers": "profile"},
    )
    assert unavailable.status_code == 404
    out_of_order = test_client.post(
        f"/api/players/{player['id']}/missions/2/attempts",
        headers=headers,
        json={
            "stage": "detective",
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


def test_legacy_boolean_completion_endpoint_is_disabled(api):
    test_client, _ = api
    player = create_player(test_client)
    response = test_client.post(
        f"/api/players/{player['id']}/missions/1",
        headers={"Authorization": f"Bearer {player['session_token']}"},
        json={"correct": True},
    )
    assert response.status_code == 410
