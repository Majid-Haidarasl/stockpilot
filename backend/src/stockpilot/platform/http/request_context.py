"""Request id + server span + one structured access log line per request."""

from __future__ import annotations

import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from opentelemetry.trace import SpanKind
from starlette.middleware.base import BaseHTTPMiddleware

from stockpilot.platform.observability.context import (
    request_id_var,
    request_path_var,
    tenant_id_var,
)
from stockpilot.platform.observability.tracing import current_ids, start_span

REQUEST_ID_HEADER = "X-Request-ID"
_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._\-]{1,64}$")
_TENANT_IN_PATH = re.compile(r"^/api/v1/tenants/([0-9a-fA-F-]{36})(?:/|$)")

access_logger = logging.getLogger("stockpilot.http.access")


def resolve_request_id(incoming: str | None) -> str:
    if incoming and _VALID_REQUEST_ID.match(incoming):
        return incoming
    return uuid.uuid4().hex


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = resolve_request_id(request.headers.get(REQUEST_ID_HEADER))
        rid_token = request_id_var.set(request_id)
        match = _TENANT_IN_PATH.match(request.url.path)
        tenant_token = tenant_id_var.set(match.group(1).lower() if match else None)
        path_token = request_path_var.set(request.url.path)
        started = time.perf_counter()
        try:
            with start_span(
                f"HTTP {request.method}",
                traceparent=request.headers.get("traceparent"),
                kind=SpanKind.SERVER,
                attributes={"http.request.method": request.method},
            ) as span:
                response = await call_next(request)
                route = request.scope.get("route")
                route_path = str(getattr(route, "path", None) or "unmatched")
                span.update_name(f"{request.method} {route_path}")
                span.set_attribute("http.route", route_path)
                span.set_attribute("http.response.status_code", response.status_code)
                trace_id, _span_id = current_ids()
                response.headers[REQUEST_ID_HEADER] = request_id
                if trace_id:
                    response.headers["X-Trace-ID"] = trace_id
                access_logger.info(
                    "request.completed",
                    extra={
                        "http_method": request.method,
                        "route": route_path,
                        "status": response.status_code,
                        "duration_ms": round((time.perf_counter() - started) * 1000, 2),
                    },
                )
                return response
        except Exception:
            access_logger.exception("request.failed", extra={"http_method": request.method})
            raise
        finally:
            request_id_var.reset(rid_token)
            tenant_id_var.reset(tenant_token)
            request_path_var.reset(path_token)


def setup_request_context(app: FastAPI) -> None:
    app.add_middleware(RequestContextMiddleware)
