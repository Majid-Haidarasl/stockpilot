"""Problem Details contract (spec §13.2): every error is application/problem+json."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from pydantic import BaseModel

from stockpilot.platform.http.problems import install_problem_handlers, problem
from stockpilot.platform.http.request_context import setup_request_context
from stockpilot.platform.observability.tracing import configure_tracing


class Body(BaseModel):
    quantity: int


def _app() -> FastAPI:
    configure_tracing("stockpilot-test")
    app = FastAPI()
    install_problem_handlers(app)
    setup_request_context(app)

    @app.get("/api/v1/needs-login")
    def needs_login() -> None:
        raise HTTPException(status_code=401, detail="Authentication required")

    @app.get("/api/v1/forbidden")
    def forbidden() -> None:
        raise HTTPException(status_code=403, detail="CSRF validation failed")

    @app.post("/api/v1/items")
    def create(body: Body) -> dict[str, int]:
        return {"quantity": body.quantity}

    @app.get("/api/v1/business")
    def business() -> JSONResponse:
        return problem(status=409, code="INSUFFICIENT_STOCK", title="Insufficient stock")

    return app


def test_unauthenticated_is_problem_json_with_instance_and_trace() -> None:
    resp = TestClient(_app()).get("/api/v1/needs-login", headers={"X-Request-ID": "req-1"})
    assert resp.status_code == 401
    assert resp.headers["content-type"].startswith("application/problem+json")
    body = resp.json()
    assert body["code"] == "UNAUTHENTICATED"
    assert body["status"] == 401
    assert body["type"] == "urn:stockpilot:problem:unauthenticated"
    assert body["instance"] == "/api/v1/needs-login"
    assert len(body["trace_id"]) == 32
    assert resp.headers["X-Trace-ID"] == body["trace_id"]


def test_forbidden_keeps_detail_text() -> None:
    body = TestClient(_app()).get("/api/v1/forbidden").json()
    assert body["code"] == "FORBIDDEN"
    assert body["detail"] == "CSRF validation failed"


def test_unknown_route_is_problem_json_without_generic_detail() -> None:
    resp = TestClient(_app()).get("/api/v1/nope")
    assert resp.status_code == 404
    assert resp.headers["content-type"].startswith("application/problem+json")
    body = resp.json()
    assert body["code"] == "NOT_FOUND"
    assert "detail" not in body


def test_validation_error_lists_fields_not_internals() -> None:
    resp = TestClient(_app()).post("/api/v1/items", json={"quantity": "many"})
    assert resp.status_code == 422
    assert resp.headers["content-type"].startswith("application/problem+json")
    body = resp.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["errors"][0]["field"] == "body.quantity"
    assert "detail" not in body


def test_business_problem_carries_instance_and_trace() -> None:
    body = TestClient(_app()).get("/api/v1/business").json()
    assert body["code"] == "INSUFFICIENT_STOCK"
    assert body["instance"] == "/api/v1/business"
    assert "trace_id" in body


def test_openapi_documents_problem_responses() -> None:
    from stockpilot.platform.http.problems import install_problem_openapi

    app = _app()
    install_problem_openapi(app)

    @app.post("/api/v1/things")
    def create_thing() -> dict[str, int]:
        return {}

    schema = app.openapi()
    assert "ProblemDetails" in schema["components"]["schemas"]
    ops = schema["paths"]["/api/v1/things"]["post"]["responses"]
    for status in ("401", "403", "404", "409", "422", "429"):
        ref = ops[status]["content"]["application/problem+json"]["schema"]["$ref"]
        assert ref == "#/components/schemas/ProblemDetails"
    get_ops = schema["paths"]["/api/v1/needs-login"]["get"]["responses"]
    assert "409" not in get_ops
