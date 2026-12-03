"""Request body size limit (spec §15.2)."""

from __future__ import annotations

from collections.abc import Iterator

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from stockpilot.platform.http.body_limit import BodyLimitMiddleware
from stockpilot.platform.http.problems import install_problem_handlers


def _client(json_limit: int = 100, upload_limit: int = 1000) -> TestClient:
    app = FastAPI()
    install_problem_handlers(app)
    app.add_middleware(BodyLimitMiddleware, json_limit=json_limit, upload_limit=upload_limit)

    @app.post("/api/v1/echo")
    async def echo(request: Request) -> dict[str, int]:
        return {"bytes": len(await request.body())}

    @app.post("/other")
    async def other(request: Request) -> dict[str, int]:
        return {"bytes": len(await request.body())}

    return TestClient(app)


def test_small_json_body_passes() -> None:
    resp = _client().post("/api/v1/echo", content=b"x" * 100)
    assert resp.status_code == 200
    assert resp.json() == {"bytes": 100}


def test_declared_oversize_json_body_is_413_problem() -> None:
    resp = _client().post("/api/v1/echo", content=b"x" * 101)
    assert resp.status_code == 413
    assert resp.headers["content-type"].startswith("application/problem+json")
    body = resp.json()
    assert body["code"] == "PAYLOAD_TOO_LARGE"
    assert body["status"] == 413
    assert body["instance"] == "/api/v1/echo"


def test_chunked_oversize_body_is_413_before_handler_finishes() -> None:
    def chunks() -> Iterator[bytes]:
        for _ in range(5):
            yield b"y" * 40

    resp = _client().post("/api/v1/echo", content=chunks())
    assert resp.status_code == 413
    assert resp.json()["code"] == "PAYLOAD_TOO_LARGE"


def test_multipart_gets_the_upload_limit() -> None:
    resp = _client(json_limit=100, upload_limit=1000).post(
        "/api/v1/echo",
        content=b"z" * 900,
        headers={"content-type": "multipart/form-data; boundary=x"},
    )
    assert resp.status_code == 200


def test_paths_outside_api_are_not_limited() -> None:
    resp = _client().post("/other", content=b"x" * 5000)
    assert resp.status_code == 200
