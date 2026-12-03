"""RFC 9457 problem responses (spec §13.2).

Every error leaves the API as ``application/problem+json`` with a stable ``code``
(clients branch on it, never on the text), ``instance`` (request path) and
``trace_id`` (so a user report can be matched to logs and traces).
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from stockpilot.platform.observability.context import request_path_var
from stockpilot.platform.observability.tracing import current_ids

PROBLEM_MEDIA_TYPE = "application/problem+json"

_STATUS_CODES: dict[int, tuple[str, str]] = {
    400: ("BAD_REQUEST", "Bad request"),
    401: ("UNAUTHENTICATED", "Authentication required"),
    403: ("FORBIDDEN", "Forbidden"),
    404: ("NOT_FOUND", "Not found"),
    405: ("METHOD_NOT_ALLOWED", "Method not allowed"),
    409: ("CONFLICT", "Conflict"),
    413: ("PAYLOAD_TOO_LARGE", "Request body too large"),
    422: ("VALIDATION_ERROR", "Request validation failed"),
    429: ("RATE_LIMITED", "Too many requests"),
}


def problem(
    *,
    status: int,
    code: str,
    title: str,
    detail: str | None = None,
    errors: list[dict[str, Any]] | None = None,
    instance: str | None = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "type": f"urn:stockpilot:problem:{code.lower().replace('_', '-')}",
        "title": title,
        "status": status,
        "code": code,
    }
    if detail:
        body["detail"] = detail
    path = instance or request_path_var.get()
    if path:
        body["instance"] = path
    trace_id, _span_id = current_ids()
    if trace_id:
        body["trace_id"] = trace_id
    if errors:
        body["errors"] = errors
    return JSONResponse(status_code=status, content=body, media_type=PROBLEM_MEDIA_TYPE)


def _field_errors(exc: RequestValidationError) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for err in exc.errors():
        loc = [str(p) for p in err.get("loc", ())]
        out.append({"field": ".".join(loc), "message": str(err.get("msg", "invalid"))})
    return out


def install_problem_handlers(app: FastAPI) -> None:
    """Route framework-raised errors (401/403/404/405, 422) through ``problem``."""

    async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        assert isinstance(exc, StarletteHTTPException)
        code, title = _STATUS_CODES.get(exc.status_code, ("HTTP_ERROR", "HTTP error"))
        detail: str | None = exc.detail if isinstance(exc.detail, str) else None
        # Do not repeat the generic phrase Starlette uses for bare status codes.
        if detail in {None, title, "Not Found", "Method Not Allowed"}:
            detail = None
        resp = problem(
            status=exc.status_code,
            code=code,
            title=title,
            detail=detail,
            instance=request.url.path,
        )
        for key, value in (exc.headers or {}).items():
            resp.headers[key] = value
        return resp

    async def validation_handler(request: Request, exc: Exception) -> JSONResponse:
        assert isinstance(exc, RequestValidationError)
        return problem(
            status=422,
            code="VALIDATION_ERROR",
            title="Request validation failed",
            errors=_field_errors(exc),
            instance=request.url.path,
        )

    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_handler)


_PROBLEM_SCHEMA: dict[str, Any] = {
    "title": "ProblemDetails",
    "description": "RFC 9457 problem details. Clients branch on `code`, not on the text.",
    "type": "object",
    "required": ["type", "title", "status", "code"],
    "properties": {
        "type": {"type": "string", "examples": ["urn:stockpilot:problem:insufficient-stock"]},
        "title": {"type": "string"},
        "status": {"type": "integer"},
        "code": {"type": "string", "examples": ["INSUFFICIENT_STOCK"]},
        "detail": {"type": "string"},
        "instance": {"type": "string", "description": "Request path."},
        "trace_id": {"type": "string", "description": "Trace id, also in logs and X-Trace-ID."},
        "errors": {
            "type": "array",
            "items": {"type": "object", "additionalProperties": True},
            "description": "Per-field or per-line detail, e.g. {sku, requested, available}.",
        },
    },
}

_COMMON_RESPONSES = {
    "401": "No valid session (UNAUTHENTICATED)",
    "403": "Role may not do this, or CSRF/Origin check failed (FORBIDDEN)",
    "404": "Missing, or belongs to another organization (NOT_FOUND)",
    "422": "Invalid input (VALIDATION_ERROR); `errors[]` lists fields",
}
_WRITE_RESPONSES = {
    "409": "Conflict: VERSION_CONFLICT, INSUFFICIENT_STOCK, RESERVATION_EXPIRED, idempotency, ...",
    "429": "Rate limited (RATE_LIMITED); honour Retry-After",
}


def _references(node: Any, target: str) -> bool:
    if isinstance(node, dict):
        return node.get("$ref") == target or any(_references(v, target) for v in node.values())
    if isinstance(node, list):
        return any(_references(v, target) for v in node)
    return False


def add_problem_responses(schema: dict[str, Any]) -> dict[str, Any]:
    """Document the error model on every business operation (spec §13.2)."""
    schemas = schema.setdefault("components", {}).setdefault("schemas", {})
    schemas["ProblemDetails"] = _PROBLEM_SCHEMA
    content = {
        "application/problem+json": {"schema": {"$ref": "#/components/schemas/ProblemDetails"}}
    }
    for path, operations in schema.get("paths", {}).items():
        if not path.startswith("/api/v1/"):
            continue
        for method, operation in operations.items():
            if method not in {"get", "post", "patch", "put", "delete"}:
                continue
            wanted = dict(_COMMON_RESPONSES)
            if method != "get":
                wanted.update(_WRITE_RESPONSES)
            responses = operation.setdefault("responses", {})
            for status, description in wanted.items():
                responses[status] = {"description": description, "content": content}
    for name in ("HTTPValidationError", "ValidationError"):
        if name not in schemas:
            continue
        others = {
            "paths": schema.get("paths", {}),
            "schemas": {k: v for k, v in schemas.items() if k != name},
        }
        if not _references(others, f"#/components/schemas/{name}"):
            del schemas[name]
    return schema


def install_problem_openapi(app: FastAPI) -> None:
    original = app.openapi

    def custom_openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            add_problem_responses(original())
        assert app.openapi_schema is not None
        return app.openapi_schema

    app.openapi = custom_openapi  # type: ignore[method-assign]
