import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ.pop("OPENAI_API_KEY", None)

from app.main import app, get_repository
from app.repository import MemoryRepository
from app.safi_hints import build_prompt, generate_hint


class Mission4Tests(unittest.TestCase):
    def setUp(self):
        os.environ["OPENAI_API_KEY"] = ""
        self.repo = MemoryRepository()
        app.dependency_overrides[get_repository] = lambda: self.repo
        self.client = TestClient(app)
        player = self.client.post("/api/players", json={"nickname": "Luna"}).json()
        self.player_id = player["id"]
        for mission_id in (1, 2, 3):
            self.client.post(f"/api/players/{self.player_id}/missions/{mission_id}", json={"correct": True})

    def tearDown(self):
        app.dependency_overrides.clear()

    def start(self):
        response = self.client.post(f"/api/players/{self.player_id}/missions/4/session")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_mission_3_is_required(self):
        other = self.client.post("/api/players", json={"nickname": "Neo"}).json()
        response = self.client.post(f"/api/players/{other['id']}/missions/4/session")
        self.assertEqual(response.status_code, 403)

    def test_hint_does_not_complete_a_round(self):
        session = self.start()
        response = self.client.post(
            f"/api/players/{self.player_id}/missions/4/hints",
            json={
                "session_id": session["session_id"],
                "round_id": "phone",
                "context_id": "riley_asked_phone",
                "summary": "INTENT_TO_SHARE TOPIC_[PHONE]",
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertFalse(body["available"])
        self.assertEqual(body["caption"], "")
        self.assertIn("isn't available", body["message"])
        self.assertNotIn("audio_key", body)
        progress = self.client.get(f"/api/players/{self.player_id}/progress").json()
        self.assertNotIn(4, progress["completed_mission_ids"])
        again = self.start()
        self.assertEqual(again["round_id"], "phone")
        self.assertFalse(again["phone_resolved"])

    def test_rounds_must_be_resolved_in_order_and_completion_is_idempotent(self):
        session = self.start()
        early = self.client.post(
            f"/api/players/{self.player_id}/missions/4/rounds/school/resolve",
            json={"session_id": session["session_id"], "outcome": "safe_reply"},
        )
        self.assertEqual(early.status_code, 409)

        phone = self.client.post(
            f"/api/players/{self.player_id}/missions/4/rounds/phone/resolve",
            json={"session_id": session["session_id"], "outcome": "safe_reply"},
        )
        self.assertEqual(phone.status_code, 200)
        self.assertEqual(phone.json()["round_id"], "school")
        self.assertFalse(phone.json()["completed"])
        self.assertNotIn(4, self.client.get(f"/api/players/{self.player_id}/progress").json()["completed_mission_ids"])

        school = self.client.post(
            f"/api/players/{self.player_id}/missions/4/rounds/school/resolve",
            json={"session_id": session["session_id"], "outcome": "safe_reply"},
        )
        self.assertTrue(school.json()["completed"])
        repeat = self.client.post(
            f"/api/players/{self.player_id}/missions/4/rounds/school/resolve",
            json={"session_id": session["session_id"], "outcome": "safe_reply"},
        )
        self.assertTrue(repeat.json()["completed"])
        attempts = self.repo.results[(self.player_id, 4)]["attempts"]
        self.assertEqual(attempts, 1)
        self.assertIn(4, self.client.get(f"/api/players/{self.player_id}/progress").json()["completed_mission_ids"])

    def test_rejected_bodies_do_not_echo_a_draft(self):
        session = self.start()
        secret = "555-014-9821"
        response = self.client.post(
            f"/api/players/{self.player_id}/missions/4/hints",
            json={
                "session_id": session["session_id"],
                "round_id": "phone",
                "context_id": "riley_asked_phone",
                "summary": "call Maya at 555-014-9821",
                "draft": secret,
            },
        )
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(secret, response.text)
        self.assertNotIn("Maya", response.text)

    def test_provider_prompt_uses_only_the_summary_and_context(self):
        summary = "INTENT_TO_SHARE TOPIC_[PHONE]"
        prompt = build_prompt("school", "riley_asked_school", summary)
        self.assertIn(summary, prompt)
        self.assertIn("Riley", prompt)
        self.assertIn("phone number", prompt)
        self.assertNotIn("draft", prompt.lower())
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
                        "choices": [{
                            "message": {
                                "content": json.dumps({
                                    "result": "risky",
                                    "caption": "Keep your phone number private.",
                                    "suggested_reply": "I'd rather keep chatting here in the game.",
                                })
                            }
                        }]
                    }).encode()

            return Response()

        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key", "SAFI_HINT_TIMEOUT_SECONDS": "2.5"}):
            with patch("app.safi_hints.urllib.request.urlopen", fake_urlopen):
                hint = generate_hint("school", "riley_asked_school", summary)
        self.assertTrue(hint["available"])
        self.assertEqual(hint["result"], "risky")
        self.assertEqual(hint["caption"], "Keep your phone number private.")
        self.assertEqual(captured["timeout"], 2.5)
        encoded = json.dumps(captured["body"])
        self.assertIn(summary, encoded)
        self.assertIn("asked for the name of the player's school", encoded)
        self.assertIn("TOPIC_[PHONE]", encoded)
        self.assertNotIn("555", encoded)
        self.assertNotIn("draft", encoded.lower())

    def test_provider_timeout_does_not_substitute_a_coaching_line(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch("app.safi_hints.urllib.request.urlopen", side_effect=TimeoutError):
                hint = generate_hint("school", "riley_asked_school", "INTENT_TO_SHARE TOPIC_[SCHOOL]")
        self.assertFalse(hint["available"])
        self.assertEqual(hint["caption"], "")
        self.assertNotIn("audio_key", hint)
        self.assertIn("isn't available", hint["message"])

    def test_safe_result_stays_silent_and_a_detection_claim_is_rejected(self):
        def respond(content):
            class Response:
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def read(self):
                    return json.dumps({
                        "choices": [{"message": {"content": json.dumps(content)}}]
                    }).encode()

            return Response()

        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch("app.safi_hints.urllib.request.urlopen", return_value=respond({
                "result": "safe",
                "caption": "This should not be spoken.",
                "suggested_reply": "No.",
            })):
                safe = generate_hint("phone", "riley_asked_phone", "NEGATION REFUSAL TOPIC_[PHONE]")
            with patch("app.safi_hints.urllib.request.urlopen", return_value=respond({
                "result": "uncertain",
                "caption": "Private information was found in that reply?",
                "suggested_reply": "",
            })):
                claimed = generate_hint("phone", "riley_asked_phone", "OFFER INTENT_TO_SHARE")
        self.assertTrue(safe["available"])
        self.assertEqual(safe["result"], "safe")
        self.assertEqual(safe["caption"], "")
        self.assertFalse(claimed["available"])
        self.assertEqual(claimed["caption"], "")

    def test_unclear_reply_cannot_become_a_risky_warning(self):
        def respond(content):
            class Response:
                def __enter__(self):
                    return self

                def __exit__(self, *args):
                    return False

                def read(self):
                    return json.dumps({
                        "choices": [{"message": {"content": json.dumps(content)}}]
                    }).encode()

            return Response()

        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
            with patch("app.safi_hints.urllib.request.urlopen", return_value=respond({
                "result": "risky",
                "caption": "Be careful! Sharing phone numbers can be unsafe.",
                "suggested_reply": "I can't share my phone number.",
            })):
                hint = generate_hint("phone", "riley_asked_phone", "UNCLEAR")
        self.assertFalse(hint["available"])
        self.assertEqual(hint["caption"], "")


if __name__ == "__main__":
    unittest.main()
