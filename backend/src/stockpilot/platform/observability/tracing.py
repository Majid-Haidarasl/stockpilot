"""OpenTelemetry tracing setup and W3C ``traceparent`` helpers.

Spans are always created (so every request and consumed message has a trace id
for logs). Export is optional: set ``STOCKPILOT_OTEL_EXPORTER=console`` to print
finished spans; the default ``none`` keeps traces in-process only (spec §21.1:
central Collector/Tempo is an optional extension).
"""

from __future__ import annotations

import os
import threading
from collections.abc import Iterator, Mapping
from contextlib import contextmanager

from opentelemetry import context as otel_context
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import ConsoleSpanExporter, SimpleSpanProcessor
from opentelemetry.trace import Span, SpanKind
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

_PROPAGATOR = TraceContextTextMapPropagator()
_LOCK = threading.Lock()
_CONFIGURED = False


def configure_tracing(service_name: str) -> None:
    """Install the SDK tracer provider once per process (idempotent)."""
    global _CONFIGURED
    with _LOCK:
        if _CONFIGURED:
            return
        provider = TracerProvider(resource=Resource.create({"service.name": service_name}))
        if os.environ.get("STOCKPILOT_OTEL_EXPORTER", "none").lower() == "console":
            provider.add_span_processor(SimpleSpanProcessor(ConsoleSpanExporter()))
        trace.set_tracer_provider(provider)
        _CONFIGURED = True


def tracer() -> trace.Tracer:
    return trace.get_tracer("stockpilot")


def current_ids() -> tuple[str | None, str | None]:
    """Return (trace_id, span_id) as lowercase hex for the active span, if valid."""
    ctx = trace.get_current_span().get_span_context()
    if not ctx.is_valid:
        return None, None
    return f"{ctx.trace_id:032x}", f"{ctx.span_id:016x}"


def current_traceparent() -> str | None:
    carrier: dict[str, str] = {}
    _PROPAGATOR.inject(carrier)
    return carrier.get("traceparent")


@contextmanager
def start_span(
    name: str,
    *,
    traceparent: str | None = None,
    kind: SpanKind = SpanKind.INTERNAL,
    attributes: Mapping[str, str | int | bool] | None = None,
) -> Iterator[Span]:
    """Start a span, optionally continuing a remote parent from ``traceparent``."""
    token = None
    if traceparent:
        parent = _PROPAGATOR.extract({"traceparent": traceparent})
        token = otel_context.attach(parent)
    try:
        with tracer().start_as_current_span(name, kind=kind, attributes=attributes) as span:
            yield span
    finally:
        if token is not None:
            otel_context.detach(token)
