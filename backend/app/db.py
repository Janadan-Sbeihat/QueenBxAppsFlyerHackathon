import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import Client, create_client

# Secrets live in the repo-root .env, which git ignores.
load_dotenv(Path(__file__).resolve().parents[2] / ".env")


def _project_url(url: str) -> str:
    # The SDK adds /rest/v1 itself, so accept the URL with or without it.
    url = url.strip().rstrip("/")
    return url.removesuffix("/rest/v1")


def _create() -> Client:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SECRET_KEY")
    if not url or not key:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_SECRET_KEY in the repo-root .env file")
    return create_client(_project_url(url), key)


_client: Client | None = None


def get_supabase() -> Client:
    global _client
    if _client is None:
        _client = _create()
    return _client


class _LazyClient:
    """Connects on first use so tests can import the app without secrets."""

    def __getattr__(self, name):
        return getattr(get_supabase(), name)


# Server-side client with the secret key: it bypasses RLS, so never expose it to the browser.
supabase: Client = _LazyClient()
