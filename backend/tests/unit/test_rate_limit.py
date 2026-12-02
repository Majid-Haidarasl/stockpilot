"""Per-session rate limit (spec §15.2)."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from stockpilot.platform.http.rate_limit import SlidingWindowLimiter, setup_rate_limit


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_limiter_allows_limit_then_blocks_with_retry_after() -> None:
    clock = FakeClock()
    limiter = SlidingWindowLimiter(3, window_seconds=60, clock=clock)
    assert [limiter.hit("s")[0] for _ in range(3)] == [True, True, True]
    allowed, retry = limiter.hit("s")
    assert allowed is False
    assert 1 <= retry <= 60


def test_window_slides() -> None:
    clock = FakeClock()
    limiter = SlidingWindowLimiter(2, window_seconds=60, clock=clock)
    limiter.hit("s")
    clock.now += 30
    limiter.hit("s")
    assert limiter.hit("s")[0] is False
    clock.now += 31  # first hit is now older than 60 s
    assert limiter.hit("s")[0] is True


def test_sessions_are_independent() -> None:
    limiter = SlidingWindowLimiter(1, clock=FakeClock())
    assert limiter.hit("a")[0] is True
    assert limiter.hit("b")[0] is True
    assert limiter.hit("a")[0] is False


def _app(limit: int) -> TestClient:
    app = FastAPI()

    @app.post("/api/v1/things")
    def create() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/api/v1/things")
    def read() -> dict[str, bool]:
        return {"ok": True}

    setup_rate_limit(app, per_minute=limit, cookie_name="sid")
    return TestClient(app)


def test_middleware_returns_429_problem_after_60_mutations() -> None:
    client = _app(60)
    client.cookies.set("sid", "session-a")
    for _ in range(60):
        assert client.post("/api/v1/things").status_code == 200
    blocked = client.post("/api/v1/things")
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "RATE_LIMITED"
    assert int(blocked.headers["Retry-After"]) >= 1
    # Reads are not limited; another session is not affected.
    assert client.get("/api/v1/things").status_code == 200
    client.cookies.set("sid", "session-b")
    assert client.post("/api/v1/things").status_code == 200


def test_requests_without_session_are_not_counted() -> None:
    client = _app(1)
    for _ in range(5):
        assert client.post("/api/v1/things").status_code == 200


def test_zero_disables_limit() -> None:
    client = _app(0)
    client.cookies.set("sid", "s")
    for _ in range(5):
        assert client.post("/api/v1/things").status_code == 200
