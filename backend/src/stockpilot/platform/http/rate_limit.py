"""Per-session rate limit for mutating API commands (spec §15.2).

* Applies to POST/PUT/PATCH/DELETE under ``/api/v1/`` that carry a session cookie.
* Default 60 requests per rolling 60 s per session (``STOCKPILOT_RATE_LIMIT_PER_MINUTE``,
  ``0`` disables). Exceeding it returns ``429 RATE_LIMITED`` with ``Retry-After``.
* In-memory sliding window: acceptable for one API process (spec), state is lost on
  restart and is NOT shared between replicas; documented as a known limit.
* This is a fairness control, not a financial guarantee or concurrency control.
"""

from __future__ import annotations

import hashlib
import math
import threading
import time
from collections import deque
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from stockpilot.platform.http.problems import problem

MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
WINDOW_SECONDS = 60.0


class SlidingWindowLimiter:
    def __init__(
        self,
        limit: int,
        window_seconds: float = WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
        max_keys: int = 50_000,
    ) -> None:
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._max_keys = max_keys

    def hit(self, key: str) -> tuple[bool, int]:
        """Record a hit. Return (allowed, retry_after_seconds)."""
        now = self._clock()
        with self._lock:
            bucket = self._hits.get(key)
            if bucket is None:
                if len(self._hits) >= self._max_keys:
                    self._evict(now)
                bucket = deque()
                self._hits[key] = bucket
            while bucket and now - bucket[0] >= self.window:
                bucket.popleft()
            if len(bucket) >= self.limit:
                retry = max(1, math.ceil(self.window - (now - bucket[0])))
                return False, retry
            bucket.append(now)
            return True, 0

    def _evict(self, now: float) -> None:
        stale = [k for k, b in self._hits.items() if not b or now - b[-1] >= self.window]
        for key in stale:
            del self._hits[key]


class SessionRateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, *, limiter: SlidingWindowLimiter, cookie_name: str) -> None:
        super().__init__(app)
        self._limiter = limiter
        self._cookie = cookie_name

    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        if request.method in MUTATING_METHODS and request.url.path.startswith("/api/v1/"):
            raw = request.cookies.get(self._cookie)
            if raw:
                key = hashlib.sha256(raw.encode("utf-8")).hexdigest()
                allowed, retry_after = self._limiter.hit(key)
                if not allowed:
                    resp = problem(
                        status=429,
                        code="RATE_LIMITED",
                        title="Too many requests",
                        detail=f"Limit is {self._limiter.limit} changes per minute per session.",
                    )
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp
        return await call_next(request)


def setup_rate_limit(app: FastAPI, *, per_minute: int, cookie_name: str) -> None:
    if per_minute <= 0:
        return
    app.add_middleware(
        SessionRateLimitMiddleware,
        limiter=SlidingWindowLimiter(per_minute),
        cookie_name=cookie_name,
    )
