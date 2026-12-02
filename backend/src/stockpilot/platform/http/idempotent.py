"""HTTP helper that applies the Idempotency-Key contract (spec §10.1) to a command.

Usage inside a route, after permission checks and inside the command's UnitOfWork::

    gate = IdempotencyGate(uow.connection, tenant_id=..., user_id=..., operation="product.create",
                           key=idempotency_key, method="POST", path=path, body=body_dict)
    early = gate.begin()
    if early is not None:
        return early                      # replay, key reused, or in progress
    ...business work...
    return gate.respond(status=201, body=out.model_dump(mode="json"))

Business problems that are final (4xx) can be recorded with ``gate.respond_problem``.
5xx responses are never stored. The record is written in the same transaction as
the business change, so a rollback also discards the idempotency record.
"""

from __future__ import annotations

import json
from typing import Any
from uuid import UUID

from fastapi.responses import JSONResponse
from sqlalchemy.engine import Connection

from stockpilot.platform.http.problems import problem
from stockpilot.platform.persistence.idempotency import (
    IdempotencyInProgress,
    IdempotencyKeyReused,
    IdempotencyStore,
    StoredResponse,
    fingerprint,
)

CONTRACT_VERSION = "v1"
MAX_KEY_LENGTH = 200


def missing_key_problem() -> JSONResponse:
    return problem(
        status=422,
        code="VALIDATION_ERROR",
        title="Idempotency-Key header is required",
    )


def invalid_key(key: str | None) -> bool:
    return not key or len(key) > MAX_KEY_LENGTH or not key.strip()


class IdempotencyGate:
    def __init__(
        self,
        conn: Connection,
        *,
        tenant_id: UUID,
        user_id: UUID,
        operation: str,
        key: str,
        method: str,
        path: str,
        body: dict[str, Any] | None,
    ) -> None:
        self._store = IdempotencyStore(conn)
        self._tenant_id = tenant_id
        self._user_id = user_id
        self._operation = operation
        self._key = key
        self._fp = fingerprint(
            method=method, path=path, contract_version=CONTRACT_VERSION, body=body
        )

    def begin(self) -> JSONResponse | None:
        try:
            prior = self._store.begin(
                tenant_id=self._tenant_id,
                user_id=self._user_id,
                operation=self._operation,
                key=self._key,
                fp=self._fp,
            )
        except IdempotencyKeyReused:
            return problem(
                status=409,
                code="IDEMPOTENCY_KEY_REUSED",
                title="Idempotency-Key reused with a different body",
            )
        except IdempotencyInProgress as exc:
            resp = problem(
                status=409,
                code="IDEMPOTENCY_IN_PROGRESS",
                title="Request with this Idempotency-Key is still in progress",
            )
            resp.headers["Retry-After"] = str(exc.retry_after)
            return resp
        if prior is None:
            return None
        media = "application/problem+json" if prior.status >= 400 else "application/json"
        resp = JSONResponse(status_code=prior.status, content=prior.body, media_type=media)
        resp.headers["Idempotent-Replayed"] = "true"
        return resp

    def respond(self, *, status: int, body: dict[str, Any]) -> JSONResponse:
        if status < 500:
            self._store.complete(
                tenant_id=self._tenant_id,
                user_id=self._user_id,
                operation=self._operation,
                key=self._key,
                response=StoredResponse(status=status, body=body, headers={}),
            )
        return JSONResponse(status_code=status, content=body)

    def respond_problem(self, resp: JSONResponse) -> JSONResponse:
        """Record a final business problem (4xx) and return it unchanged."""
        if 400 <= resp.status_code < 500:
            raw = bytes(resp.body)
            self._store.complete(
                tenant_id=self._tenant_id,
                user_id=self._user_id,
                operation=self._operation,
                key=self._key,
                response=StoredResponse(status=resp.status_code, body=json.loads(raw), headers={}),
            )
        return resp
