"""Database-level tests: constraints, foreign keys and Alembic migration behaviour."""

import uuid
from decimal import Decimal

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
MODULE_02_TABLES = {"product_categories", "products", "product_barcodes"}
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


_PRODUCT_SQL = (
    "INSERT INTO products (id, business_id, category_id, name, unit, selling_price, purchase_price,"
    " created_by, updated_by) VALUES (:id, :b, :c, :name, :unit, :sp, :pp, :u, :u)"
)
_BARCODE_SQL = (
    "INSERT INTO product_barcodes (id, business_id, product_id, barcode, created_by)"
    " VALUES (gen_random_uuid(), :b, :p, :code, :u)"
)
_CATEGORY_SQL = (
    "INSERT INTO product_categories (id, business_id, name, name_normalized) VALUES (:id, :b, :name, :norm)"
)


def _product(session: Session, business: uuid.UUID, user: uuid.UUID, **overrides: object) -> uuid.UUID:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "b": business,
        "c": None,
        "name": "Raw product",
        "unit": "pcs",
        "sp": "7.00",
        "pp": None,
        "u": user,
    }
    values.update(overrides)
    session.execute(text(_PRODUCT_SQL), values)
    return values["id"]  # type: ignore[return-value]


def _category(session: Session, business: uuid.UUID, name: str = "Drinks") -> uuid.UUID:
    category_id = uuid.uuid4()
    session.execute(
        text(_CATEGORY_SQL), {"id": category_id, "b": business, "name": name, "norm": name.lower()}
    )
    return category_id


class TestProductConstraints:
    def _tenants(self, session: Session) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
        user = _user(session)
        return user, _business(session, user), _business(session, user, name="Other Shop")

    def test_price_unit_status_and_name_checks(self, db_session: Session) -> None:
        user, biz, _ = self._tenants(db_session)
        base = {
            "id": uuid.uuid4(),
            "b": biz,
            "c": None,
            "name": "X",
            "unit": "pcs",
            "sp": "1",
            "pp": None,
            "u": user,
        }
        for constraint, override in (
            ("ck_products_selling_price_non_negative", {"sp": "-0.01"}),
            ("ck_products_purchase_price_non_negative", {"pp": "-1"}),
            ("ck_products_unit_valid", {"unit": "ton"}),
            ("ck_products_name_not_blank", {"name": "   "}),
        ):
            _violates(db_session, constraint, _PRODUCT_SQL, {**base, "id": uuid.uuid4(), **override})
        _violates(
            db_session,
            "ck_products_status_valid",
            "UPDATE products SET status = 'deleted' WHERE id = :id",
            {"id": _product(db_session, biz, user)},
        )

    def test_money_is_exact_numeric(self, db_session: Session) -> None:
        user, biz, _ = self._tenants(db_session)
        product = _product(db_session, biz, user, sp="0.1", pp="0.2")
        total: Decimal = db_session.execute(
            text("SELECT selling_price + purchase_price FROM products WHERE id = :id"), {"id": product}
        ).scalar_one()
        assert str(total) == "0.3000"
        column_types = {
            c["name"]: str(c["type"]) for c in inspect(db_session.connection()).get_columns("products")
        }
        assert column_types["selling_price"] == column_types["purchase_price"] == "NUMERIC(19, 4)"

    def test_barcode_unique_per_business_and_format(self, db_session: Session) -> None:
        user, biz, other = self._tenants(db_session)
        p1, p2 = _product(db_session, biz, user), _product(db_session, biz, user, name="Second")
        p_other = _product(db_session, other, user)
        db_session.execute(text(_BARCODE_SQL), {"b": biz, "p": p1, "code": "5449000000996", "u": user})
        db_session.execute(text(_BARCODE_SQL), {"b": other, "p": p_other, "code": "5449000000996", "u": user})
        _violates(
            db_session,
            "uq_product_barcodes_business_id_barcode",
            _BARCODE_SQL,
            {"b": biz, "p": p2, "code": "5449000000996", "u": user},
        )
        for bad in ("12 34", "", "штрих", "tab\there"):  # longer than 64 is stopped by VARCHAR(64) itself
            _violates(
                db_session,
                "ck_product_barcodes_barcode_format",
                _BARCODE_SQL,
                {"b": biz, "p": p2, "code": bad, "u": user},
            )

    def test_sku_unique_per_business_when_present(self, db_session: Session) -> None:
        user, biz, other = self._tenants(db_session)
        sql = "UPDATE products SET sku = :s, sku_normalized = :s WHERE id = :id"
        p1, p2 = _product(db_session, biz, user), _product(db_session, biz, user, name="Second")
        db_session.execute(text(sql), {"s": "COLA-05", "id": p1})
        db_session.execute(text(sql), {"s": "COLA-05", "id": _product(db_session, other, user)})
        _product(db_session, biz, user, name="No SKU 1")
        _product(db_session, biz, user, name="No SKU 2")  # many NULL SKUs are fine
        _violates(db_session, "uq_products_business_sku", sql, {"s": "COLA-05", "id": p2})

    def test_composite_fks_prevent_cross_business_references(self, db_session: Session) -> None:
        user, biz, other = self._tenants(db_session)
        foreign_category = _category(db_session, other)
        foreign_product = _product(db_session, other, user)
        with (
            pytest.raises(IntegrityError, match="fk_products_category_id_product_categories"),
            db_session.begin_nested(),
        ):
            _product(db_session, biz, user, c=foreign_category)
        _violates(
            db_session,
            "fk_product_barcodes_product_id_products",
            _BARCODE_SQL,
            {"b": biz, "p": foreign_product, "code": "123", "u": user},
        )

    def test_category_names_unique_per_business(self, db_session: Session) -> None:
        _, biz, other = self._tenants(db_session)
        _category(db_session, biz)
        _category(db_session, other)
        _violates(
            db_session,
            "uq_product_categories_business_id_name_normalized",
            _CATEGORY_SQL,
            {"id": uuid.uuid4(), "b": biz, "name": "DRINKS", "norm": "drinks"},
        )

    def test_referenced_rows_cannot_be_hard_deleted(self, db_session: Session) -> None:
        user, biz, _ = self._tenants(db_session)
        category = _category(db_session, biz)
        product = _product(db_session, biz, user, c=category)
        db_session.execute(text(_BARCODE_SQL), {"b": biz, "p": product, "code": "42", "u": user})
        _violates(
            db_session,
            "fk_products_category_id_product_categories",
            "DELETE FROM product_categories WHERE id = :id",
            {"id": category},
        )
        _violates(
            db_session,
            "fk_product_barcodes_product_id_products",
            "DELETE FROM products WHERE id = :id",
            {"id": product},
        )
        _violates(
            db_session,
            r"fk_product(s|_categories)_business_id_businesses",  # whichever FK PostgreSQL checks first
            "DELETE FROM businesses WHERE id = :id",
            {"id": biz},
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
        command.downgrade(cfg, "0002_mini_business_access")
        tables = set(inspect(engine).get_table_names())
        assert tables >= MODULE_01_TABLES
        assert tables.isdisjoint(MODULE_02_TABLES)  # 0003 downgrade removes only the catalog tables
        command.downgrade(cfg, "0001_company_tables")
        tables = set(inspect(engine).get_table_names())
        assert tables >= OLD_TABLES
        assert tables.isdisjoint(MODULE_01_TABLES)
        command.downgrade(cfg, "base")
        assert set(inspect(engine).get_table_names()).isdisjoint(
            OLD_TABLES | MODULE_01_TABLES | MODULE_02_TABLES
        )
        command.upgrade(cfg, "head")
        tables = set(inspect(engine).get_table_names())
        assert tables >= MODULE_01_TABLES | MODULE_02_TABLES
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
                roles: dict[uuid.UUID, str] = dict(
                    connection.execute(
                        text("SELECT user_id, role FROM company_memberships WHERE company_id = :c"),
                        {"c": business},
                    ).all()
                )
                assert roles == {owner: "owner", seller: "member"}

                # The 0001 role check is restored, validated and enforced (not weakened).
                constraint = connection.execute(
                    text(
                        "SELECT convalidated, pg_get_constraintdef(oid) FROM pg_constraint"
                        " WHERE conname = 'ck_company_memberships_role_valid'"
                    )
                ).one()
                validated: bool = constraint[0]
                definition: str = constraint[1]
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

    def test_head_is_0003(self, engine: Engine) -> None:
        with engine.connect() as connection:
            version: str = connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "0003_mini_products_barcodes"
