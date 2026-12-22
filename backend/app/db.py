from functools import lru_cache
import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import Client, create_client


class DatabaseNotConfigured(RuntimeError):
    pass


def load_env() -> None:
    """Load the repo-root .env for every store, including memory mode."""
    load_dotenv(Path(__file__).resolve().parents[2] / ".env")


def _project_url(url: str) -> str:
    url = url.strip().rstrip("/")
    return url.removesuffix("/rest/v1")


@lru_cache(maxsize=1)
def get_supabase() -> Client:
    """Create the server-only Supabase client on first database use."""
    load_env()
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SECRET_KEY")
    if not url or not key:
        raise DatabaseNotConfigured("Supabase is not configured; set SUPABASE_URL and SUPABASE_SECRET_KEY")
    return create_client(_project_url(url), key)
