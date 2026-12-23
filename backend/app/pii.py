"""Personal-information checks for Safi's chat, run before anything reaches OpenAI.

Certain matches (email, phone, Israeli ID, card number, an explicitly shared
password) block the message. Words that only look like passwords are hidden
behind a marker so the conversation can go on.
"""

import re
from dataclasses import dataclass

from .evaluation import _PASSWORD_CASES, _PASSWORD_TILES

PASSWORD_MARKER = "[POSSIBLE_PASSWORD]"

# Example passwords shown in Mission 2 are game content, so children may discuss them.
GAME_EXAMPLE_PASSWORDS = {password.lower() for password in _PASSWORD_CASES}

# Mission 2's Password Architect builds passphrases only from these tiles ("River47!"),
# so a word made only of tiles is the child's game answer, not a real password.
_TILE = re.compile(
    "|".join(re.escape(tile) for tile in sorted(_PASSWORD_TILES, key=len, reverse=True)),
    re.IGNORECASE,
)
_TILE_PHRASE = re.compile(rf"(?:{_TILE.pattern}|[-_])+", re.IGNORECASE)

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
_QUOTES = "\"'()[]{}<>«»“”‘’"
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
            if value and value not in _DESCRIPTIVE and not _is_game_content(value):
                return True
    return False


def _is_game_content(word: str) -> bool:
    if word.lower() in GAME_EXAMPLE_PASSWORDS:
        return True
    # Two or more tiles: a single word like "tiger" could still be a real password.
    return bool(_TILE_PHRASE.fullmatch(word)) and len(_TILE.findall(word)) >= 2


def _looks_like_password(word: str) -> bool:
    if len(word) < 8 or _is_game_content(word) or "://" in word:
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
        # A trailing ! or ? is sentence punctuation ("phishing?"), unless the word has a digit:
        # then it may belong to the password ("Sunflower7!").
        with_symbols = part.strip(_QUOTES).rstrip(".,;:…")
        if _is_game_content(with_symbols) or _is_game_content(word):
            parts.append(part)
            continue
        candidates = (with_symbols, word) if any(char.isdigit() for char in word) else (word,)
        target = next((value for value in candidates if value and _looks_like_password(value)), None)
        if target:
            parts.append(part.replace(target, PASSWORD_MARKER))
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
