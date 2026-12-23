import pytest

from app.pii import PASSWORD_MARKER, check


@pytest.mark.parametrize("text, kind", [
    # Email
    ("my email is luna@gmail.com", "email"),
    ("write to luna.cohen+game@walla.co.il", "email"),
    ("luna @ gmail . com", "email"),
    ("luna at gmail dot com", "email"),
    ("המייל שלי luna שטרודל gmail נקודה com", "email"),
    # Israeli phones, local and international formats
    ("call me 052-1234567", "phone"),
    ("0521234567", "phone"),
    ("my number is 052 123 4567", "phone"),
    ("+972 52 123 4567", "phone"),
    ("00972521234567", "phone"),
    ("972-52-1234567", "phone"),
    ("home 03-1234567", "phone"),
    ("(03) 1234567", "phone"),
    ("תתקשר ל0521234567", "phone"),
    ("הטלפון שלי הוא 054-765-4321", "phone"),
    ("0521234567 0541234567", "phone"),
    ("+1 415 555 2671", "phone"),
    # Israeli ID with a valid check digit
    ("my id is 123456782", "id"),
    ("תעודת זהות 123456782", "id"),
    # Card numbers with a valid Luhn digit
    ("4111 1111 1111 1111", "card"),
    ("4111-1111-1111-1111", "card"),
    # Explicitly shared passwords
    ("my password is Luna2015", "password"),
    ("my instagram password is sunflower", "password"),
    ("password: tiger", "password"),
    ("הסיסמה שלי היא luna2015", "password"),
    ("הסיסמא שלי 1234", "password"),
    ("הסיסמה של האינסטגרם שלי היא pizza", "password"),
    ("הקוד הסודי שלי הוא 4321", "password"),
])
def test_blocks_certain_personal_information(text, kind):
    assert check(text).blocked_kind == kind


@pytest.mark.parametrize("text", [
    "What makes a good password?",
    "A strong password is long and unique",
    "my password is strong",
    "my password is not working",
    "is my password too short?",
    "הסיסמה שלי חזקה?",
    "הסיסמה שלי היא לא טובה",
    "I scored 1500 points in mission 2",
    "my birthday party is on 14/05/2015",
    "level 1 2 3 4 5 6 7",
    "123456789",  # nine digits, invalid ID check digit
    "4111 1111 1111 1112",  # invalid Luhn digit
    "I'm @ home. Today was fun",
    "look at google dot com",
    "what is phishing?",
    "מה זה פישינג?",
])
def test_lets_ordinary_messages_through(text):
    result = check(text)
    assert result.blocked_kind is None
    assert not result.password_hidden
    assert result.text == text


@pytest.mark.parametrize("text, hidden_word", [
    ("is Luna2015! a good password?", "Luna2015"),
    ("is luna2015 strong?", "luna2015"),
    ("האם Tiger#Jump זו סיסמה טובה?", "Tiger#Jump"),
    ("I use minecraft2024 everywhere", "minecraft2024"),
    # The trailing "!" belongs to the password: "Sunflower7" alone wouldn't look like one.
    ("is Sunflower7! strong?", "Sunflower7!"),
])
def test_hides_words_that_look_like_passwords(text, hidden_word):
    result = check(text)
    assert result.blocked_kind is None
    assert result.password_hidden
    assert hidden_word not in result.text
    assert PASSWORD_MARKER in result.text


@pytest.mark.parametrize("text", [
    "is Blue!River#Moon47 a strong password?",
    "why is Sun-Coffee-Planet-82 stronger?",
    "is password2026 weak?",
    "what about mission2",
    "that is a well-known trick",
    # Passphrases built only from Mission 2's tiles are game answers, not real passwords.
    "Why is my password not strong enough? I used River47!",
    "is RiverTigerCloudRocket47# long enough?",
    "my password is River-Planet-82!",
])
def test_keeps_game_examples_and_normal_words(text):
    result = check(text)
    assert result.blocked_kind is None
    assert not result.password_hidden
    assert result.text == text
