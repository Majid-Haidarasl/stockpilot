"""JSON log format, request id and trace propagation (spec §21.1)."""

from __future__ import annotations

import json
import logging

from fastapi import FastAPI
from fastapi.testclient import TestClient

from stockpilot.platform.http.request_context import resolve_request_id, setup_request_context
from stockpilot.platform.observability.context import request_id_var, tenant_id_var
from stockpilot.platform.observability.logging import JsonFormatter
from stockpilot.platform.observability.tracing import (
    configure_tracing,
    current_ids,
    current_traceparent,
    start_span,
)
from stockpilot.platform.outbox.envelope import build_traceparent

configure_tracing("test")


def _record(msg: str, **extra: object) -> logging.LogRecord:
    record = logging.LogRecord("stockpilot.test", logging.INFO, __file__, 1, msg, None, None)
    for key, value in extra.items():
        setattr(record, key, value)
    return record


def test_json_formatter_has_required_fields_and_masks_secrets() -> None:
    token = request_id_var.set("req-1")
    tenant = tenant_id_var.set("t-1")
    try:
        with start_span("unit"):
            line = JsonFormatter("api").format(_record("hello", password="x", order_ref="O-1"))
            trace_id, _ = current_ids()
    finally:
        request_id_var.reset(token)
        tenant_id_var.reset(tenant)
    data = json.loads(line)
    assert data["message"] == "hello"
    assert data["service"] == "api"
    assert data["level"] == "INFO"
    assert data["request_id"] == "req-1"
    assert data["tenant_id"] == "t-1"
    assert data["trace_id"] == trace_id and len(trace_id or "") == 32
    assert data["password"] == "***"
    assert data["order_ref"] == "O-1"


def test_request_id_is_validated() -> None:
    assert resolve_request_id("abc-123") == "abc-123"
    generated = resolve_request_id("bad value with spaces")
    assert generated != "bad value with spaces" and len(generated) == 32
    assert len(resolve_request_id(None)) == 32


def test_middleware_echoes_request_id_and_continues_incoming_trace() -> None:
    app = FastAPI()
    seen: dict[str, str | None] = {}

    @app.get("/x")
    def endpoint() -> dict[str, bool]:
        seen["request_id"] = request_id_var.get()
        seen["traceparent"] = current_traceparent()
        return {"ok": True}

    setup_request_context(app)
    client = TestClient(app)
    parent_trace = "4bf92f3577b34da6a3ce929d0e0e4736"
    resp = client.get(
        "/x",
        headers={
            "X-Request-ID": "rid-42",
            "traceparent": f"00-{parent_trace}-00f067aa0ba902b7-01",
        },
    )
    assert resp.headers["X-Request-ID"] == "rid-42"
    assert resp.headers["X-Trace-ID"] == parent_trace
    assert seen["request_id"] == "rid-42"
    assert seen["traceparent"] is not None and parent_trace in seen["traceparent"]


def test_outbox_traceparent_round_trip() -> None:
    with start_span("producer"):
        tp = current_traceparent()
    assert tp is not None
    # A full traceparent stored in outbox.trace_id is propagated unchanged.
    assert build_traceparent(tp) == tp
    # Legacy 32-hex trace ids still produce a valid W3C header.
    legacy = build_traceparent("4bf92f3577b34da6a3ce929d0e0e4736")
    assert legacy is not None and legacy.startswith("00-4bf92f3577b34da6a3ce929d0e0e4736-")
