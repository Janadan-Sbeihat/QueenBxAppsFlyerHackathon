import pytest

from app.evaluation import InvalidAttempt, evaluate_attempt


def test_mission_1_requires_exact_private_detail_set():
    assert evaluate_attempt(1, "identity", ["name", "school", "address", "routine", "photo"])
    assert not evaluate_attempt(1, "identity", ["name", "school", "address", "routine"])
    assert not evaluate_attempt(1, "identity", ["name", "school", "address", "routine", "photo", "hobby"])


def test_mission_2_detective_checks_every_fictional_password():
    answers = {
        "alex123": "risky",
        "12345678": "weak",
        "password2026": "weak",
        "MyDog2020": "risky",
        "Blue!River#Moon47": "stronger",
        "Sun-Coffee-Planet-82": "stronger",
    }
    assert evaluate_attempt(2, "detective", answers)
    answers["alex123"] = "weak"
    assert not evaluate_attempt(2, "detective", answers)


def test_mission_2_password_builder_matches_frontend_rules():
    assert evaluate_attempt(2, "build", ["River", "Planet", "Tiger", "Purple", "47", "!"])
    assert not evaluate_attempt(2, "build", ["River", "Planet", "Tiger", "Tiger", "47", "!"])
    assert not evaluate_attempt(2, "build", ["River", "Planet", "Tiger", "Purple", "47"])


def test_mission_2_security_plan_requires_all_safe_actions_and_logout():
    correct = {"selected": ["change", "two-factor", "sessions", "logout", "recovery"], "transfer": "logout"}
    assert evaluate_attempt(2, "secure", correct)
    assert not evaluate_attempt(2, "secure", {**correct, "transfer": "leave"})


def test_mission_3_checks_clues_and_safe_navigation():
    assert evaluate_attempt(3, "inspect", ["address", "signin"])
    assert not evaluate_attempt(3, "inspect", ["address", "signin", "professional"])
    assert evaluate_attempt(3, "decision", "profile")
    assert not evaluate_attempt(3, "decision", "open")


def test_mission_5_only_stop_and_report_is_safe():
    assert evaluate_attempt(5, "decision", "stop_report")
    assert not evaluate_attempt(5, "decision", "share_personal_info")


def test_unavailable_mission_and_malformed_answers_are_rejected():
    with pytest.raises(InvalidAttempt):
        evaluate_attempt(4, "decision", "profile")
    with pytest.raises(InvalidAttempt):
        evaluate_attempt(1, "identity", ["name", "name"])
    with pytest.raises(InvalidAttempt):
        evaluate_attempt(2, "build", ["unapproved tile", "River"])
