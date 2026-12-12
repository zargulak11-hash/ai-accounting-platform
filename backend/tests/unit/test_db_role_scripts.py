"""Static guards for the role-provisioning SQL (Module 01.1, N-4). No database, nothing is executed.

* Cluster-wide scripts create roles and memberships only: never a schema/table/database change or ownership.
* Memberships are SET-only (no privilege inheritance).
* The per-database grant script is identical to migration 0004's ``_grant_statements()``.
"""

import importlib.util
import re
from pathlib import Path
from types import ModuleType

import pytest

BACKEND = Path(__file__).resolve().parents[2]
SCRIPTS = BACKEND / "scripts"
CLUSTER_SCRIPTS = ("provision_db_roles.sql", "provision_test_db_roles.sql")

# Statements that act on database objects or ownership: forbidden in cluster-wide role scripts.
_DATABASE_LEVEL = re.compile(
    r"\b(ALTER\s+(SCHEMA|TABLE|DATABASE|FUNCTION|DEFAULT\s+PRIVILEGES)|OWNER\s+TO|CREATE\s+(DATABASE|SCHEMA|TABLE)"
    r"|DROP\s|REASSIGN|REVOKE|GRANT\s[^;]*\bON\b|PASSWORD)",
    re.IGNORECASE,
)


def _statements(name: str) -> list[str]:
    """SQL without comments and psql meta-commands, split into normalized statements."""
    lines = [
        line
        for line in (SCRIPTS / name).read_text(encoding="utf-8").splitlines()
        if not line.lstrip().startswith(("--", "\\"))
    ]
    return [" ".join(s.split()) for s in "\n".join(lines).split(";") if s.strip()]


def _migration_0004() -> ModuleType:
    path = BACKEND / "alembic" / "versions" / "20261210_0004_mini_account_security.py"
    spec = importlib.util.spec_from_file_location("migration_0004", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("name", CLUSTER_SCRIPTS)
def test_cluster_scripts_touch_no_database_object(name: str) -> None:
    offending = [s for s in _statements(name) if _DATABASE_LEVEL.search(s)]
    assert offending == []


@pytest.mark.parametrize("name", CLUSTER_SCRIPTS)
def test_cluster_scripts_run_in_one_transaction(name: str) -> None:
    statements = _statements(name)
    assert statements[0] == "BEGIN"
    assert statements[-1] == "COMMIT"


@pytest.mark.parametrize("name", CLUSTER_SCRIPTS)
def test_memberships_are_set_only(name: str) -> None:
    grants = [s for s in _statements(name) if s.upper().startswith("GRANT ")]
    assert grants
    assert all(s.upper().endswith("WITH INHERIT FALSE, SET TRUE") for s in grants)


def test_production_roles_never_inherit_and_are_not_privileged() -> None:
    creates = [s for s in _statements("provision_db_roles.sql") if s.upper().startswith("CREATE ROLE")]
    assert {s.split()[2] for s in creates} == {
        "finlediq_owner",
        "finlediq_migrator",
        "finlediq_app",
        "finlediq_maintenance",
    }
    for statement in creates:
        assert "NOINHERIT" in statement
        assert "NOSUPERUSER" in statement
        assert "NOCREATEROLE" in statement
    owner = next(s for s in creates if s.split()[2] == "finlediq_owner")
    assert " NOLOGIN " in f" {owner} "


def test_test_roles_cannot_sign_in() -> None:
    creates = [s for s in _statements("provision_test_db_roles.sql") if s.upper().startswith("CREATE ROLE")]
    assert {s.split()[2] for s in creates} == {"finlediq_app", "finlediq_maintenance"}
    for statement in creates:
        assert re.search(r"\bNOLOGIN\b", statement)
        assert not re.search(r"(?<!NO)LOGIN\b", statement.replace("NOLOGIN", ""))


def test_grant_script_matches_migration_0004() -> None:
    text = (SCRIPTS / "grant_db_privileges.sql").read_text(encoding="utf-8")
    block = text.split("-- grants (keep in sync with migration 0004 _grant_statements)", 1)[1]
    block = block.split("-- end grants", 1)[0]
    script = [" ".join(s.split()) for s in block.split(";") if s.strip()]
    assert script == list(_migration_0004()._grant_statements())


def test_grant_script_changes_no_ownership_and_creates_no_role() -> None:
    statements = _statements("grant_db_privileges.sql")
    assert statements[0] == "BEGIN"
    assert statements[-1] == "COMMIT"
    for statement in statements:
        assert not re.search(r"\b(OWNER\s+TO|CREATE\s+ROLE|ALTER\s+ROLE|DROP\s|SET\s+ROLE)", statement, re.I)
