"""Database-level tests: constraints, foreign keys and Alembic migration behaviour."""

import uuid

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from alembic import command
from app.models import Base
from tests.conftest import alembic_config
from tests.factories import random_phone

pytestmark = pytest.mark.db

MODULE_01_TABLES = {"users", "auth_sessions", "businesses", "business_settings", "business_members"}
OLD_TABLES = {"companies", "company_settings", "company_memberships"}


def _user(session: Session, phone: str | None = None) -> uuid.UUID:
    user_id = uuid.uuid4()
    session.execute(
        text(
            "INSERT INTO users (id, phone, full_name, preferred_language, password_hash)"
            " VALUES (:id, :phone, 'DB Test', 'tg', 'x')"
        ),
        {"id": user_id, "phone": phone or random_phone()},
    )
    return user_id


def _business(session: Session, created_by: uuid.UUID, **overrides: object) -> uuid.UUID:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "name": "Raw Shop",
        "cc": "TJ",
        "by": created_by,
        "tax": None,
    }
    values.update(overrides)
    session.execute(
        text(
            "INSERT INTO businesses"
            " (id, name, country_code, created_by, tax_identification_number_normalized)"
            " VALUES (:id, :name, :cc, :by, :tax)"
        ),
        values,
    )
    return values["id"]  # type: ignore[return-value]


def _violates(session: Session, constraint: str, sql: str, params: dict[str, object]) -> None:
    with pytest.raises(IntegrityError, match=constraint), session.begin_nested():
        session.execute(text(sql), params)


class TestUserConstraints:
    def test_phone_unique_and_e164(self, db_session: Session) -> None:
        phone = random_phone()
        _user(db_session, phone)
        sql = (
            "INSERT INTO users (id, phone, full_name, preferred_language, password_hash)"
            " VALUES (gen_random_uuid(), :phone, 'X Y', 'tg', 'x')"
        )
        _violates(db_session, "uq_users_phone", sql, {"phone": phone})
        _violates(db_session, "ck_users_phone_e164", sql, {"phone": "992901234567"})

    def test_session_requires_existing_user(self, db_session: Session) -> None:
        _violates(
            db_session,
            "fk_auth_sessions_user_id_users",
            "INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at)"
            " VALUES (gen_random_uuid(), :u, :h, now())",
            {"u": uuid.uuid4(), "h": "a" * 64},
        )


class TestBusinessConstraints:
    def test_creator_must_be_a_user(self, db_session: Session) -> None:
        with pytest.raises(IntegrityError, match="fk_businesses_created_by_users"), db_session.begin_nested():
            _business(db_session, uuid.uuid4())

    def test_country_scoped_unique_tax_id(self, db_session: Session) -> None:
        user = _user(db_session)
        _business(db_session, user, tax="510")
        _business(db_session, user, tax="510", cc="UZ")
        with pytest.raises(IntegrityError, match="uq_businesses_country_tax_id"), db_session.begin_nested():
            _business(db_session, user, tax="510")

    def test_one_owner_per_business_and_role_values(self, db_session: Session) -> None:
        owner, other = _user(db_session), _user(db_session)
        business = _business(db_session, owner)
        sql = (
            "INSERT INTO business_members (id, business_id, user_id, role)"
            " VALUES (gen_random_uuid(), :b, :u, :role)"
        )
        db_session.execute(text(sql), {"b": business, "u": owner, "role": "owner"})
        _violates(
            db_session, "uq_business_members_one_owner", sql, {"b": business, "u": other, "role": "owner"}
        )
        _violates(
            db_session, "ck_business_members_role_valid", sql, {"b": business, "u": other, "role": "admin"}
        )
        _violates(
            db_session,
            "uq_business_members_business_id_user_id",
            sql,
            {"b": business, "u": owner, "role": "seller"},
        )
        _violates(
            db_session,
            "fk_business_members_user_id_users",
            sql,
            {"b": business, "u": uuid.uuid4(), "role": "seller"},
        )

    def test_business_with_members_cannot_be_hard_deleted(self, db_session: Session) -> None:
        owner = _user(db_session)
        business = _business(db_session, owner)
        db_session.execute(
            text(
                "INSERT INTO business_members (id, business_id, user_id, role)"
                " VALUES (gen_random_uuid(), :b, :u, 'owner')"
            ),
            {"b": business, "u": owner},
        )
        _violates(
            db_session,
            "fk_business_members_business_id_businesses",
            "DELETE FROM businesses WHERE id = :b",
            {"b": business},
        )


class TestMigrations:
    def test_models_match_migrations(self, engine: Engine) -> None:
        with engine.connect() as connection:
            context = MigrationContext.configure(
                connection, opts={"compare_type": True, "compare_server_default": True}
            )
            diff = compare_metadata(context, Base.metadata)
        assert diff == []

    def test_full_roundtrip_including_0001_to_0002(self, engine: Engine, database_url: str) -> None:
        cfg = alembic_config(database_url)
        command.downgrade(cfg, "0001_company_tables")
        tables = set(inspect(engine).get_table_names())
        assert tables >= OLD_TABLES
        assert tables.isdisjoint(MODULE_01_TABLES)
        command.downgrade(cfg, "base")
        assert set(inspect(engine).get_table_names()).isdisjoint(OLD_TABLES | MODULE_01_TABLES)
        command.upgrade(cfg, "head")
        tables = set(inspect(engine).get_table_names())
        assert tables >= MODULE_01_TABLES
        assert tables.isdisjoint(OLD_TABLES)

    def test_downgrade_to_0001_with_seller_members(self, engine: Engine, database_url: str) -> None:
        """Regression: seller rows used to violate 0001's restored role check and abort the downgrade.

        Runs in one outer transaction (PostgreSQL DDL is transactional) that is always rolled back, so the
        test database stays at head with no data left behind.
        """
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                session = Session(bind=connection)
                owner, seller = _user(session), _user(session)
                business = _business(session, owner)
                sql = (
                    "INSERT INTO business_members (id, business_id, user_id, role)"
                    " VALUES (gen_random_uuid(), :b, :u, :role)"
                )
                session.execute(text(sql), {"b": business, "u": owner, "role": "owner"})
                session.execute(text(sql), {"b": business, "u": seller, "role": "seller"})
                session.flush()

                cfg = alembic_config(database_url)
                cfg.attributes["connection"] = connection
                command.downgrade(cfg, "0001_company_tables")

                assert MigrationContext.configure(connection).get_current_revision() == "0001_company_tables"
                roles = dict(
                    connection.execute(
                        text("SELECT user_id, role FROM company_memberships WHERE company_id = :c"),
                        {"c": business},
                    ).all()
                )
                assert roles == {owner: "owner", seller: "member"}

                # The 0001 role check is restored, validated and enforced (not weakened).
                validated, definition = connection.execute(
                    text(
                        "SELECT convalidated, pg_get_constraintdef(oid) FROM pg_constraint"
                        " WHERE conname = 'ck_company_memberships_role_valid'"
                    )
                ).one()
                assert validated is True
                assert "'member'" in definition
                assert "'seller'" not in definition
                with (
                    pytest.raises(IntegrityError, match="ck_company_memberships_role_valid"),
                    connection.begin_nested(),
                ):
                    connection.execute(
                        text(
                            "INSERT INTO company_memberships (id, company_id, user_id, role)"
                            " VALUES (gen_random_uuid(), :c, gen_random_uuid(), 'seller')"
                        ),
                        {"c": business},
                    )
            finally:
                transaction.rollback()

        head = ScriptDirectory.from_config(alembic_config(database_url)).get_current_head()
        with engine.connect() as connection:
            assert MigrationContext.configure(connection).get_current_revision() == head
