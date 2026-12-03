"""FastAPI application factory."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from stockpilot.bootstrap.health import router as health_router
from stockpilot.modules.access.adapters.inbound.audit_routes import router as audit_router
from stockpilot.modules.access.adapters.inbound.auth_routes import router as auth_router
from stockpilot.modules.access.adapters.inbound.member_routes import router as member_router
from stockpilot.modules.catalog.adapters.inbound.image_routes import router as catalog_images_router
from stockpilot.modules.catalog.adapters.inbound.routes import router as catalog_router
from stockpilot.modules.inventory.adapters.inbound.routes import router as inventory_router
from stockpilot.modules.notifications.adapters.inbound.routes import (
    router as notifications_router,
)
from stockpilot.modules.sales.adapters.inbound.customer_routes import router as customer_router
from stockpilot.modules.sales.adapters.inbound.dashboard_routes import router as dashboard_router
from stockpilot.modules.sales.adapters.inbound.order_routes import router as order_router
from stockpilot.platform.http.body_limit import BodyLimitMiddleware
from stockpilot.platform.http.problems import install_problem_handlers, install_problem_openapi
from stockpilot.platform.http.rate_limit import setup_rate_limit
from stockpilot.platform.http.request_context import setup_request_context
from stockpilot.platform.observability.http_metrics import setup_http_metrics
from stockpilot.platform.observability.logging import configure_logging
from stockpilot.platform.observability.tracing import configure_tracing
from stockpilot.platform.settings import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging("api")
    configure_tracing("stockpilot-api")
    app = FastAPI(title="StockPilot API", version="1.0.0")
    app.state.settings = settings
    install_problem_handlers(app)
    install_problem_openapi(app)
    # Innermost: reject oversized bodies before a route reads them.
    app.add_middleware(
        BodyLimitMiddleware,
        json_limit=settings.max_body_bytes,
        upload_limit=settings.image_max_bytes,
    )
    setup_rate_limit(
        app,
        per_minute=settings.rate_limit_per_minute,
        cookie_name=settings.session_cookie_name,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    # Middleware always; internal :8001 bind only when STOCKPILOT_API_METRICS_ENABLED.
    setup_http_metrics(
        app,
        enabled=settings.api_metrics_enabled,
        port=settings.api_metrics_port,
    )
    # Added last => outermost: every response (incl. 429/CORS) gets X-Request-ID.
    setup_request_context(app)
    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(member_router)
    app.include_router(audit_router)
    app.include_router(catalog_router)
    app.include_router(catalog_images_router)
    app.include_router(customer_router)
    app.include_router(order_router)
    app.include_router(dashboard_router)
    app.include_router(inventory_router)
    app.include_router(notifications_router)
    return app


app = create_app()
