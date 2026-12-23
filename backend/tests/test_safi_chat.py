import json

import pytest
from fastapi.testclient import TestClient

from app import rate_limit, safi_chat
from app.main import app, database
from app.pii import PASSWORD_MARKER
from app.rate_limit import Limit
from test_api import FakeClient


class FakeOpenAI:
    """Stands in for OpenAI and records every request it would have received."""

    def __init__(self):
        self.reply = "Great question! Think about who could see this message."
        self.replies = []  # replies returned in order before falling back to self.reply
        self.flags = {}  # substring -> moderation categories
        self.fail = False
        self.calls = []

    def __call__(self, url, payload, api_key, timeout):
        self.calls.append((url, payload))
        if self.fail:
            raise safi_chat.ProviderError("timeout")
        if url == safi_chat.MODERATION_URL:
            categories = next((cats for text, cats in self.flags.items() if text in payload["input"]), [])
            return {"results": [{"flagged": bool(categories), "categories": {name: True for name in categories}}]}
        reply = self.replies.pop(0) if self.replies else self.reply
        return {"choices": [{"message": {"content": reply}}]}

    @property
    def sent_text(self):
        return json.dumps([payload for _url, payload in self.calls], ensure_ascii=False)

    @property
    def chat_calls(self):
        return [payload for url, payload in self.calls if url == safi_chat.CHAT_URL]


@pytest.fixture
def chat(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    openai = FakeOpenAI()
    monkeypatch.setattr(safi_chat, "_post_json", openai)
    store = FakeClient()
    app.dependency_overrides[database] = lambda: store
    with TestClient(app) as client:
        player = client.post("/api/players", json={"nickname": "Luna"}).json()
        headers = {"Authorization": f"Bearer {player['session_token']}"}

        def send(message, **extra):
            return client.post(
                f"/api/players/{player['id']}/safi/chat",
                headers=headers,
                json={"message": message, **extra},
            )

        yield send, openai, client, player
    app.dependency_overrides.clear()


def test_answers_a_normal_question(chat):
    send, openai, _client, _player = chat
    response = send("What is phishing?", mission_id=3)

    assert response.status_code == 200
    assert response.json() == {
        "available": True,
        "reply": openai.reply,
        "notice": None,
        "sent_to_ai": True,
    }
    system_prompts = [m["content"] for m in openai.chat_calls[0]["messages"] if m["role"] == "system"]
    assert "Scam Zone" in system_prompts[1]


def test_mission_facts_let_safi_check_the_childs_choices(chat):
    send, openai, _client, _player = chat
    send("I chose the name and the hobby, what did I get wrong?", mission_id=1)

    notes = openai.chat_calls[0]["messages"][1]["content"]
    assert "Mission facts" in notes
    assert "Fine to share: the hobby" in notes
    assert "never name a correct item" in openai.chat_calls[0]["messages"][0]["content"]


def test_reply_that_names_an_answer_is_rewritten(chat):
    send, openai, _client, _player = chat
    openai.replies = [
        "Good catch on the name! Also look at his school and daily routine.",
        "Good catch on the name! What else could tell a stranger where Alex is during the day?",
    ]
    body = send("I chose the name, what did I miss?", mission_id=1).json()

    assert body["reply"] == "Good catch on the name! What else could tell a stranger where Alex is during the day?"
    assert len(openai.chat_calls) == 2
    assert "named an answer" in openai.chat_calls[1]["messages"][-1]["content"]


def test_reply_that_keeps_naming_answers_is_replaced(chat):
    send, openai, _client, _player = chat
    openai.reply = "The safe steps are to change the password and turn on two-factor."
    body = send("מה הצעדים הבטוחים?", mission_id=2).json()

    assert body["reply"] == safi_chat.REPLIES["no_answer"]["he"]
    assert len(openai.chat_calls) == 2


def test_safi_may_discuss_answers_the_child_mentioned(chat):
    send, openai, _client, _player = chat
    openai.reply = "Yes, the school and the address are risky to share. Great job!"
    body = send("I chose the school and the address, is that right?", mission_id=1).json()

    assert body["reply"] == openai.reply
    assert len(openai.chat_calls) == 1


@pytest.mark.parametrize("reply, child, mission, revealed", [
    ("Look at his daily routine", "what did I miss?", 1, True),
    ("תחשבו על השגרה של אלכס", "מה פספסתי?", 1, True),
    ("Check if the website address is different", "help", 3, True),
    ("Open My Profile from the game menu", "what should I do?", 3, True),
    ("Try turning on two-factor authentication", "hint please", 2, True),
    ("You were right about the website address!", "I chose the website address", 3, False),
    ("Think about who could see this post", "what did I miss?", 1, False),
    ("Never share your school name", "what is phishing?", None, False),
])
def test_reveals_answer(reply, child, mission, revealed):
    assert safi_chat.reveals_answer(reply, child, mission) is revealed


def test_hebrew_style_note_is_only_added_for_hebrew(chat):
    send, openai, _client, _player = chat
    send("מה הטעויות שלי?", mission_id=1)
    send("what are my mistakes?", mission_id=1)

    hebrew_notes, english_notes = (call["messages"][1]["content"] for call in openai.chat_calls)
    assert "gender-neutral plural" in hebrew_notes
    assert "אתם" not in english_notes


@pytest.mark.parametrize("message", [
    "my phone is 052-1234567",
    "luna@gmail.com",
    "my id is 123456782",
    "my password is Luna2015",
    "הסיסמה שלי היא pizza",
])
def test_personal_information_never_reaches_openai(chat, message):
    send, openai, _client, _player = chat
    response = send(message)

    body = response.json()
    assert body["notice"] == "personal_info"
    assert body["sent_to_ai"] is False
    assert openai.calls == []


def test_replies_in_the_childs_language(chat):
    send, _openai, _client, _player = chat
    hebrew = send("הטלפון שלי 0521234567").json()
    english = send("my phone is 0521234567").json()

    assert hebrew["reply"] == safi_chat.REPLIES["personal_info"]["he"]
    assert english["reply"] == safi_chat.REPLIES["personal_info"]["en"]
    assert send("הסיסמה שלי היא pizza").json()["reply"] == safi_chat.REPLIES["password"]["he"]


def test_possible_password_is_hidden_before_openai(chat):
    send, openai, _client, _player = chat
    response = send("is Luna2015! a good password?", mission_id=2)

    assert response.json()["notice"] == "password_hidden"
    assert "Luna2015" not in openai.sent_text
    assert PASSWORD_MARKER in openai.chat_calls[0]["messages"][-1]["content"]


def test_unsafe_message_is_stopped_before_the_chat_model(chat):
    send, openai, _client, _player = chat
    openai.flags["mean words"] = ["harassment"]
    body = send("some mean words").json()

    assert body["notice"] == "unsafe"
    assert openai.chat_calls == []


def test_child_in_distress_is_sent_to_a_trusted_adult(chat):
    send, openai, _client, _player = chat
    openai.flags["hurt myself"] = ["self-harm", "self-harm/intent"]
    body = send("I want to hurt myself").json()

    assert body["notice"] == "trusted_adult"
    assert body["reply"] == safi_chat.REPLIES["trusted_adult"]["en"]
    assert openai.chat_calls == []


def test_unsafe_reply_from_the_model_is_replaced(chat):
    send, openai, _client, _player = chat
    openai.reply = "something the moderation flags"
    openai.flags["moderation flags"] = ["violence"]
    body = send("tell me a story").json()

    assert body["notice"] == "unsafe"
    assert openai.reply not in body["reply"]


def test_reply_with_invented_personal_details_is_replaced(chat):
    send, openai, _client, _player = chat
    openai.reply = "Sure, call 052-7654321!"
    body = send("who can I call?").json()

    assert "052" not in body["reply"]
    assert body["notice"] == "unsafe"


def test_history_is_trimmed_and_rechecked(chat):
    send, openai, _client, _player = chat
    history = [{"role": "user", "content": f"question {i}"} for i in range(8)]
    history[-1] = {"role": "user", "content": "my email is luna@gmail.com"}
    history[-2] = {"role": "assistant", "content": "try Luna2015 maybe"}
    send("next question", history=history)

    messages = openai.chat_calls[0]["messages"]
    sent_history = messages[2:-1]
    assert len(sent_history) == safi_chat.HISTORY_TURNS - 1  # the email turn was dropped
    assert "luna@gmail.com" not in openai.sent_text
    assert "Luna2015" not in openai.sent_text
    assert "question 0" not in openai.sent_text


def test_without_an_api_key_safi_says_so(chat, monkeypatch):
    send, openai, _client, _player = chat
    monkeypatch.setenv("OPENAI_API_KEY", "")
    body = send("hi Safi").json()

    assert body["available"] is False
    assert body["reply"] == safi_chat.REPLIES["unavailable"]["en"]
    assert openai.calls == []


def test_provider_failure_returns_a_friendly_message(chat):
    send, openai, _client, _player = chat
    openai.fail = True
    body = send("שלום Safi").json()

    assert body["available"] is False
    assert body["reply"] == safi_chat.REPLIES["unavailable"]["he"]


def test_requires_a_player_session(chat):
    _send, openai, client, player = chat
    response = client.post(f"/api/players/{player['id']}/safi/chat", json={"message": "hi"})

    assert response.status_code == 401
    assert openai.calls == []


@pytest.mark.parametrize("message", ["", "   ", "x" * 201])
def test_rejects_empty_or_long_messages_without_echoing_them(chat, message):
    send, _openai, _client, _player = chat
    response = send(message)

    assert response.status_code == 422
    assert response.json() == {"detail": "Messages to Safi must be 1 to 200 characters."}


def test_chat_has_its_own_rate_limit(chat, monkeypatch):
    send, _openai, _client, _player = chat
    monkeypatch.setattr(rate_limit, "SAFI_CHAT", (Limit("player", 2, 600),))

    assert [send("hi").status_code for _ in range(3)] == [200, 200, 429]
