"""HTTP tests: web refresh cookie, CSRF, credential-source separation and client types (Module 01.1)."""

from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.auth_transport import PRE_SESSION_COOKIE, REFRESH_COOKIE
from tests.conftest import WEB_ORIGIN, SettingsEnv
from tests.factories import DEFAULT_PASSWORD, random_phone, register

pytestmark = pytest.mark.db

JSON = {"Origin": WEB_ORIGIN, "Content-Type": "application/json", "Sec-Fetch-Site": "same-site"}


def _set_cookies(response: httpx.Response) -> dict[str, str]:
    """name → full Set-Cookie header value."""
    return {h.split("=", 1)[0]: h for h in response.headers.get_list("set-cookie")}


def _cookie_value(response: httpx.Response, name: str) -> str:
    return _set_cookies(response)[name].split(";", 1)[0].split("=", 1)[1]


def _cookie_header(**cookies: str) -> dict[str, str]:
    return {"Cookie": "; ".join(f"{k}={v}" for k, v in cookies.items())}


@dataclass
class WebSession:
    refresh_cookie: str
    csrf_token: str
    access_token: str
    body: dict[str, Any]

    def headers(self, **extra: str) -> dict[str, str]:
        return {
            **JSON,
            **_cookie_header(**{REFRESH_COOKIE: self.refresh_cookie}),
            "X-CSRF-Token": self.csrf_token,
            **extra,
        }


def _pre_session(client: TestClient) -> tuple[str, str]:
    response = client.get("/api/v1/auth/csrf", headers={"Sec-Fetch-Site": "same-site"})
    assert response.status_code == 200, response.text
    return _cookie_value(response, PRE_SESSION_COOKIE), response.json()["csrf_token"]


def _web_login(client: TestClient, phone: str) -> WebSession:
    nonce, csrf = _pre_session(client)
    response = client.post(
        "/api/v1/auth/login",
        json={"phone": phone, "password": DEFAULT_PASSWORD},
        headers={**JSON, **_cookie_header(**{PRE_SESSION_COOKIE: nonce}), "X-CSRF-Token": csrf},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    return WebSession(
        refresh_cookie=_cookie_value(response, REFRESH_COOKIE),
        csrf_token=body["tokens"]["csrf_token"],
        access_token=body["tokens"]["access_token"],
        body=body,
    )


class TestBodyModeDefault:
    def test_stale_cookie_is_ignored_in_body_mode(self, client: TestClient) -> None:
        user = register(client)
        response = client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": user.refresh_token},
            headers=_cookie_header(**{REFRESH_COOKIE: "left-over-from-cookie-mode"}),
        )
        assert response.status_code == 200
        assert response.json()["refresh_token"]

    def test_body_mode_is_unchanged_and_has_no_cookies(self, client: TestClient) -> None:
        user = register(client)
        response = client.post("/api/v1/auth/login", json={"phone": user.phone, "password": DEFAULT_PASSWORD})
        assert response.json()["tokens"]["refresh_token"]
        assert response.json()["tokens"]["csrf_token"] is None
        assert "set-cookie" not in response.headers
        assert client.get("/api/v1/auth/csrf").json()["error"]["code"] == "FEATURE_NOT_AVAILABLE"


class TestCookieSignIn:
    def test_login_sets_host_cookie_and_hides_refresh_token(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        assert web.body["tokens"]["refresh_token"] is None
        assert web.csrf_token
        cookie = _set_cookies(_login_response(client, phone))[REFRESH_COOKIE].lower()
        for attribute in ("httponly", "secure", "samesite=strict", "path=/", "max-age="):
            assert attribute in cookie
        assert "domain=" not in cookie

    def test_sign_in_without_csrf_is_refused(self, cookie_mode: SettingsEnv, client: TestClient) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        payload = {"phone": phone, "password": DEFAULT_PASSWORD}
        no_token = client.post("/api/v1/auth/login", json=payload, headers=JSON)
        assert no_token.status_code == 403
        assert no_token.json()["error"]["code"] == "CSRF_CHECK_FAILED"
        nonce, csrf = _pre_session(client)
        foreign = client.post(
            "/api/v1/auth/login",
            json=payload,
            headers={
                **JSON,
                "Origin": "https://evil.example",
                "X-CSRF-Token": csrf,
                **_cookie_header(**{PRE_SESSION_COOKIE: nonce}),
            },
        )
        assert foreign.status_code == 403

    def test_csrf_endpoint_returns_session_token_for_a_valid_cookie(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        response = client.get(
            "/api/v1/auth/csrf", headers=_cookie_header(**{REFRESH_COOKIE: web.refresh_cookie})
        )
        assert response.json()["csrf_token"] == web.csrf_token
        assert PRE_SESSION_COOKIE not in _set_cookies(response)
        cross_site = client.get("/api/v1/auth/csrf", headers={"Sec-Fetch-Site": "cross-site"})
        assert cross_site.status_code == 403


class TestCookieRefresh:
    def test_cookie_refresh_rotates_cookie_only(self, cookie_mode: SettingsEnv, client: TestClient) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        response = client.post("/api/v1/auth/refresh", json={}, headers=web.headers())
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["refresh_token"] is None
        assert body["csrf_token"] == web.csrf_token  # stable for the session: other tabs keep working
        new_cookie = _cookie_value(response, REFRESH_COOKIE)
        assert new_cookie != web.refresh_cookie

    def test_cookie_credential_never_returns_body_token_even_for_mobile(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        """SEC-23 / C-1: script on the web origin cannot extract the refresh token by claiming 'mobile'."""
        cookie_mode(mobile_clients_enabled="true")
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        response = client.post(
            "/api/v1/auth/refresh", json={}, headers=web.headers(**{"X-Client-Type": "mobile"})
        )
        assert response.status_code == 200
        assert response.json()["refresh_token"] is None
        assert REFRESH_COOKIE in _set_cookies(response)

    def test_cookie_and_body_token_together_are_refused(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        """SEC-24."""
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        response = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": web.refresh_cookie}, headers=web.headers()
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "CONFLICTING_CREDENTIALS"

    @pytest.mark.parametrize(
        ("change", "status", "code"),
        [
            ({"X-CSRF-Token": ""}, 403, "CSRF_CHECK_FAILED"),
            ({"X-CSRF-Token": "0" * 64}, 403, "CSRF_CHECK_FAILED"),
            ({"Origin": "https://evil.example"}, 403, "CSRF_CHECK_FAILED"),
            ({"Origin": "null"}, 403, "CSRF_CHECK_FAILED"),
            ({"Sec-Fetch-Site": "cross-site"}, 403, "CSRF_CHECK_FAILED"),
            # A form-style body never reaches the handler: FastAPI refuses non-JSON bodies first.
            ({"Content-Type": "text/plain"}, 422, "VALIDATION_ERROR"),
        ],
    )
    def test_csrf_failures(
        self, cookie_mode: SettingsEnv, client: TestClient, change: dict[str, str], status: int, code: str
    ) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        response = client.post("/api/v1/auth/refresh", content=b"{}", headers=web.headers(**change))
        assert response.status_code == status
        assert response.json()["error"]["code"] == code
        # The failed attempt did not rotate anything: the real request still works.
        assert client.post("/api/v1/auth/refresh", json={}, headers=web.headers()).status_code == 200

    def test_csrf_token_of_another_session_is_refused(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        phone_a, phone_b = random_phone(), random_phone()
        _register_body_mode_user(client, cookie_mode, phone_a)
        _register_body_mode_user(client, cookie_mode, phone_b)
        a, b = _web_login(client, phone_a), _web_login(client, phone_b)
        response = client.post(
            "/api/v1/auth/refresh", json={}, headers=a.headers(**{"X-CSRF-Token": b.csrf_token})
        )
        assert response.status_code == 403

    def test_invalid_cookie_is_cleared(self, cookie_mode: SettingsEnv, client: TestClient) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        client.post("/api/v1/auth/logout", json={}, headers=web.headers())
        response = client.post("/api/v1/auth/refresh", json={}, headers=web.headers())
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"
        assert "max-age=0" in _set_cookies(response)[REFRESH_COOKIE].lower()

    def test_web_body_tokens_are_refused_in_cookie_mode(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        cookie_mode(auth_cookie_mode="body")
        user = register(client)
        cookie_mode(auth_cookie_mode="cookie")
        response = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert response.status_code == 401


class TestCookieLogout:
    def test_logout_revokes_and_clears(self, cookie_mode: SettingsEnv, client: TestClient) -> None:
        phone = random_phone()
        _register_body_mode_user(client, cookie_mode, phone)
        web = _web_login(client, phone)
        forged = client.post("/api/v1/auth/logout", json={}, headers=web.headers(**{"X-CSRF-Token": "x"}))
        assert forged.status_code == 403  # C-4: a CSRF failure is not hidden behind 204
        response = client.post("/api/v1/auth/logout", json={}, headers=web.headers())
        assert response.status_code == 204
        assert "max-age=0" in _set_cookies(response)[REFRESH_COOKIE].lower()
        me = client.get("/api/v1/me", headers={"Authorization": f"Bearer {web.access_token}"})
        assert me.status_code == 401


class TestTransitionMode:
    def test_both_mode_serves_legacy_and_cookie_clients(
        self, settings_env: SettingsEnv, client: TestClient
    ) -> None:
        settings_env(auth_cookie_mode="both", web_origins=f'["{WEB_ORIGIN}"]')
        user = register(client)  # no CSRF header: legacy body-token client
        assert user.refresh_token
        legacy = client.post("/api/v1/auth/refresh", json={"refresh_token": user.refresh_token})
        assert legacy.status_code == 200
        assert legacy.json()["refresh_token"]
        assert "set-cookie" not in legacy.headers
        web = _web_login(client, user.phone)  # opted in with X-CSRF-Token: cookie only
        assert web.body["tokens"]["refresh_token"] is None


class TestClientTypes:
    def test_mobile_is_unavailable_until_enabled(self, client: TestClient) -> None:
        payload = {"phone": random_phone(), "password": DEFAULT_PASSWORD, "full_name": "Mobile User"}
        response = client.post("/api/v1/auth/register", json=payload, headers={"X-Client-Type": "mobile"})
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "FEATURE_NOT_AVAILABLE"
        bad = client.post("/api/v1/auth/register", json=payload, headers={"X-Client-Type": "tv"})
        assert bad.status_code == 400
        assert bad.json()["error"]["code"] == "UNSUPPORTED_CLIENT_TYPE"

    def test_mobile_uses_body_tokens_without_cookies_or_csrf(
        self, cookie_mode: SettingsEnv, client: TestClient
    ) -> None:
        cookie_mode(mobile_clients_enabled="true")
        mobile = {"X-Client-Type": "mobile"}
        payload = {"phone": random_phone(), "password": DEFAULT_PASSWORD, "full_name": "Mobile User"}
        response = client.post("/api/v1/auth/register", json=payload, headers=mobile)
        assert response.status_code == 201, response.text
        tokens = response.json()["tokens"]
        assert tokens["refresh_token"]
        assert tokens["csrf_token"] is None
        assert "set-cookie" not in response.headers
        refreshed = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}, headers=mobile
        )
        assert refreshed.status_code == 200
        assert refreshed.json()["refresh_token"]
        sessions = client.get(
            "/api/v1/me/sessions", headers={"Authorization": f"Bearer {refreshed.json()['access_token']}"}
        ).json()["items"]
        assert [s["client_type"] for s in sessions] == ["mobile"]


# ----------------------------------------------------------------------------- helpers


def _register_body_mode_user(client: TestClient, settings: SettingsEnv, phone: str) -> None:
    """Create an account through the API (registration itself is covered elsewhere)."""
    settings(auth_cookie_mode="body")
    register(client, phone=phone)
    settings(auth_cookie_mode="cookie", web_origins=f'["{WEB_ORIGIN}"]')


def _login_response(client: TestClient, phone: str) -> httpx.Response:
    nonce, csrf = _pre_session(client)
    response: httpx.Response = client.post(
        "/api/v1/auth/login",
        json={"phone": phone, "password": DEFAULT_PASSWORD},
        headers={**JSON, **_cookie_header(**{PRE_SESSION_COOKIE: nonce}), "X-CSRF-Token": csrf},
    )
    return response
