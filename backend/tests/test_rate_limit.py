import pytest
from fastapi.testclient import TestClient

from app import main, rate_limit
from app.main import app, database
from app.rate_limit import Limit
from test_api import FakeClient

COACH_EVENT = {"mission_id": 1, "challenge_id": "identity", "event_id": "hint_requested"}


@pytest.fixture
def api(monkeypatch):
    store = FakeClient()
    app.dependency_overrides[database] = lambda: store
    # Never call OpenAI from tests.
    monkeypatch.setattr(main, "generate_coach", lambda *args: {
        "available": True, "result": "coach", "caption": "Look closely!", "suggested_reply": "", "message": "",
    })
    with TestClient(app) as client:
        yield client, store
    app.dependency_overrides.clear()


def new_player(client):
    player = client.post("/api/players", json={"nickname": "Luna"}).json()
    return player["id"], {"Authorization": f"Bearer {player['session_token']}"}


def ask_safi(client, player_id, headers):
    return client.post(f"/api/players/{player_id}/safi/hints", headers=headers, json=COACH_EVENT)


def test_player_creation_is_limited_per_ip(api, monkeypatch):
    client, _store = api
    monkeypatch.setattr(rate_limit, "PLAYER_CREATION", (Limit("ip", 2, 600),))

    for _ in range(2):
        assert client.post("/api/players", json={"nickname": "Luna"}).status_code == 201
    blocked = client.post("/api/players", json={"nickname": "Luna"})

    assert blocked.status_code == 429
    assert blocked.json()["detail"] == rate_limit.PLAYER_CREATION_MESSAGE
    assert 1 <= int(blocked.headers["Retry-After"]) <= 600


def test_safi_hints_are_limited_per_player(api, monkeypatch):
    client, _store = api
    monkeypatch.setattr(rate_limit, "SAFI_HINTS", (Limit("player", 2, 300),))
    luna_id, luna = new_player(client)
    neo_id, neo = new_player(client)

    assert [ask_safi(client, luna_id, luna).status_code for _ in range(3)] == [200, 200, 429]
    # Another player keeps their own budget.
    assert ask_safi(client, neo_id, neo).status_code == 200


def test_both_hint_endpoints_share_one_budget(api, monkeypatch):
    client, _store = api
    monkeypatch.setattr(rate_limit, "SAFI_HINTS", (Limit("player", 1, 300),))
    player_id, headers = new_player(client)

    assert ask_safi(client, player_id, headers).status_code == 200
    mission4 = client.post(
        f"/api/players/{player_id}/missions/4/hints",
        headers=headers,
        json={"session_id": 1, "round_id": "phone", "context_id": "riley_asked_phone", "summary": "REFUSAL"},
    )
    assert mission4.status_code == 429


def test_forged_requests_do_not_use_up_a_players_hints(api, monkeypatch):
    client, store = api
    monkeypatch.setattr(rate_limit, "SAFI_HINTS", (Limit("player", 1, 300),))
    player_id, headers = new_player(client)

    for _ in range(5):
        forged = ask_safi(client, player_id, {"Authorization": "Bearer not-the-real-token"})
        assert forged.status_code == 401
    assert ask_safi(client, player_id, headers).status_code == 200
    assert store.rate_limit_hits[f"safi:player:{player_id}"] == 1


def test_ip_is_hashed_before_it_is_stored(api):
    client, store = api
    client.post("/api/players", json={"nickname": "Luna"})

    ip_buckets = [key for key in store.rate_limit_hits if key.startswith("players:ip:")]
    assert len(ip_buckets) == 1
    assert "testclient" not in ip_buckets[0]


def test_game_keeps_working_if_the_limiter_is_missing(api):
    client, store = api
    store.missing_rate_limits = True

    player_id, headers = new_player(client)
    assert player_id
    assert ask_safi(client, player_id, headers).status_code == 200
