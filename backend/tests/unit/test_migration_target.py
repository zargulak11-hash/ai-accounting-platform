"""Pure tests for the explicit Alembic target (no database, no network). All URLs here are fake."""

from collections.abc import Mapping
from pathlib import Path

import pytest

from app.core.migration_target import (
    ALLOWED_TARGETS,
    DATABASE_URL_ENV,
    MIGRATION_OWNER_ROLE,
    TEST_DATABASE_URL_ENV,
    MigrationTarget,
    MigrationTargetError,
    configured_database_urls,
    select_migration_role,
    select_migration_target,
)

SECRET = "FAKE-s3cret-pw"
DEV_URL = f"postgresql+psycopg://finlediq:{SECRET}@localhost:5432/finlediq"
TEST_URL = f"postgresql+psycopg://finlediq:{SECRET}@localhost:5432/finlediq_test"
BOTH = {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: TEST_URL}


def _refused(target: str | None, configured: Mapping[str, str | None], fragment: str) -> str:
    with pytest.raises(MigrationTargetError) as info:
        select_migration_target(target, configured)
    message = str(info.value)
    assert fragment in message
    assert SECRET not in message
    assert "postgresql" not in message  # no URL, not even a redacted one
    assert info.value.__cause__ is None
    assert info.value.__suppress_context__ or info.value.__context__ is None
    return message


class TestTargetArgument:
    def test_missing_target_is_refused(self) -> None:
        message = _refused(None, BOTH, "No Alembic target given")
        assert "-x target=<finlediq|finlediq_test>" in message

    @pytest.mark.parametrize("target", ["", "   "])
    def test_empty_target_is_refused(self, target: str) -> None:
        _refused(target, BOTH, "target is empty")

    @pytest.mark.parametrize("target", ["production", "FINLEDIQ", " finlediq", "finlediq_test2", "postgres"])
    def test_unknown_target_is_refused(self, target: str) -> None:
        _refused(target, BOTH, "Unknown Alembic target")

    def test_target_value_is_never_echoed(self) -> None:
        # A URL typed by mistake as the target must not be printed back (it may contain a password).
        _refused(TEST_URL, BOTH, "Unknown Alembic target")

    def test_allowed_targets_are_exactly_the_two_local_databases(self) -> None:
        assert ALLOWED_TARGETS == ("finlediq", "finlediq_test")


class TestSelection:
    def test_development_target_selects_the_application_url(self) -> None:
        selected = select_migration_target("finlediq", BOTH)
        assert (selected.database, selected.source, selected.url) == ("finlediq", DATABASE_URL_ENV, DEV_URL)

    def test_test_target_selects_the_test_url(self) -> None:
        selected = select_migration_target("finlediq_test", BOTH)
        assert (selected.database, selected.source, selected.url) == (
            "finlediq_test",
            TEST_DATABASE_URL_ENV,
            TEST_URL,
        )

    def test_selection_works_when_only_the_matching_url_is_configured(self) -> None:
        only_test = {DATABASE_URL_ENV: None, TEST_DATABASE_URL_ENV: TEST_URL}
        assert select_migration_target("finlediq_test", only_test).url == TEST_URL
        _refused("finlediq", only_test, "is not the database configured in")

    def test_target_not_matching_any_configured_database_is_refused(self) -> None:
        other = TEST_URL.replace("/finlediq_test", "/shop_test")
        message = _refused("finlediq_test", {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: other}, "")
        assert message == (
            "Target 'finlediq_test' is not the database configured in "
            "FINLEDIQ_DATABASE_URL or FINLEDIQ_TEST_DATABASE_URL."
        )

    def test_nothing_configured_is_refused(self) -> None:
        _refused("finlediq", {DATABASE_URL_ENV: None, TEST_DATABASE_URL_ENV: ""}, "is not the database")
        _refused("finlediq", {}, "any configured URL")

    def test_name_match_is_exact_not_a_substring(self) -> None:
        # "finlediq" is a prefix of "finlediq_test": it must still not select the test database.
        _refused("finlediq", {TEST_DATABASE_URL_ENV: TEST_URL}, "is not the database configured in")

    @pytest.mark.parametrize("target", ["finlediq", "finlediq_test"])
    def test_same_database_in_both_urls_is_ambiguous(self, target: str) -> None:
        same = {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: DEV_URL.replace("localhost", "127.0.0.1")}
        _refused(target, same, "name the same database; refusing an ambiguous target")

    def test_query_parameters_are_kept_and_do_not_affect_the_name(self) -> None:
        url = f"{TEST_URL}?sslmode=require&application_name=finlediq"
        selected = select_migration_target(
            "finlediq_test", {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: url}
        )
        assert selected.database == "finlediq_test"
        assert selected.url == url  # returned unchanged, query string included

    @pytest.mark.parametrize(
        "url",
        [
            "postgresql+psycopg://u:p%40ss@db.internal:6543/finlediq_test",  # project driver, encoded pw
            "postgresql://u@localhost/finlediq_test",  # default driver, no port, no password
            "postgresql+psycopg:///finlediq_test?host=/var/run/postgresql",  # unix socket
        ],
    )
    def test_postgresql_url_forms(self, url: str) -> None:
        assert select_migration_target("finlediq_test", {TEST_DATABASE_URL_ENV: url}).url == url


class TestInvalidConfiguration:
    @pytest.mark.parametrize(
        "url",
        [
            f"postgresql+psycopg://finlediq:{SECRET}@localhost:5432",
            f"postgresql+psycopg://finlediq:{SECRET}@localhost:5432/",
        ],
    )
    def test_url_without_database_name_is_refused(self, url: str) -> None:
        _refused(
            "finlediq_test", {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: url}, "has no database name"
        )

    @pytest.mark.parametrize(
        "url",
        [
            f"not a url {SECRET}",
            f"postgresql+psycopg://finlediq:{SECRET}@localhost:notaport/finlediq_test",
            f"://finlediq:{SECRET}@localhost/finlediq_test",
        ],
    )
    def test_malformed_url_is_refused_without_leaking_it(self, url: str) -> None:
        message = _refused("finlediq_test", {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: url}, "")
        assert message == "FINLEDIQ_TEST_DATABASE_URL is not a valid database URL."

    def test_non_postgresql_url_is_refused(self) -> None:
        _refused("finlediq", {DATABASE_URL_ENV: "sqlite:///finlediq"}, "is not a PostgreSQL URL")

    def test_an_invalid_unselected_url_still_blocks(self) -> None:
        # Fail closed: a broken configuration is reported even when the other URL would match.
        _refused("finlediq", {DATABASE_URL_ENV: DEV_URL, TEST_DATABASE_URL_ENV: "garbage"}, "not a valid")


class TestSecrets:
    def test_selected_target_never_shows_its_url(self) -> None:
        selected = select_migration_target("finlediq", BOTH)
        assert SECRET not in repr(selected)
        assert SECRET not in str(selected)
        assert isinstance(selected, MigrationTarget)


class TestConfiguredUrls:
    def test_reads_the_existing_environment_variables(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv(DATABASE_URL_ENV, DEV_URL)
        monkeypatch.setenv(TEST_DATABASE_URL_ENV, TEST_URL)
        assert configured_database_urls() == BOTH

    def test_unset_variables_are_none(self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
        monkeypatch.chdir(tmp_path)  # no .env here
        monkeypatch.delenv(DATABASE_URL_ENV, raising=False)
        monkeypatch.delenv(TEST_DATABASE_URL_ENV, raising=False)
        assert configured_database_urls() == {DATABASE_URL_ENV: None, TEST_DATABASE_URL_ENV: None}


class TestMigrationRole:
    def test_local_runs_need_no_role(self) -> None:
        assert select_migration_role(None, deployed=False) is None

    def test_owner_role_is_accepted_locally_and_deployed(self) -> None:
        assert select_migration_role(MIGRATION_OWNER_ROLE, deployed=False) == MIGRATION_OWNER_ROLE
        assert select_migration_role(MIGRATION_OWNER_ROLE, deployed=True) == MIGRATION_OWNER_ROLE

    def test_deployed_runs_require_the_role(self) -> None:
        with pytest.raises(MigrationTargetError, match="-x role=finlediq_owner"):
            select_migration_role(None, deployed=True)

    @pytest.mark.parametrize(
        "role",
        ["", " ", "postgres", "finlediq_app", "FINLEDIQ_OWNER", 'finlediq_owner"; DROP TABLE users; --'],
    )
    def test_any_other_role_is_refused_without_echoing_it(self, role: str) -> None:
        with pytest.raises(MigrationTargetError) as info:
            select_migration_role(role, deployed=False)
        assert "Unknown migration role" in str(info.value)
        if role.strip():
            assert role not in str(info.value)
