-- FINLEDIQ Mini — CLUSTER-WIDE database roles for staging/production (Module 01.1, N-4 / R-3 / R-4).
--
-- STATUS: PROPOSED. Not executed by any tool or test. Run manually, once per PostgreSQL SERVER (cluster), after
-- review and approval by the backend lead (Zarina) and the hosting owner (M-3/M-11).
--
-- SCOPE: roles and role memberships ONLY. PostgreSQL roles belong to the whole cluster, not to one database, so
-- this script creates and changes NO database object: no schema, table, function, ownership or privilege on
-- data. It is run while connected to the "postgres" maintenance database to make that explicit:
--
--   psql -v ON_ERROR_STOP=1 -U <admin> -d postgres -f scripts/provision_db_roles.sql
--
-- Database-specific privileges are a separate step (scripts/grant_db_privileges.sql, or migration 0004 itself).
-- For the local test database use scripts/provision_test_db_roles.sql instead of this file.
--
-- Requires: PostgreSQL 16 or later (GRANT ... WITH INHERIT / SET options); run as a superuser, or as a role with
-- CREATEROLE (PostgreSQL 16+ gives the creating role ADMIN on each role it creates, which the GRANT below needs).
-- CREATE ROLE fails if a role already exists; with ON_ERROR_STOP the whole transaction is rolled back.
--
-- Roles:
--   finlediq_owner        NOLOGIN. Owns the database objects. Nobody signs in as it.
--   finlediq_migrator     LOGIN. Runs Alembic only. It does NOT inherit the owner's privileges; it may only
--                         SET ROLE finlediq_owner, which Alembic does with:  -x role=finlediq_owner
--                         Without that SET ROLE it can create nothing (fail closed), and objects it created
--                         would otherwise be owned by the migrator login instead of finlediq_owner.
--   finlediq_app          LOGIN. The API. DML on business tables, INSERT-only on audit_events (granted per
--                         database by migration 0004, which FAILS in staging/production if this role is missing).
--   finlediq_maintenance  LOGIN. Housekeeping: may execute audit_purge_before(); nothing else on audit_events.
--
-- Passwords are NOT in this file. Set them afterwards with \password <role> in psql, and store them in the
-- secret store of the hosting environment (never in git).
--
-- Database ownership (a SEPARATE, explicit decision, not done here): a NEW deployed database is created owned by
-- the owner role, e.g.  CREATE DATABASE finlediq OWNER finlediq_owner;  Since PostgreSQL 15 the "public" schema
-- belongs to pg_database_owner, so that database owner automatically owns "public" and no ALTER SCHEMA is
-- needed. Existing databases (development: finlediq, finlediq_test) keep their current owner; this script never
-- changes it.

BEGIN;

CREATE ROLE finlediq_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

CREATE ROLE finlediq_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
GRANT finlediq_owner TO finlediq_migrator WITH INHERIT FALSE, SET TRUE;

CREATE ROLE finlediq_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE finlediq_maintenance LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

COMMIT;

-- Next steps (per database, after approval):
--   1. New database owned by finlediq_owner (see above).
--   2. Migrate as finlediq_migrator:  python -m alembic -x target=finlediq -x role=finlediq_owner upgrade head
--      Migration 0004 grants finlediq_app / finlediq_maintenance their privileges in that database.
--      A database that is ALREADY at 0004 gets them from scripts/grant_db_privileges.sql instead.
--   3. Configure the API with FINLEDIQ_DATABASE_URL for finlediq_app. The API refuses to start in
--      staging/production if it is a superuser, owns audit_events, can UPDATE/DELETE/TRUNCATE it, can execute
--      the purge function or can CREATE in schema public.
