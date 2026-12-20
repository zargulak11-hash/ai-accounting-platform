-- FINLEDIQ Mini — DATABASE-SPECIFIC privileges for finlediq_app / finlediq_maintenance (Module 01.1, N-4).
--
-- STATUS: PROPOSED. Not executed by any tool or test. Run manually after review and approval.
--
-- SCOPE: ONE database: the one named with -d. Privileges on tables and functions exist per database, so this
-- script must be run once in every database that should accept the roles. It creates no roles (that is the
-- cluster-wide step: provision_db_roles.sql or provision_test_db_roles.sql) and changes no ownership.
--
-- WHEN: only for a database that is ALREADY at migration 0004 but was migrated before the roles existed (the
-- migration then skips its grant step locally). A database migrated to 0004 AFTER the roles exist already has
-- exactly these privileges from the migration; running this again is harmless (GRANT/REVOKE are idempotent).
--
-- WHO: the owner of the tables (or a superuser). In a deployed database that is finlediq_owner, reached as
-- finlediq_migrator with SET ROLE (below); in the local test database it is the test login itself.
--
--   psql -v ON_ERROR_STOP=1 -U <table owner> -d <database> -f scripts/grant_db_privileges.sql
--
-- The statements below must stay identical to _grant_statements() in migration 0004
-- (tests/unit/test_db_role_scripts.py enforces it).

BEGIN;

-- Deployed databases: uncomment so the objects' owner role issues the grants.
-- SET LOCAL ROLE finlediq_owner;

-- Defensive; already the default since PostgreSQL 15. Requires the schema owner (the database owner).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- grants (keep in sync with migration 0004 _grant_statements)
GRANT USAGE ON SCHEMA public TO finlediq_app, finlediq_maintenance;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, auth_sessions, businesses, business_settings, business_members, product_categories, products, product_barcodes, password_recovery_challenges, password_reset_tokens, rate_limit_buckets TO finlediq_app;
REVOKE ALL ON audit_events FROM finlediq_app;
GRANT INSERT ON audit_events TO finlediq_app;
GRANT EXECUTE ON FUNCTION audit_purge_before(timestamptz) TO finlediq_maintenance;
-- end grants

COMMIT;
