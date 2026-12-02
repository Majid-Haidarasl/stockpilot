"""TestClient that sends a fresh Idempotency-Key on every POST/PATCH unless given.

Most integration tests are not about idempotency; this keeps them focused while
the API requires the header on every business command (spec §10.1).
"""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient


class IdemClient(TestClient):
    def _with_key(self, kwargs: dict[str, Any]) -> dict[str, Any]:
        headers = dict(kwargs.pop("headers", None) or {})
        headers.setdefault("Idempotency-Key", str(uuid4()))
        kwargs["headers"] = headers
        return kwargs

    def post(self, url: Any, **kwargs: Any) -> Any:  # type: ignore[override]
        return super().post(url, **self._with_key(kwargs))

    def patch(self, url: Any, **kwargs: Any) -> Any:  # type: ignore[override]
        return super().patch(url, **self._with_key(kwargs))
