"""Personal-information checks for Safi's chat, run before anything reaches OpenAI.

Certain matches (email, phone, Israeli ID, card number, an explicitly shared
password) block the message. Words that only look like passwords are hidden
behind a marker so the conversation can go on.
"""

import re
from dataclasses import dataclass

from .evaluation import _PASSWORD_CASES

PASSWORD_MARKER = "[POSSIBLE_PASSWORD]"

# Example passwords shown in Mission 2 are game content, so children may discuss them.
GAME_EXAMPLE_PASSWORDS = {password.lower() for password in _PASSWORD_CASES}

_PROVIDERS = r"(?:gmail|walla|yahoo|hotmail|outlook|icloud|live|aol|proton(?:mail)?)"
_EMAIL = re.compile(
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"
    # With spaces: "luna @ gmail . com" (common endings only, so "I'm @ home. Today" passes).
    r"|[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9-]+\s*\.\s*(?:com|net|org|edu|il|co\s*\.\s*il)\b"
    # Spelled out: "luna at gmail dot com", "luna שטרודל gmail נקודה com".
    rf"|\b[A-Za-z0-9._%+-]+\s+(?:at|\[at\]|\(at\))\s+{_PROVIDERS}\s+(?:dot|\.)\s+(?:com|net|co\s*\.\s*il)\b"
    r"|[A-Za-z0-9._%+-]+\s*שטרודל\s*[A-Za-z0-9-]+",
    re.IGNORECASE,
)

# Digit runs that may contain spaces, hyphens or parentheses, e.g. "052-123 4567", "(03) 1234567".
# Hebrew letters may touch the number ("ל0521234567"), Latin letters and digits may not.
_NUMBER = re.compile(r"(?<![A-Za-z0-9+])\+?\(?\d[\d\s()\-]{5,}\d(?![A-Za-z0-9])")

_MOBILE_OR_VOIP = re.compile(r"0(?:5\d|7\d)\d{7}")
_LANDLINE = re.compile(r"0[2-489]\d{7}")

_PASSWORD_WORD = r"(?:password|passcode|pass\s*word|pin(?:\s*code)?)"
_PASSWORD_PHRASES = (
    # "my password is X", "my instagram password was X"
    re.compile(rf"\bmy\s+(?:\w+\s+){{0,2}}{_PASSWORD_WORD}\s*(?:is|was|=|:|-)\s*(\S+)", re.IGNORECASE),
    # "password: X"
    re.compile(rf"\b{_PASSWORD_WORD}\s*[:=]\s*(\S+)", re.IGNORECASE),
    # "הסיסמה שלי היא X", "הסיסמא של האינסטגרם שלי X"
    re.compile(r"ה?סיסמ[הא]\s+(?:של\s+\S+\s+)?שלי\s*(?:היא|הוא|זה|זו|:|-)?\s*(\S+)"),
    # "הקוד (הסודי) שלי הוא X"
    re.compile(r"ה?קוד\s+(?:ה?סודי\s+)?שלי\s*(?:היא|הוא|זה|זו|:|-)?\s*(\S+)"),
    # "סיסמה: X"
    re.compile(r"סיסמ[הא]\s*[:=]\s*(\S+)"),
)

# Words that describe a password instead of revealing it: "my password is strong".
_DESCRIPTIVE = {
    "a", "an", "the", "not", "too", "very", "so", "really", "still", "also", "just",
    "strong", "stronger", "weak", "long", "short", "good", "bad", "safe", "unsafe", "secure",
    "secret", "private", "hard", "easy", "new", "old", "same", "different", "wrong", "right",
    "ok", "okay", "fine", "working", "broken", "forgotten", "lost", "changed", "?", "...",
    "לא", "מאוד", "ממש", "גם", "עדיין", "חזקה", "חזק", "חלשה", "חלש", "ארוכה", "ארוך", "קצרה",
    "קצר", "טובה", "טוב", "בטוחה", "בטוח", "סודית", "סודי", "קשה", "קלה", "קל", "חדשה", "חדש",
    "ישנה", "ישן", "שונה", "נכונה", "עובדת", "עובד", "נשכחה", "השתנתה",
}

_EDGE_PUNCTUATION = ".,!?;:\"'()[]{}<>«»“”‘’…"
_SYMBOL = re.compile(r"[!@#$%^&*+=~|\\/<>?{}\[\]]")


@dataclass(frozen=True)
class PiiCheck:
    blocked_kind: str | None  # "email", "phone", "id", "card" or "password"
    text: str  # the text to send on: possible passwords replaced by PASSWORD_MARKER
    password_hidden: bool


def _valid_israeli_id(digits: str) -> bool:
    total = 0
    for index, char in enumerate(digits):
        value = int(char) * (1 if index % 2 == 0 else 2)
        total += value - 9 if value > 9 else value
    return total % 10 == 0


def _valid_luhn(digits: str) -> bool:
    total = 0
    for index, char in enumerate(reversed(digits)):
        value = int(char)
        if index % 2 == 1:
            value *= 2
            if value > 9:
                value -= 9
        total += value
    return total % 10 == 0


def _number_kind(raw: str) -> str | None:
    international = raw.startswith("+") or raw.startswith("00")
    digits = re.sub(r"\D", "", raw)

    local = digits
    for prefix in ("00972", "972"):
        if local.startswith(prefix):
            local = "0" + local[len(prefix):]
            break

    if _MOBILE_OR_VOIP.fullmatch(local) or _LANDLINE.fullmatch(local):
        return "phone"
    if len(digits) == 9 and _valid_israeli_id(digits):
        return "id"
    if 13 <= len(digits) <= 19 and _valid_luhn(digits):
        return "card"
    if international and 8 <= len(digits) <= 15:
        return "phone"
    return None


def _shared_password(text: str) -> bool:
    for pattern in _PASSWORD_PHRASES:
        for match in pattern.finditer(text):
            value = match.group(1).strip(_EDGE_PUNCTUATION).lower()
            if value and value not in _DESCRIPTIVE and value not in GAME_EXAMPLE_PASSWORDS:
                return True
    return False


def _looks_like_password(word: str) -> bool:
    if len(word) < 8 or word.lower() in GAME_EXAMPLE_PASSWORDS or "://" in word:
        return False
    has_letter = any(char.isalpha() for char in word)
    digit_count = sum(char.isdigit() for char in word)
    # Two or more digits, or a symbol inside the word ("well-known" alone is fine).
    return has_letter and (digit_count >= 2 or bool(_SYMBOL.search(word)))


def _hide_possible_passwords(text: str) -> tuple[str, bool]:
    hidden = False
    parts = []
    for part in re.split(r"(\s+)", text):
        word = part.strip(_EDGE_PUNCTUATION)
        if word and _looks_like_password(word):
            parts.append(part.replace(word, PASSWORD_MARKER))
            hidden = True
        else:
            parts.append(part)
    return "".join(parts), hidden


def check(text: str) -> PiiCheck:
    """Classify one message: blocked kind, or the text with possible passwords hidden."""
    if _EMAIL.search(text):
        return PiiCheck("email", text, False)
    for match in _NUMBER.finditer(text):
        # Check the whole run, then each space-separated piece ("0521234567 0521234568").
        run = match.group(0)
        for candidate in (run, *run.split()):
            kind = _number_kind(candidate)
            if kind:
                return PiiCheck(kind, text, False)
    if _shared_password(text):
        return PiiCheck("password", text, False)

    hidden_text, hidden = _hide_possible_passwords(text)
    return PiiCheck(None, hidden_text, hidden)
