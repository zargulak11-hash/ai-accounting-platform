"""Module 01.1 building blocks without a database: refresh-token format, CSRF, client IP, config, SMS."""

import uuid
from typing import Any

import pytest
from pydantic import ValidationError
from starlette.requests import Request

from app.core import refresh_tokens
from app.core.client_ip import mask_ip, resolve_client_ip
from app.core.config import AuthCookieMode, Environment, Settings, SmsProvider
from app.core.csrf import (
    CsrfCheckFailedError,
    check_csrf_token,
    check_request_origin,
    pre_session_csrf_token,
    session_csrf_token,
)
from app.core.sms import FakeSmsSender, SmsMessage
from tests.conftest import WEB_ORIGIN, SettingsEnv, clear_config_caches

STRONG = "z" * 40
URL = "postgresql+psycopg://u:p@db/finlediq"


def _request(headers: dict[str, str]) -> Request:
    scope: dict[str, Any] = {
        "type": "http",
        "method": "POST",
        "path": "/",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
    }
    return Request(scope)


class TestRefreshTokenFormat:
    def test_issue_parse_verify(self) -> None:
        sid, seed = uuid.uuid4(), refresh_tokens.new_family_seed()
        token = refresh_tokens.issue(sid, 3, seed)
        parsed = refresh_tokens.parse(token)
        assert parsed is not None
        assert (parsed.key_version, parsed.session_id, parsed.generation) == (1, sid, 3)
        assert refresh_tokens.verify(parsed, seed)
        assert refresh_tokens.issue(sid, 3, seed) == token  # deterministic per generation
        assert refresh_tokens.issue(sid, 4, seed) != token
        assert not refresh_tokens.looks_like_legacy(token)

    def test_tampering_is_detected(self) -> None:
        sid, seed = uuid.uuid4(), refresh_tokens.new_family_seed()
        parsed = refresh_tokens.parse(refresh_tokens.issue(sid, 0, seed))
        assert parsed is not None
        assert not refresh_tokens.verify(parsed, refresh_tokens.new_family_seed())  # other seed
        bumped = refresh_tokens.ParsedRefreshToken(parsed.key_version, sid, 1, parsed.mac)
        assert not refresh_tokens.verify(bumped, seed)  # other generation, same MAC
        unknown_key = refresh_tokens.ParsedRefreshToken(7, sid, 0, parsed.mac)
        assert not refresh_tokens.verify(unknown_key, seed)

    @pytest.mark.parametrize(
        "token",
        ["", "legacy-opaque-token", "v1.abc.0.xyz", "v1." + "0" * 32 + ".-1." + "A" * 43, "x" * 300],
    )
    def test_malformed_tokens_do_not_parse(self, token: str) -> None:
        assert refresh_tokens.parse(token) is None

    def test_previous_key_still_verifies_after_rotation(
        self, settings_env: SettingsEnv, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """SEC-26: rotating the refresh key does not sign anybody out."""
        sid, seed = uuid.uuid4(), refresh_tokens.new_family_seed()
        settings_env(refresh_token_secret="old-secret-" + "a" * 40, refresh_token_key_version="1")
        old_token = refresh_tokens.issue(sid, 0, seed)
        settings_env(
            refresh_token_secret="new-secret-" + "b" * 40,
            refresh_token_key_version="2",
            refresh_token_previous_secret="old-secret-" + "a" * 40,
            refresh_token_previous_key_version="1",
        )
        parsed = refresh_tokens.parse(old_token)
        assert parsed is not None
        assert refresh_tokens.verify(parsed, seed)
        assert refresh_tokens.issue(sid, 0, seed).startswith("v2.")
        monkeypatch.delenv("FINLEDIQ_REFRESH_TOKEN_PREVIOUS_SECRET")
        monkeypatch.delenv("FINLEDIQ_REFRESH_TOKEN_PREVIOUS_KEY_VERSION")
        clear_config_caches()
        assert not refresh_tokens.verify(parsed, seed)  # previous key retired


class TestCsrf:
    def test_tokens_are_bound_and_distinct(self) -> None:
        a, b = uuid.uuid4(), uuid.uuid4()
        assert session_csrf_token(a) == session_csrf_token(a)
        assert session_csrf_token(a) != session_csrf_token(b)
        assert pre_session_csrf_token("n1") != pre_session_csrf_token("n2")
        assert pre_session_csrf_token(a.hex) != session_csrf_token(a)  # kinds are separated

    def test_origin_fetch_metadata_and_content_type(self, cookie_mode: SettingsEnv) -> None:
        good = {"Origin": WEB_ORIGIN, "Content-Type": "application/json", "Sec-Fetch-Site": "same-site"}
        check_request_origin(_request(good))
        for change in (
            {"Origin": "https://evil.example"},
            {"Origin": WEB_ORIGIN + ".evil.example"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Sec-Fetch-Site": "none"},
            {"Content-Type": "text/plain"},
            {"Content-Type": "application/x-www-form-urlencoded"},
        ):
            with pytest.raises(CsrfCheckFailedError):
                check_request_origin(_request({**good, **change}))
        missing_origin = {k: v for k, v in good.items() if k != "Origin"}
        with pytest.raises(CsrfCheckFailedError):
            check_request_origin(_request(missing_origin))

    def test_header_token_must_match_binding(self) -> None:
        sid = uuid.uuid4()
        check_csrf_token(_request({"X-CSRF-Token": session_csrf_token(sid)}), session_id=sid, pre_nonce=None)
        check_csrf_token(
            _request({"X-CSRF-Token": pre_session_csrf_token("n")}), session_id=None, pre_nonce="n"
        )
        for headers, sid_arg, nonce in (
            ({}, sid, None),
            ({"X-CSRF-Token": session_csrf_token(uuid.uuid4())}, sid, None),
            ({"X-CSRF-Token": pre_session_csrf_token("other")}, None, "n"),
            ({"X-CSRF-Token": session_csrf_token(sid)}, None, None),
        ):
            with pytest.raises(CsrfCheckFailedError):
                check_csrf_token(_request(headers), session_id=sid_arg, pre_nonce=nonce)


class TestClientIp:
    def test_forwarded_for_only_from_trusted_proxies(self, settings_env: SettingsEnv) -> None:
        assert resolve_client_ip("10.0.0.5", "203.0.113.9") == "10.0.0.5"  # no trusted proxies
        settings_env(trusted_proxies='["10.0.0.0/8"]')
        assert resolve_client_ip("10.0.0.5", "203.0.113.9") == "203.0.113.9"
        assert resolve_client_ip("10.0.0.5", "198.51.100.1, 203.0.113.9, 10.0.0.7") == "203.0.113.9"
        assert resolve_client_ip("198.51.100.20", "203.0.113.9") == "198.51.100.20"  # untrusted peer
        assert resolve_client_ip("10.0.0.5", "garbage") == "10.0.0.5"
        assert resolve_client_ip("testclient", None) == "testclient"

    def test_masking(self) -> None:
        assert mask_ip("203.0.113.77") == "203.0.113.x"
        assert mask_ip("2001:db8:1234:5678::1") == "2001:db8:1234::/48"
        assert mask_ip(None) is None


class TestSecurityConfig:
    @pytest.mark.parametrize("origin", ["*", "https://*.finlediq.tj", "app.finlediq.tj", "https://a.tj/path"])
    def test_cors_origins_must_be_exact(self, origin: str) -> None:
        with pytest.raises(ValidationError, match="Invalid origin"):
            Settings(environment=Environment.LOCAL, cors_origins=[origin], _env_file=None)

    def test_cookie_mode_requires_web_origins(self) -> None:
        with pytest.raises(ValidationError, match="WEB_ORIGINS"):
            Settings(
                environment=Environment.LOCAL,
                auth_cookie_mode=AuthCookieMode.COOKIE,
                web_origins=[],
                _env_file=None,
            )

    def test_deployed_rules(self) -> None:
        base: dict[str, Any] = {
            "environment": Environment.PRODUCTION,
            "database_url": URL,
            "jwt_secret": STRONG,
            "_env_file": None,
        }
        with pytest.raises(ValidationError, match="must differ"):
            Settings(**base, refresh_token_secret=STRONG)
        with pytest.raises(ValidationError, match="local development and tests only"):
            Settings(**base, refresh_token_secret="r" * 40, sms_provider=SmsProvider.FAKE)
        settings = Settings(**base, refresh_token_secret="r" * 40)
        assert settings.sms_provider is SmsProvider.DISABLED
        assert settings.auth_cookie_mode is AuthCookieMode.BODY
        assert settings.staff_accounts_enabled is True
        assert settings.api_docs_enabled is False  # OpenAPI hidden when deployed (N-8)
        assert settings.session_idle_timeout_days == 14
        assert settings.refresh_token_ttl_days == 30

    def test_previous_key_settings_come_in_pairs(self) -> None:
        with pytest.raises(ValidationError, match="PREVIOUS"):
            Settings(environment=Environment.LOCAL, refresh_token_previous_secret="x" * 40, _env_file=None)


class TestFakeSms:
    def test_outbox(self) -> None:
        sender = FakeSmsSender()
        sender.send(SmsMessage("+992900000001", "code 123456"))
        assert [m.body for m in sender.messages_to("+992900000001")] == ["code 123456"]
        assert sender.messages_to("+992900000002") == []
