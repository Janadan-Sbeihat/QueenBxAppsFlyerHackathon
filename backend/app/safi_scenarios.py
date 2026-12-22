"""Fictional Safi coaching scenarios keyed by mission, challenge, and event.

The frontend may send only these IDs plus allowlisted game signals.
Do not add player drafts, passwords, card details, or other raw input.
"""

COACH_UNAVAILABLE = "Safi's hint isn't available right now. You can keep playing."

SCENARIOS = {
    (1, "identity", "hint_requested"): (
        "Mission 1, Identity Station. Alex, a fictional character, posted a public message. "
        "The player must decide which details could help a stranger learn identity, location, or routine. "
        "Coach the player to think about what a stranger could learn. Do not list the exact items to select."
    ),
    (1, "identity", "incorrect_choice"): (
        "Mission 1, Identity Station. The player checked an incomplete or incorrect selection on Alex's fictional public post. "
        "Encourage another look at details that reveal a name, place, home, routine, or identifiable photo clue. "
        "Do not name the missed items or give the full answer."
    ),
    (2, "detective", "hint_requested"): (
        "Mission 2, Password Detective. The player classifies fictional evidence as weak, risky because of personal clues, or stronger. "
        "Coach with password-safety ideas only. Do not reveal the category of any example."
    ),
    (2, "detective", "incorrect_submit"): (
        "Mission 2, Password Detective. The player's classification of fictional evidence was incomplete or incorrect. "
        "Remind them to look for short patterns, personal clues, and longer unrelated phrases. Do not give the answers."
    ),
    (2, "build", "hint_requested"): (
        "Mission 2, Password Architect. The player builds a fictional passphrase from game tiles. "
        "Coach using only the supplied game signals about length, repeats, personal clues, common patterns, and variety. "
        "Never invent or repeat a password."
    ),
    (2, "build", "incorrect_submit"): (
        "Mission 2, Password Architect. The fictional passphrase did not meet the game checks. "
        "Coach from the supplied game signals only. Never invent or repeat a password."
    ),
    (2, "secure", "hint_requested"): (
        "Mission 2, Protect Alex's Account. A fictional sign-in alert appeared. "
        "Coach the player to choose steps that reduce access and keep the account private. Do not list the exact safe actions."
    ),
    (2, "secure", "incorrect_submit"): (
        "Mission 2, Protect Alex's Account. The security plan was incomplete or incorrect. "
        "Remind the player to think about unknown sessions, private passwords, and shared computers. Do not give the full answer."
    ),
    (3, "inspect", "hint_requested"): (
        "Mission 3, Scam Zone. A surprise message claims a profile badge is ready and asks the player to sign in. "
        "Guide the player to inspect the message and the link preview. Do not name the exact warning signs to select."
    ),
    (3, "inspect", "preview_needed"): (
        "Mission 3, Scam Zone. The player asked for a hint before opening the link preview. "
        "Suggest looking at where the link really goes before trusting the message. Do not give the answer."
    ),
    (3, "inspect", "incorrect_inspect"): (
        "Mission 3, Scam Zone. The selected warning signs were incomplete or incorrect. "
        "Coach the player to compare the message with how the real game usually behaves. Do not name the exact clues."
    ),
    (3, "decision", "hint_requested"): (
        "Mission 3, Scam Zone. The player must choose what to do next after a surprise badge message. "
        "Guide them toward a familiar in-game path. Do not name the correct choice."
    ),
    (3, "decision", "incorrect_decision"): (
        "Mission 3, Scam Zone. The player chose an unsafe next step. "
        "Remind them not to trust a surprise link and to use a path they already know. Do not name the correct button."
    ),
    (5, "reward", "hint_requested"): (
        "Mission 5, Reward Trap. A fictional prize message asks for gift delivery details. "
        "Coach the player to pause before sharing private information. Never mention or request card numbers."
    ),
    (5, "reward", "form_focused"): (
        "Mission 5, Reward Trap. The player opened a simulated reward form. "
        "Warn that legitimate rewards do not need private payment details. Never mention or request card numbers."
    ),
    (5, "decision", "hint_requested"): (
        "Mission 5, Reward Trap. The player must choose the safest response to a prize message. "
        "Guide them to stop and get help. Do not name the exact button."
    ),
    (5, "decision", "unsafe_choice"): (
        "Mission 5, Reward Trap. The player chose to continue with the prize message. "
        "Remind them to stop, report the message, and ask a trusted adult. Never mention or request card numbers."
    ),
}

BUILD_SIGNALS = {
    "EMPTY",
    "LENGTH_SHORT",
    "LENGTH_OK",
    "REPEATED",
    "UNIQUE",
    "PERSONAL",
    "NO_PERSONAL",
    "COMMON",
    "UNCOMMON",
    "VARIED",
    "NOT_VARIED",
}

CHALLENGES = {
    1: {"identity"},
    2: {"detective", "build", "secure"},
    3: {"inspect", "decision"},
    5: {"reward", "decision"},
}


def scenario_for(mission_id: int, challenge_id: str, event_id: str) -> str | None:
    return SCENARIOS.get((mission_id, challenge_id, event_id))


def signals_are_safe(mission_id: int, challenge_id: str, signals: list[str]) -> bool:
    if not signals:
        return True
    if mission_id != 2 or challenge_id != "build":
        return False
    return len(signals) == len(set(signals)) and all(signal in BUILD_SIGNALS for signal in signals)
