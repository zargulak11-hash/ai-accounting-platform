"""Startup check: the API must not run as, or be able to become, a role that controls the audit log
(Module 01.1, N-4 / R-3).

In staging/production the application connects as ``finlediq_app``, which may INSERT into ``audit_events`` but
not UPDATE, DELETE or TRUNCATE it, does not own any table, cannot execute the audit purge function, cannot
create objects in schema ``public`` (it could otherwise shadow or add tables) and cannot create roles.

It must also not be able to REACH a privileged role through role membership. PostgreSQL lets a member SET
ROLE to, inherit from, or (with ADMIN) grant itself any role it is a member of, directly or through other
roles. The check follows every membership edge in ``pg_auth_members`` regardless of its INHERIT / SET / ADMIN
options: an over-approximation that can only refuse more, never less, and that does not depend on the server
version's rules for those options. A role is privileged when it can change the audit log or who may change it:

* superuser, or CREATEROLE (before PostgreSQL 16 that alone allowed granting itself most roles);
* owner of ``audit_events``, of its trigger or purge function, of schema ``public`` or of the database (a
  schema owner may drop any table in it; the database owner is implicitly a member of the schema owner);
* UPDATE, DELETE, TRUNCATE or TRIGGER on ``audit_events`` (also through predefined roles such as
  ``pg_write_all_data``), or ANY privilege on it WITH GRANT OPTION (it could hand out privileges);
* EXECUTE on ``audit_purge_before`` (the maintenance role).

At startup both the login (``session_user``) and the current role are evaluated: PostgreSQL authorizes
``SET ROLE`` / ``RESET ROLE`` against the login, so the login's own rights and paths count as well.

``create_app`` refuses to start when deployed if any problem is found. Locally and in tests a single owner
role is used and the problems are only logged. Messages name roles only (never secrets).
"""

from collections import deque
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Connection, text

# Privileges of a NAMED role (PostgreSQL's privilege functions accept the role explicitly), so any role can be
# evaluated exactly, whoever runs the query.
_CHECK = text(
    """
    SELECT
        (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'audit_events')
            = :role AS owns_audit,
        has_table_privilege(:role, 'public.audit_events', 'UPDATE') AS can_update,
        has_table_privilege(:role, 'public.audit_events', 'DELETE') AS can_delete,
        has_table_privilege(:role, 'public.audit_events', 'TRUNCATE') AS can_truncate,
        has_function_privilege(:role, 'public.audit_purge_before(timestamptz)', 'EXECUTE') AS can_purge,
        has_schema_privilege(:role, 'public', 'CREATE') AS can_create_in_schema,
        (SELECT rolsuper FROM pg_roles WHERE rolname = :role) AS is_superuser,
        (SELECT rolcreaterole FROM pg_roles WHERE rolname = :role) AS can_create_roles
    """
)

_LABELS = {
    "is_superuser": "is a superuser",
    "can_create_roles": "has CREATEROLE",
    "owns_audit": "owns audit_events",
    "can_update": "can UPDATE audit_events",
    "can_delete": "can DELETE from audit_events",
    "can_truncate": "can TRUNCATE audit_events",
    "can_purge": "can execute audit_purge_before()",
    "can_create_in_schema": "can CREATE objects in schema public",
}

_SESSION_ROLES = text("SELECT session_user AS login, current_user AS current")

# Every membership edge: member -> role (any INHERIT / SET / ADMIN option).
_MEMBERSHIPS = text(
    """
    SELECT m.rolname AS member, r.rolname AS role
    FROM pg_auth_members a
    JOIN pg_roles m ON m.oid = a.member
    JOIN pg_roles r ON r.oid = a.roleid
    """
)

_AUDIT_TABLE_GRANT_OPTIONS = ", ".join(
    f"{p} WITH GRANT OPTION"
    for p in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")
)

# One row per role that is privileged over the audit log, with the reasons (column names) that apply.
_PRIVILEGED_ROLES = text(
    f"""
    WITH audit AS (SELECT oid, relowner FROM pg_class WHERE oid = 'public.audit_events'::regclass),
         sch AS (SELECT oid, nspowner FROM pg_namespace WHERE nspname = 'public'),
         db AS (SELECT datdba FROM pg_database WHERE datname = current_database()),
         audit_functions AS (
             SELECT p.proowner FROM pg_proc p, sch s
             WHERE p.pronamespace = s.oid
               AND p.proname IN ('audit_purge_before', 'audit_events_block_changes')
         ),
         facts AS (
             SELECT
                 r.rolname,
                 r.rolsuper AS superuser,
                 r.rolcreaterole AS createrole,
                 r.oid = audit.relowner AS owns_audit,
                 r.oid IN (SELECT proowner FROM audit_functions) AS owns_audit_function,
                 r.oid = sch.nspowner AS owns_schema,
                 r.oid = db.datdba AS owns_database,
                 has_table_privilege(r.oid, audit.oid, 'UPDATE, DELETE, TRUNCATE, TRIGGER') AS modifies_audit,
                 has_table_privilege(r.oid, audit.oid, '{_AUDIT_TABLE_GRANT_OPTIONS}') AS grants_audit,
                 has_function_privilege(
                     r.oid, 'public.audit_purge_before(timestamptz)'::regprocedure, 'EXECUTE'
                 ) AS purges_audit
             FROM pg_roles r, audit, sch, db
         )
    SELECT * FROM facts
    WHERE superuser OR createrole OR owns_audit OR owns_audit_function OR owns_schema OR owns_database
       OR modifies_audit OR grants_audit OR purges_audit
    """  # noqa: S608 - only a module constant is interpolated
)

_REASONS = {
    "superuser": "is a superuser",
    "createrole": "has CREATEROLE",
    "owns_audit": "owns audit_events",
    "owns_audit_function": "owns an audit trigger/purge function",
    "owns_schema": "owns schema public",
    "owns_database": "owns the database",
    "modifies_audit": "can UPDATE/DELETE/TRUNCATE/TRIGGER audit_events",
    "grants_audit": "can grant privileges on audit_events",
    "purges_audit": "can execute audit_purge_before()",
}


@dataclass(frozen=True, slots=True)
class RolePath:
    """A membership chain from the application role to a privileged role."""

    roles: tuple[str, ...]
    reasons: tuple[str, ...]

    def describe(self) -> str:
        return (
            f"database role {self.roles[0]} can reach role {self.roles[-1]} through role membership "
            f"({' -> '.join(self.roles)}), which {', '.join(self.reasons)}"
        )


def privilege_reasons(row: Mapping[Any, Any]) -> tuple[str, ...]:
    """Human-readable reasons for the true flags of one ``_PRIVILEGED_ROLES`` row."""
    return tuple(reason for key, reason in _REASONS.items() if row.get(key))


def privileged_role_paths(
    start: str, memberships: Iterable[tuple[str, str]], privileged: Mapping[str, tuple[str, ...]]
) -> list[RolePath]:
    """Shortest membership chain from ``start`` to every privileged role reachable from it (pure).

    ``memberships`` holds (member, role) edges. ``start`` itself is not reported: its own privileges are
    checked directly. Traversal continues through privileged roles, so every reachable one is listed.
    """
    graph: dict[str, set[str]] = {}
    for member, role in memberships:
        graph.setdefault(member, set()).add(role)
    seen = {start}
    queue: deque[tuple[str, ...]] = deque([(start,)])
    found: list[RolePath] = []
    while queue:
        path = queue.popleft()
        for role in sorted(graph.get(path[-1], ())):
            if role in seen:
                continue
            seen.add(role)
            extended = (*path, role)
            if role in privileged:
                found.append(RolePath(roles=extended, reasons=privileged[role]))
            queue.append(extended)
    return found


def role_memberships(connection: Connection) -> list[tuple[str, str]]:
    """Every (member, role) edge on the server (read-only; ``pg_auth_members`` is readable by all roles)."""
    return [(row.member, row.role) for row in connection.execute(_MEMBERSHIPS)]


def privileged_roles(connection: Connection) -> dict[str, tuple[str, ...]]:
    """Every role privileged over the audit log in the current database, with its reasons (read-only)."""
    return {
        row["rolname"]: privilege_reasons(row) for row in connection.execute(_PRIVILEGED_ROLES).mappings()
    }


def role_membership_problems(connection: Connection, role: str) -> list[str]:
    """Problems caused by membership paths from ``role`` to privileged roles."""
    paths = privileged_role_paths(role, role_memberships(connection), privileged_roles(connection))
    return [path.describe() for path in paths]


def role_problems(connection: Connection, role: str) -> list[str]:
    """Everything that makes ``role`` unfit to run the API: its own rights and its membership paths.

    Evaluated for the NAMED role (not for whoever runs the query), so a test login can check the real
    application role exactly.
    """
    row = connection.execute(_CHECK, {"role": role}).mappings().one()
    direct = [f"database role {role} {label}" for key, label in _LABELS.items() if row[key]]
    return direct + role_membership_problems(connection, role)


def application_role_problems(connection: Connection) -> list[str]:
    """Startup check for the API's own connection: the LOGIN (``session_user``) and the current role.

    PostgreSQL authorizes ``SET ROLE`` / ``RESET ROLE`` against the login, so a login that may become a
    privileged role is unsafe even when the connection currently runs as a harmless role.
    """
    row = connection.execute(_SESSION_ROLES).one()
    roles = dict.fromkeys((row.login, row.current))  # ordered, without duplicates
    return [problem for role in roles for problem in role_problems(connection, role)]
