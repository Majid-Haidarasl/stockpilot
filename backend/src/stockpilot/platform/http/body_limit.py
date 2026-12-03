"""Request body size limit at the HTTP adapter (spec §15.2).

Plain JSON commands are small; only the product-image upload carries a file. The
limit is checked from ``Content-Length`` before the body is read and, for chunked
requests that do not declare a length, while it streams. The edge proxy applies
its own limit in production; this one protects the API when it is reached directly.
"""

from __future__ import annotations

import json
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from stockpilot.platform.observability.context import request_path_var
from stockpilot.platform.observability.tracing import current_ids

_BODY_METHODS = {"POST", "PUT", "PATCH"}
MULTIPART_OVERHEAD_BYTES = 262_144


class _TooLarge(Exception):
    pass


def _problem_body(path: str, limit: int) -> bytes:
    body: dict[str, Any] = {
        "type": "urn:stockpilot:problem:payload-too-large",
        "title": "Request body too large",
        "status": 413,
        "code": "PAYLOAD_TOO_LARGE",
        "detail": f"The request body may not exceed {limit} bytes.",
        "instance": request_path_var.get() or path,
    }
    trace_id, _span = current_ids()
    if trace_id:
        body["trace_id"] = trace_id
    return json.dumps(body).encode("utf-8")


class BodyLimitMiddleware:
    """Pure ASGI middleware; applies to ``/api/v1`` requests that carry a body."""

    def __init__(self, app: ASGIApp, *, json_limit: int, upload_limit: int) -> None:
        self.app = app
        self.json_limit = json_limit
        self.upload_limit = upload_limit

    def _limit_for(self, headers: dict[bytes, bytes]) -> int:
        ctype = headers.get(b"content-type", b"").lower()
        if ctype.startswith(b"multipart/form-data"):
            return self.upload_limit + MULTIPART_OVERHEAD_BYTES
        return self.json_limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] not in _BODY_METHODS
            or not scope["path"].startswith("/api/v1/")
        ):
            await self.app(scope, receive, send)
            return

        headers = {k.lower(): v for k, v in scope["headers"]}
        limit = self._limit_for(headers)
        path = scope["path"]

        async def reject() -> None:
            payload = _problem_body(path, limit)
            await send(
                {
                    "type": "http.response.start",
                    "status": 413,
                    "headers": [
                        (b"content-type", b"application/problem+json"),
                        (b"content-length", str(len(payload)).encode()),
                        (b"connection", b"close"),
                    ],
                }
            )
            await send({"type": "http.response.body", "body": payload})

        declared = headers.get(b"content-length")
        if declared is not None:
            try:
                size = int(declared)
            except ValueError:
                size = 0
            if size > limit:
                await reject()
                return

        received = 0

        async def counting_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise _TooLarge
            return message

        started = False

        async def tracking_send(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, counting_receive, tracking_send)
        except _TooLarge:
            if not started:
                await reject()
