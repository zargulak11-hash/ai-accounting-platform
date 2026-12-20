"""Startup role-membership check (Module 01.1, N-4): pure tests on synthetic role graphs.

No database and no roles are created. Edges are (member, role): "member belongs to role". The SQL that
gathers the real edges and privileged roles is exercised read-only in
tests/integration/test_audit_and_privileges.py.
"""

import pytest

from app.core.db_privileges import RolePath, privilege_reasons, privileged_role_paths

APP = "finlediq_app"
OWNER = ("owns audit_events",)

# The intended production / test layout (scripts/provision_db_roles.sql, provision_test_db_roles.sql).
SAFE_EDGES = [
    ("finlediq_migrator", "finlediq_owner"),  # migrator may SET ROLE to the owner
    ("finlediq", APP),  # test login may SET ROLE to the app role (reduces its own rights)
    ("finlediq", "finlediq_maintenance"),
    ("pg_monitor", "pg_read_all_stats"),  # predefined memberships that exist on every server
]
PRIVILEGED = {
    "finlediq_owner": OWNER,
    "finlediq_maintenance": ("can execute audit_purge_before()",),
    "finlediq": ("owns the database", "owns audit_events"),
    "postgres": ("is a superuser",),
    "pg_write_all_data": ("can UPDATE/DELETE/TRUNCATE/TRIGGER audit_events",),
    "pg_database_owner": ("owns schema public",),
}


def _paths(edges: list[tuple[str, str]], start: str = APP) -> list[tuple[str, ...]]:
    return [p.roles for p in privileged_role_paths(start, edges, PRIVILEGED)]


class TestSafeConfiguration:
    def test_intended_layout_is_safe(self) -> None:
        assert _paths(SAFE_EDGES) == []

    def test_memberships_pointing_at_the_app_role_are_safe(self) -> None:
        """Other roles may become the app role (that only reduces their rights); the reverse is the danger."""
        edges = [("finlediq_owner", APP), ("postgres", APP), ("finlediq_migrator", APP)]
        assert _paths(edges) == []

    def test_harmless_memberships_are_allowed(self) -> None:
        edges = [(APP, "pg_monitor"), ("pg_monitor", "pg_read_all_stats"), (APP, "reporting")]
        assert _paths(edges) == []


class TestDirectMembership:
    def test_member_of_the_owner_role(self) -> None:
        assert _paths([(APP, "finlediq_owner")]) == [(APP, "finlediq_owner")]

    @pytest.mark.parametrize(
        "role", ["finlediq_maintenance", "finlediq", "postgres", "pg_write_all_data", "pg_database_owner"]
    )
    def test_member_of_any_privileged_role(self, role: str) -> None:
        assert _paths([(APP, role)]) == [(APP, role)]


class TestIndirectMembership:
    def test_through_another_role(self) -> None:
        edges = [(APP, "helper"), ("helper", "finlediq_owner")]
        assert _paths(edges) == [(APP, "helper", "finlediq_owner")]

    def test_through_a_long_chain_and_the_migrator(self) -> None:
        edges = [(APP, "a"), ("a", "b"), ("b", "finlediq_migrator"), *SAFE_EDGES]
        assert _paths(edges) == [(APP, "a", "b", "finlediq_migrator", "finlediq_owner")]

    def test_every_reachable_privileged_role_is_reported_with_the_shortest_path(self) -> None:
        edges = [
            (APP, "helper"),
            ("helper", "finlediq_owner"),
            (APP, "finlediq_owner"),  # shorter path to the same role
            ("finlediq_owner", "postgres"),  # continues past a privileged role
        ]
        assert _paths(edges) == [(APP, "finlediq_owner"), (APP, "finlediq_owner", "postgres")]

    def test_cycles_terminate(self) -> None:
        edges = [(APP, "a"), ("a", "b"), ("b", "a"), ("b", APP), ("b", "finlediq_owner")]
        assert _paths(edges) == [(APP, "a", "b", "finlediq_owner")]


class TestPrivilegeAndOwnershipChanges:
    """Roles that could change the audit table's ownership or privileges count as privileged too."""

    @pytest.mark.parametrize(
        ("flag", "reason"),
        [
            ("superuser", "is a superuser"),
            ("createrole", "has CREATEROLE"),
            ("owns_audit", "owns audit_events"),
            ("owns_audit_function", "owns an audit trigger/purge function"),
            ("owns_schema", "owns schema public"),
            ("owns_database", "owns the database"),
            ("modifies_audit", "can UPDATE/DELETE/TRUNCATE/TRIGGER audit_events"),
            ("grants_audit", "can grant privileges on audit_events"),
            ("purges_audit", "can execute audit_purge_before()"),
        ],
    )
    def test_each_flag_has_a_reason(self, flag: str, reason: str) -> None:
        assert privilege_reasons({flag: True}) == (reason,)

    def test_no_flag_no_reason(self) -> None:
        assert privilege_reasons({"superuser": False, "grants_audit": False}) == ()

    def test_path_to_a_role_with_grant_option_is_reported(self) -> None:
        privileged = {"auditor": privilege_reasons({"grants_audit": True})}
        paths = privileged_role_paths(APP, [(APP, "auditor")], privileged)
        assert paths == [RolePath(roles=(APP, "auditor"), reasons=("can grant privileges on audit_events",))]

    def test_message_names_the_chain_and_the_reason(self) -> None:
        path = RolePath(roles=(APP, "helper", "finlediq_owner"), reasons=OWNER)
        assert path.describe() == (
            "database role finlediq_app can reach role finlediq_owner through role membership "
            "(finlediq_app -> helper -> finlediq_owner), which owns audit_events"
        )
