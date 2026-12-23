"""Request limits per IP, per player, and for the whole API.

Counters live in Supabase (migration 0008) because Vercel functions don't share
memory. IP addresses are hashed before they are stored.
"""

import hashlib
import logging
import os
import time
from dataclasses import dataclass

from fastapi import HTTPException, Request
from postgrest.exceptions import APIError
from supabase import Client

logger = logging.getLogger("cyber_escape.rate_limit")


@dataclass(frozen=True)
class Limit:
    scope: str  # "ip", "player", or "global"
    max_hits: int
    window_seconds: int


# A whole classroom or hackathon venue can share one IP, so IP limits stay generous.
PLAYER_CREATION = (
    Limit("ip", 30, 10 * 60),
    Limit("global", 600, 60 * 60),
)

# Every Safi hint may call OpenAI up to three times, so these protect the API budget.
SAFI_HINTS = (
    Limit("player", 20, 5 * 60),
    Limit("ip", 200, 10 * 60),
    Limit("global", 1500, 60 * 60),
)

# Free-text chat with Safi: one OpenAI chat call plus two free moderation calls per message.
SAFI_CHAT = (
    Limit("player", 30, 10 * 60),
    Limit("ip", 300, 10 * 60),
    Limit("global", 2000, 60 * 60),
)

PLAYER_CREATION_MESSAGE ="Lots of players are joining right now. Please wait a minute and try again."
SAFI_HINTS_MESSAGE = "Safi needs a short break. Try asking again in a few minutes."
SAFI_CHAT_MESSAGE = "Safi needs a short break from chatting. Try again in a few minutes."


def client_ip(request: Request) -> str:
    # Vercel sets x-forwarded-for itself; elsewhere the header could be forged.
    if os.getenv("VERCEL"):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _bucket_key(scope: str, request: Request, player_id: int | None) -> str | None:
    if scope == "ip":
        return hashlib.sha256(client_ip(request).encode("utf-8")).hexdigest()[:24]
    if scope == "player":
        return None if player_id is None else str(player_id)
    return "all"


def enforce(
    client: Client,
    request: Request,
    name: str,
    limits: tuple[Limit, ...],
    message: str,
    player_id: int | None = None,
) -> None:
    """Count this request and raise 429 when any limit is exceeded."""
    by_bucket = {}
    for limit in limits:
        key = _bucket_key(limit.scope, request, player_id)
        if key is not None:
            by_bucket[f"{name}:{limit.scope}:{key}"] = limit

    try:
        blocked = client.rpc(
            "hit_rate_limits",
            {
                "p_buckets": list(by_bucket),
                "p_limits": [limit.max_hits for limit in by_bucket.values()],
                "p_windows": [limit.window_seconds for limit in by_bucket.values()],
            },
        ).execute().data
    except APIError as error:
        # Fail open (e.g. before migration 0008 runs): a limiter outage must not stop the game.
        logger.warning("rate limit check skipped name=%s code=%s", name, error.code)
        return

    if blocked:
        limit = by_bucket.get(blocked)
        window = limit.window_seconds if limit else 60
        retry_after = window - int(time.time()) % window
        logger.info("rate limited name=%s scope=%s", name, limit.scope if limit else "unknown")
        raise HTTPException(status_code=429, detail=message, headers={"Retry-After": str(retry_after)})
