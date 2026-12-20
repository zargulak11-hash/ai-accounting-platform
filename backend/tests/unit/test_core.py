"""Core building blocks without a database: config, passwords, tokens, permissions, reference data."""

import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pydantic import ValidationError

from app.core.config import Environment, Settings
from app.core.passwords import hash_password, needs_rehash, password_problem, verify_password
from app.core.permissions import MemberRole, Permission, permissions_for, role_has_permission
from app.core.reference_data import country_name, normalize_currency_code, normalize_identifier
from app.core.tokens import (
    InvalidTokenError,
    TokenExpiredError,
    create_access_token,
    decode_access_token,
    hash_refresh_token,
    new_refresh_token,
)
from tests.conftest import TEST_JWT_SECRET

STRONG_SECRET = "x" * 40


class TestConfig:
    def test_default_environment_is_production_and_requires_secrets(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("FINLEDIQ_ENVIRONMENT", raising=False)
        monkeypatch.delenv("FINLEDIQ_JWT_SECRET", raising=False)
        monkeypatch.delenv("FINLEDIQ_DATABASE_URL", raising=False)
        with pytest.raises(ValidationError, match="DATABASE_URL is required"):
            Settings(_env_file=None)

    @pytest.mark.parametrize("environment", [Environment.STAGING, Environment.PRODUCTION])
    def test_deployed_environments_require_strong_jwt_secret(self, environment: Environment) -> None:
        url = "postgresql+psycopg://u:p@db/finlediq"
        with pytest.raises(ValidationError, match="JWT_SECRET"):
            Settings(environment=environment, database_url=url, jwt_secret="short", _env_file=None)
        # Module 01.1: a separate refresh-token secret is also required when deployed.
        with pytest.raises(ValidationError, match="REFRESH_TOKEN_SECRET"):
            Settings(
                environment=environment,
                database_url=url,
                jwt_secret=STRONG_SECRET,
                refresh_token_secret=None,
                _env_file=None,
            )
        ok = Settings(
            environment=environment,
            database_url=url,
            jwt_secret=STRONG_SECRET,
            refresh_token_secret="y" * 40,
            _env_file=None,
        )
        assert ok.is_deployed

    def test_local_environment_works_without_secrets(self) -> None:
        settings = Settings(environment=Environment.LOCAL, jwt_secret=None, _env_file=None)
        assert not settings.is_deployed


class TestPasswords:
    def test_hash_and_verify(self) -> None:
        hashed = hash_password("Correct-horse-1")
        assert hashed.startswith("$argon2id$")
        assert verify_password(hashed, "Correct-horse-1")
        assert not verify_password(hashed, "wrong-password")
        assert not needs_rehash(hashed)

    def test_verify_rejects_garbage_hash(self) -> None:
        assert not verify_password("not-a-hash", "anything")

    @pytest.mark.parametrize(
        ("password", "fragment"),
        [
            ("short", "at least 8"),
            ("x" * 129, "at most 128"),
            (" leading-space", "spaces"),
            ("aaaaaaaa", "too simple"),
            ("901234567", "phone number"),
        ],
    )
    def test_policy_rejections(self, password: str, fragment: str) -> None:
        problem = password_problem(password, phone="+992901234567")
        assert problem is not None
        assert fragment in problem

    def test_policy_accepts_reasonable_password(self) -> None:
        assert password_problem("Dushanbe-2026", phone="+992901234567") is None


class TestTokens:
    def test_roundtrip(self) -> None:
        user_id, session_id = uuid.uuid4(), uuid.uuid4()
        token, expires_in = create_access_token(user_id, session_id)
        claims = decode_access_token(token)
        assert (claims.user_id, claims.session_id) == (user_id, session_id)
        assert expires_in == 15 * 60

    def test_expired_token(self) -> None:
        token, _ = create_access_token(uuid.uuid4(), uuid.uuid4(), now=datetime.now(UTC) - timedelta(hours=1))
        with pytest.raises(TokenExpiredError):
            decode_access_token(token)

    def test_tampered_or_foreign_tokens_are_rejected(self) -> None:
        token, _ = create_access_token(uuid.uuid4(), uuid.uuid4())
        with pytest.raises(InvalidTokenError):
            decode_access_token(token[:-2] + ("A" if token[-2] != "A" else "B") + token[-1])
        foreign = jwt.encode(
            {"sub": str(uuid.uuid4())}, "another-secret-of-sufficient-length-123", algorithm="HS256"
        )
        with pytest.raises(InvalidTokenError):
            decode_access_token(foreign)

    def test_wrong_token_type_is_rejected(self) -> None:
        now = datetime.now(UTC)
        payload = {
            "iss": "finlediq",
            "sub": str(uuid.uuid4()),
            "sid": str(uuid.uuid4()),
            "type": "refresh",
            "iat": now,
            "exp": now + timedelta(minutes=5),
        }
        with pytest.raises(InvalidTokenError):
            decode_access_token(jwt.encode(payload, TEST_JWT_SECRET, algorithm="HS256"))

    def test_none_algorithm_is_rejected(self) -> None:
        unsigned = jwt.encode({"sub": "x"}, key=None, algorithm="none")
        with pytest.raises(InvalidTokenError):
            decode_access_token(unsigned)

    def test_refresh_tokens_are_random_and_hashed(self) -> None:
        a, b = new_refresh_token(), new_refresh_token()
        assert a != b
        assert len(a) >= 64
        assert len(hash_refresh_token(a)) == 64
        assert hash_refresh_token(a) != a


class TestPermissions:
    def test_owner_has_every_permission(self) -> None:
        assert all(role_has_permission(MemberRole.OWNER, p) for p in Permission)

    def test_owner_permission_list_is_exact(self) -> None:
        assert permissions_for(MemberRole.OWNER) == [
            "business:deactivate",
            "business:read",
            "business:restore",
            "business:update",
            "business_settings:update",
            "member:manage",
            "member:read",
            "product:manage",
            "product:read",
            "product_cost:read",
        ]

    def test_seller_can_only_read_the_business_and_catalog(self) -> None:
        assert permissions_for(MemberRole.SELLER) == ["business:read", "product:read"]
        assert not role_has_permission(MemberRole.SELLER, Permission.MEMBER_READ)
        assert not role_has_permission(MemberRole.SELLER, Permission.PRODUCT_MANAGE)
        assert not role_has_permission(MemberRole.SELLER, Permission.PRODUCT_COST_READ)


class TestReferenceData:
    def test_identifier_normalization(self) -> None:
        assert normalize_identifier("510-012 345") == normalize_identifier("510012345") == "510012345"

    def test_tajikistan_reference_values(self) -> None:
        assert country_name("TJ") == "Tajikistan"
        assert normalize_currency_code("tjs") == "TJS"
