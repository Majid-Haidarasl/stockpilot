"""Keycloak Admin API (client credentials) for org user lifecycle."""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import urlparse

import httpx

from stockpilot.platform.settings import Settings, get_settings

logger = logging.getLogger(__name__)


class KeycloakUserAdminError(Exception):
    """Keycloak Admin API call failed."""


def _realm_from_issuer(issuer: str) -> str:
    path = urlparse(issuer).path.strip("/")
    if path.startswith("realms/"):
        return path.split("/", 1)[1]
    return "stockpilot"


def _admin_base(settings: Settings) -> str:
    base = (settings.keycloak_admin_url or "http://keycloak:8080").rstrip("/")
    realm = settings.keycloak_realm or _realm_from_issuer(settings.oidc_issuer)
    return f"{base}/admin/realms/{realm}"


def _token_endpoint(settings: Settings) -> str:
    base = (settings.keycloak_admin_url or "http://keycloak:8080").rstrip("/")
    realm = settings.keycloak_realm or _realm_from_issuer(settings.oidc_issuer)
    return f"{base}/realms/{realm}/protocol/openid-connect/token"


def resolve_keycloak_admin_client_secret(settings: Settings) -> str:
    if settings.keycloak_admin_client_secret:
        return settings.keycloak_admin_client_secret
    path = settings.keycloak_admin_client_secret_file
    if path.is_file():
        return path.read_text(encoding="utf-8").strip()
    return ""


class KeycloakUserAdmin:
    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._admin_base = _admin_base(self._settings)
        self._token_url = _token_endpoint(self._settings)

    def _client_secret(self) -> str:
        secret = resolve_keycloak_admin_client_secret(self._settings)
        if not secret:
            raise KeycloakUserAdminError("Keycloak user-admin client secret is not configured")
        return secret

    def _access_token(self, client: httpx.Client) -> str:
        resp = client.post(
            self._token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": self._settings.keycloak_admin_client_id,
                "client_secret": self._client_secret(),
            },
        )
        if resp.status_code >= 400:
            logger.warning("keycloak token request failed status=%s", resp.status_code)
            raise KeycloakUserAdminError("Failed to obtain Keycloak admin token")
        data = resp.json()
        token = data.get("access_token")
        if not isinstance(token, str) or not token:
            raise KeycloakUserAdminError("Keycloak admin token missing in response")
        return token

    def _headers(self, token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    def _find_user_by_email(
        self, client: httpx.Client, token: str, email: str
    ) -> dict[str, Any] | None:
        resp = client.get(
            f"{self._admin_base}/users",
            params={"email": email, "exact": "true"},
            headers=self._headers(token),
        )
        if resp.status_code >= 400:
            raise KeycloakUserAdminError(f"Keycloak user lookup failed ({resp.status_code})")
        rows: list[dict[str, Any]] = resp.json()
        if not rows:
            resp = client.get(
                f"{self._admin_base}/users",
                params={"username": email, "exact": "true"},
                headers=self._headers(token),
            )
            if resp.status_code >= 400:
                raise KeycloakUserAdminError(f"Keycloak user lookup failed ({resp.status_code})")
            rows = resp.json()
        return rows[0] if rows else None

    def create_or_get_user(self, *, email: str, display_name: str) -> tuple[str, bool]:
        """Return (Keycloak user id, created_new). Never logs or stores passwords."""
        normalized = email.strip().lower()
        parts = display_name.strip().split(maxsplit=1)
        first_name = parts[0] if parts else normalized.split("@", 1)[0]
        last_name = parts[1] if len(parts) > 1 else ""

        with httpx.Client(timeout=30.0) as client:
            token = self._access_token(client)
            existing = self._find_user_by_email(client, token, normalized)
            if existing is not None:
                user_id = str(existing["id"])
                return user_id, False

            payload: dict[str, Any] = {
                "username": normalized,
                "email": normalized,
                "enabled": True,
                "emailVerified": True,
                "firstName": first_name,
            }
            if last_name:
                payload["lastName"] = last_name

            create = client.post(
                f"{self._admin_base}/users",
                headers=self._headers(token),
                json=payload,
            )
            if create.status_code not in (201, 204):
                if create.status_code == 409:
                    refetch = self._find_user_by_email(client, token, normalized)
                    if refetch is not None:
                        return str(refetch["id"]), False
                logger.warning("keycloak create user failed status=%s", create.status_code)
                raise KeycloakUserAdminError("Failed to create Keycloak user")

            refetch = self._find_user_by_email(client, token, normalized)
            if refetch is None:
                raise KeycloakUserAdminError("Keycloak user created but not found")
            return str(refetch["id"]), True

    def set_temporary_password(self, *, subject: str, password: str) -> None:
        with httpx.Client(timeout=30.0) as client:
            token = self._access_token(client)
            headers = self._headers(token)
            reset = client.put(
                f"{self._admin_base}/users/{subject}/reset-password",
                headers=headers,
                json={"type": "password", "value": password, "temporary": True},
            )
            if reset.status_code not in (204, 200):
                logger.warning(
                    "keycloak reset password failed user=%s status=%s",
                    subject,
                    reset.status_code,
                )
                raise KeycloakUserAdminError("Failed to set Keycloak password")

            user_resp = client.get(
                f"{self._admin_base}/users/{subject}",
                headers=headers,
            )
            if user_resp.status_code >= 400:
                raise KeycloakUserAdminError("Failed to load Keycloak user for required actions")
            user = user_resp.json()
            required = set(user.get("requiredActions") or [])
            required.add("UPDATE_PASSWORD")
            patch = client.put(
                f"{self._admin_base}/users/{subject}",
                headers=headers,
                json={"requiredActions": sorted(required)},
            )
            if patch.status_code not in (204, 200):
                raise KeycloakUserAdminError("Failed to set UPDATE_PASSWORD required action")


def get_keycloak_user_admin() -> KeycloakUserAdmin:
    return KeycloakUserAdmin()
