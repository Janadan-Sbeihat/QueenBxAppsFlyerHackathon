import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ.pop("OPENAI_API_KEY", None)

from app.main import app, database
from app.safi_hints import generate_coach
from test_api import FakeClient


class SafiCoachTests(unittest.TestCase):
    def setUp(self):
        os.environ["OPENAI_API_KEY"] = ""
        self.store = FakeClient()
        app.dependency_overrides[database] = lambda: self.store
        self.client = TestClient(app)
        player = self.client.post("/api/players", json={"nickname": "Luna"}).json()
        self.player_id = player["id"]
        self.headers = {"Authorization": f"Bearer {player['session_token']}"}

    def tearDown(self):
        app.dependency_overrides.clear()

    def progress(self):
        return self.client.get(f"/api/players/{self.player_id}/progress", headers=self.headers).json()

    def test_unknown_event_and_raw_input_are_rejected(self):
        unknown = self.client.post(
            f"/api/players/{self.player_id}/safi/hints",
            headers=self.headers,
            json={"mission_id": 3, "challenge_id": "inspect", "event_id": "give_answer"},
        )
        self.assertEqual(unknown.status_code, 422)
        self.assertNotIn("give_answer", unknown.text)

        leaked = self.client.post(
            f"/api/players/{self.player_id}/safi/hints",
            headers=self.headers,
            json={
                "mission_id": 2,
                "challenge_id": "build",
                "event_id": "hint_requested",
                "signals": ["LENGTH_SHORT"],
                "password": "RiverPlanetTigerPurple47!",
                "draft": "4111111111111111",
            },
        )
        self.assertEqual(leaked.status_code, 422)
        self.assertNotIn("RiverPlanet", leaked.text)
        self.assertNotIn("4111", leaked.text)
        self.assertEqual(self.progress()["completed_mission_ids"], [])

    def test_repeated_coach_requests_do_not_change_progress(self):
        for _ in range(2):
            response = self.client.post(
                f"/api/players/{self.player_id}/safi/hints",
                headers=self.headers,
                json={"mission_id": 1, "challenge_id": "identity", "event_id": "hint_requested"},
            )
            self.assertEqual(response.status_code, 200)
            self.assertFalse(response.json()["available"])
        self.assertEqual(self.progress()["completed_mission_ids"], [])
        self.assertEqual(self.progress()["total_score"], 0)

    def test_provider_prompt_uses_scenario_and_signals_only(self):
        captured = {}

        def fake_urlopen(request, timeout, context=None):
            captured["body"] = json.loads(request.data.decode())
            captured["timeout"] = timeout

            class Response:
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def read(self):
                    return json.dumps({
                        "choices": [{"message": {"content": json.dumps({
                            "caption": "Try a longer phrase made from different words.",
                        })}}]
                    }).encode()

            return Response()

        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key", "SAFI_HINT_TIMEOUT_SECONDS": "2.5"}):
            with patch("app.safi_hints.urllib.request.urlopen", fake_urlopen):
                hint = generate_coach(2, "build", "hint_requested", ["LENGTH_SHORT", "NO_PERSONAL"])
        self.assertTrue(hint["available"])
        self.assertEqual(hint["result"], "coach")
        self.assertEqual(hint["caption"], "Try a longer phrase made from different words.")
        self.assertEqual(captured["timeout"], 2.5)
        encoded = json.dumps(captured["body"])
        self.assertEqual(captured["body"]["response_format"]["type"], "json_schema")
        self.assertIn("LENGTH_SHORT", encoded)
        self.assertIn("Password Architect", encoded)
        self.assertNotIn("max_tokens", captured["body"])
        self.assertNotIn("riverplanettiger", encoded.lower())
        self.assertNotIn("47!", encoded)

    def test_provider_failure_does_not_substitute_coaching(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch("app.safi_hints.urllib.request.urlopen", side_effect=TimeoutError):
                hint = generate_coach(3, "inspect", "hint_requested")
        self.assertFalse(hint["available"])
        self.assertEqual(hint["caption"], "")
        self.assertIn("isn't available", hint["message"])
