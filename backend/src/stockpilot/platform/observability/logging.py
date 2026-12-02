"""Structured JSON logging (spec §21.1).

Every record carries: ts, level, service, logger, message, request_id, trace_id,
span_id and, when known, tenant_id. Extra fields passed with ``extra={...}`` are
included. Secrets (passwords, tokens, cookies, request bodies) must never be
passed to the logger; a defensive filter masks well-known sensitive keys.
"""

from __future__ import annotations

import json
import logging
import os
import sys
from datetime import UTC, datetime
from typing import Any

from stockpilot.platform.observability.context import request_id_var, tenant_id_var
from stockpilot.platform.observability.tracing import current_ids

_STANDARD_ATTRS = frozenset(
    vars(logging.LogRecord("x", logging.INFO, "x", 0, "x", None, None)).keys()
) | {"message", "asctime", "taskName"}

SENSITIVE_KEYS = frozenset(
    {
        "password",
        "initial_password",
        "new_password",
        "temporary_password",
        "access_token",
        "refresh_token",
        "id_token",
        "token",
        "cookie",
        "authorization",
        "client_secret",
        "secret",
    }
)


class JsonFormatter(logging.Formatter):
    def __init__(self, service: str) -> None:
        super().__init__()
        self._service = service

    def format(self, record: logging.LogRecord) -> str:
        trace_id, span_id = current_ids()
        payload: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "service": self._service,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": request_id_var.get(),
            "trace_id": trace_id,
            "span_id": span_id,
        }
        tenant = tenant_id_var.get()
        if tenant:
            payload["tenant_id"] = tenant
        for key, value in record.__dict__.items():
            if key in _STANDARD_ATTRS or key.startswith("_") or key in payload:
                continue
            payload[key] = "***" if key.lower() in SENSITIVE_KEYS else value
        if record.exc_info:
            payload["exc_info"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str, ensure_ascii=False)


def configure_logging(service: str, *, level: int | str | None = None) -> None:
    """Route all logging to stdout as JSON (or plain text if STOCKPILOT_LOG_FORMAT=text)."""
    resolved = level or os.environ.get("STOCKPILOT_LOG_LEVEL", "INFO")
    handler = logging.StreamHandler(sys.stdout)
    if os.environ.get("STOCKPILOT_LOG_FORMAT", "json").lower() == "text":
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    else:
        handler.setFormatter(JsonFormatter(service))
    handler.set_name("stockpilot")
    root = logging.getLogger()
    for existing in list(root.handlers):
        if existing.get_name() == "stockpilot":
            root.removeHandler(existing)
    root.addHandler(handler)
    root.setLevel(resolved)
    # The request middleware writes one structured access line per request.
    logging.getLogger("uvicorn.access").disabled = True
