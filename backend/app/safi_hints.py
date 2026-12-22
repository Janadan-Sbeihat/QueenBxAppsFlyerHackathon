"""English Safi hints from an allowlisted summary and fictional chat context.

The prompt is built only from those values. Do not add drafts, names,
numbers, or other player content to this module.
"""

import json
import logging
import os
import re
import ssl
import urllib.error
import urllib.request

logger = logging.getLogger("cyber_escape.safi")

UNAVAILABLE_MESSAGE = "Safi's hint isn't available right now. You can still send a safe reply."

SYSTEM = (
    "You are Safi, a kind robot guide in a children's game about staying safe online. "
    "Write short, simple English for ages 8 to 12. "
    "You receive labels that describe a reply. You never receive the player's words. "
    "Never ask for personal information. Never invent or repeat a phone number, school name, place, or private detail. "
    "Respond with JSON only, using the keys result, caption, and suggested_reply. "
    "result must be exactly one of: safe, risky, uncertain. Do not use any other result word."
)

CONTEXTS = {
    "riley_asked_phone": "Riley, a fictional character, asked for a phone number to add the player to a group.",
    "riley_asked_school": "Riley, a fictional character, asked for the name of the player's school.",
}

SUMMARY_TOKENS = {
    "AGREE",
    "DECLINE",
    "GREETING",
    "INTENT_TO_SHARE",
    "NEGATION",
    "OFFER",
    "REFUSAL",
    "SAFE_CHAT",
    "TOPIC_[PHONE]",
    "TOPIC_[PLACE]",
    "TOPIC_[SCHOOL]",
    "UNCLEAR",
}


def _ssl_context() -> ssl.SSLContext:
    paths = ssl.get_default_verify_paths()
    if (paths.cafile and os.path.exists(paths.cafile)) or (
        paths.openssl_cafile and os.path.exists(paths.openssl_cafile)
    ):
        return ssl.create_default_context()
    try:
        import certifi
    except ImportError:
        return ssl.create_default_context()
    return ssl.create_default_context(cafile=certifi.where())


def unavailable() -> dict:
    return {
        "available": False,
        "result": None,
        "caption": "",
        "suggested_reply": "",
        "message": UNAVAILABLE_MESSAGE,
    }


def _required_topic(summary: str) -> str:
    parts = set(summary.split())
    if "TOPIC_[PHONE]" in parts:
        return "phone number"
    if "TOPIC_[SCHOOL]" in parts:
        return "school name"
    if "TOPIC_[PLACE]" in parts:
        return "place"
    return "none"


def build_prompt(round_id: str, context_id: str, summary: str) -> str:
    required = _required_topic(summary)
    topic_rule = (
        f"Required warning topic: {required}. "
        "If the required warning topic is not none, the risky caption must name that topic. "
        if required != "none"
        else "Required warning topic: none. Use Riley's question only to interpret an indirect offer. "
    )
    return (
        topic_rule
        + "Mission: Social Hub, a practice chat in Cyber Escape. "
        f"Round: {round_id}. {CONTEXTS[context_id]} "
        f"Allowlisted summary: {summary}. "
        "Labels: REFUSAL means the player is declining. NEGATION means words such as no or not. "
        "INTENT_TO_SHARE means the player is trying to share something. "
        "OFFER means they offered to give information without a stored value. "
        "TOPIC_[PHONE], TOPIC_[SCHOOL], and TOPIC_[PLACE] name the topic. "
        "Those placeholders are not real values. SAFE_CHAT is ordinary chat. UNCLEAR is a short uncertain reply. "
        "Choose result as exactly safe, risky, or uncertain. "
        "safe means the reply refuses or does not share private information. A REFUSAL without INTENT_TO_SHARE or OFFER is safe. "
        "For safe, caption and suggested_reply must be empty strings. "
        "risky means the reply offers to share or could share private information. "
        "If the summary contains OFFER or INTENT_TO_SHARE, result must be risky, even when NEGATION or REFUSAL is also present. "
        "Warn about the topic labels in the summary. Those labels are more specific than Riley's question. "
        "If the summary contains TOPIC_[PHONE], the warning must be about a phone number, even when Riley asked for a school name. "
        "If the summary contains TOPIC_[SCHOOL] and not TOPIC_[PHONE], the warning must be about a school name. "
        "Use Riley's question to interpret an indirect offer only when the summary has no topic label. "
        "caption is exactly one short English sentence that leads with the specific advice, such as keeping a phone number or school name private. "
        "Do not start with Be careful or another filler phrase. Do not make the risky caption only a question. "
        "suggested_reply is a short message the player can send in the chat, or an empty string. It is not part of the caption. "
        "uncertain means you cannot tell. UNCLEAR without INTENT_TO_SHARE or OFFER must be uncertain. caption is one short neutral question. Do not warn as if private information was shared. "
        "Do not say that private information was detected or found. "
        "Do not include a phone number, school name, place name, or any words from outside the labels."
    )


def _summary_is_safe(summary: str) -> bool:
    parts = summary.split(" ")
    return bool(parts) and len(parts) == len(set(parts)) and all(part in SUMMARY_TOKENS for part in parts)


def _too_many_digits(value: str) -> bool:
    return sum(character.isdigit() for character in value) >= 7


def _sentences(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+", text.strip()) if part.strip()]


def _clean_reply(value: object) -> str:
    if not isinstance(value, str):
        return ""
    reply = value.strip()
    if not reply or len(reply) > 140 or _too_many_digits(reply):
        return ""
    return reply


def _interpret(parsed: object) -> dict:
    if not isinstance(parsed, dict):
        return unavailable()
    result = parsed.get("result")
    if result == "safe":
        return {
            "available": True,
            "result": "safe",
            "caption": "",
            "suggested_reply": "",
            "message": "",
        }
    caption = parsed.get("caption")
    if not isinstance(caption, str):
        return unavailable()
    caption = caption.strip()
    sentences = _sentences(caption)
    if result == "risky" and len(sentences) > 1:
        caption = sentences[0]
        sentences = [caption]
    if not caption or len(caption) > 280 or _too_many_digits(caption):
        return unavailable()
    if result == "risky" and len(sentences) == 1 and len(caption) <= 140:
        return {
            "available": True,
            "result": "risky",
            "caption": caption,
            "suggested_reply": _clean_reply(parsed.get("suggested_reply")),
            "message": "",
        }
    lowered = caption.lower()
    if (
        result == "uncertain"
        and len(sentences) == 1
        and caption.endswith("?")
        and "detected" not in lowered
        and "was found" not in lowered
    ):
        return {
            "available": True,
            "result": "uncertain",
            "caption": caption,
            "suggested_reply": "",
            "message": "",
        }
    return unavailable()


def _must_stay_quiet(summary: str) -> bool:
    parts = set(summary.split())
    return "REFUSAL" in parts and "INTENT_TO_SHARE" not in parts and "OFFER" not in parts


def _needs_risky(summary: str) -> bool:
    parts = set(summary.split())
    return "INTENT_TO_SHARE" in parts or "OFFER" in parts


def _needs_uncertain(summary: str) -> bool:
    parts = set(summary.split())
    return "UNCLEAR" in parts and "INTENT_TO_SHARE" not in parts and "OFFER" not in parts


def _caption_matches_topic(summary: str, caption: str) -> bool:
    parts = set(summary.split())
    lowered = caption.lower()
    mentions_phone = "phone" in lowered or "number" in lowered
    mentions_school = "school" in lowered
    if "TOPIC_[PHONE]" in parts and not mentions_phone:
        return False
    if "TOPIC_[SCHOOL]" in parts and "TOPIC_[PHONE]" not in parts and not mentions_school:
        return False
    if "TOPIC_[PHONE]" in parts and "TOPIC_[SCHOOL]" not in parts and mentions_school and not mentions_phone:
        return False
    return True


def _ask_model(api_key: str, prompt: str, timeout: float) -> dict:
    payload = {
        "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        "temperature": 0.2,
        "max_tokens": 80,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": prompt},
        ],
    }
    request = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout, context=_ssl_context()) as response:
        body = json.loads(response.read().decode())
    content = body["choices"][0]["message"]["content"]
    parsed = json.loads(content)
    if not isinstance(parsed, dict):
        raise ValueError("invalid")
    return parsed


def _from_provider(round_id: str, context_id: str, summary: str) -> dict:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key or not _summary_is_safe(summary) or context_id not in CONTEXTS:
        logger.info("mission4 hint unavailable reason=unconfigured")
        return unavailable()
    timeout = float(os.getenv("SAFI_HINT_TIMEOUT_SECONDS", "8"))
    if _must_stay_quiet(summary):
        return {
            "available": True,
            "result": "safe",
            "caption": "",
            "suggested_reply": "",
            "message": "",
        }
    prompt = build_prompt(round_id, context_id, summary)
    try:
        parsed = _ask_model(api_key, prompt, timeout)
        interpreted = _interpret(parsed)
        wrong_topic = (
            interpreted["available"]
            and interpreted["result"] == "risky"
            and not _caption_matches_topic(summary, interpreted["caption"])
        )
        if interpreted["available"] and _needs_risky(summary) and (interpreted["result"] != "risky" or wrong_topic):
            logger.info("mission4 hint retry reason=contradiction")
            parsed = _ask_model(
                api_key,
                prompt + " The labels include OFFER or INTENT_TO_SHARE, so result must be risky. "
                f"The risky caption must name the {_required_topic(summary)}. "
                "Do not warn about a different question Riley asked.",
                timeout,
            )
            interpreted = _interpret(parsed)
        elif _needs_uncertain(summary) and (
            not interpreted["available"] or interpreted["result"] != "uncertain"
        ):
            logger.info("mission4 hint retry reason=uncertain")
            parsed = _ask_model(
                api_key,
                prompt + " The labels include UNCLEAR without a disclosure or offer, so result must be uncertain. "
                "caption must be one short neutral question. Do not leave the caption empty. "
                "Do not warn that private information was shared.",
                timeout,
            )
            interpreted = _interpret(parsed)
    except TimeoutError:
        logger.info("mission4 hint unavailable reason=timeout")
        return unavailable()
    except urllib.error.HTTPError as error:
        logger.info("mission4 hint unavailable reason=http status=%s", error.code)
        return unavailable()
    except urllib.error.URLError as error:
        detail = str(error.reason)
        if isinstance(error.reason, TimeoutError):
            reason = "timeout"
        elif "CERTIFICATE_VERIFY_FAILED" in detail:
            reason = "tls"
        else:
            reason = "unavailable"
        logger.info("mission4 hint unavailable reason=%s", reason)
        return unavailable()
    except (KeyError, TypeError, json.JSONDecodeError, ValueError):
        logger.info("mission4 hint unavailable reason=invalid")
        return unavailable()
    if not interpreted["available"]:
        result = parsed.get("result") if isinstance(parsed, dict) else None
        safe_result = result if isinstance(result, str) and result.isalpha() and len(result) <= 20 else "invalid"
        logger.info("mission4 hint unavailable reason=invalid result=%s", safe_result)
    elif _needs_risky(summary) and interpreted["result"] != "risky":
        logger.info("mission4 hint unavailable reason=contradiction")
        return unavailable()
    elif _needs_uncertain(summary) and interpreted["available"] and interpreted["result"] != "uncertain":
        logger.info("mission4 hint unavailable reason=uncertain")
        return unavailable()
    elif (
        interpreted["available"]
        and interpreted["result"] == "risky"
        and not _caption_matches_topic(summary, interpreted["caption"])
    ):
        logger.info("mission4 hint unavailable reason=topic")
        return unavailable()
    return interpreted


def generate_hint(round_id: str, context_id: str, summary: str) -> dict:
    return _from_provider(round_id, context_id, summary)
