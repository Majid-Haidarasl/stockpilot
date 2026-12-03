"""Per-request / per-task logging context (request id, tenant id)."""

from __future__ import annotations

from contextvars import ContextVar

request_id_var: ContextVar[str | None] = ContextVar("stockpilot_request_id", default=None)
tenant_id_var: ContextVar[str | None] = ContextVar("stockpilot_tenant_id", default=None)
request_path_var: ContextVar[str | None] = ContextVar("stockpilot_request_path", default=None)
