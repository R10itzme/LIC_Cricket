import os
import pytest
import requests

BASE_URL = (
    os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    or os.environ.get("EXPO_BACKEND_URL")
    or "https://cricket-team-spin.preview.emergentagent.com"
).rstrip("/")

ADMIN_PASSWORD = "lic2026"


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(autouse=True)
def reset_before_test(api_client):
    """Reset poll before each test for isolation."""
    api_client.post(
        f"{BASE_URL}/api/poll/reset",
        json={"password": ADMIN_PASSWORD},
        timeout=10,
    )
    yield
