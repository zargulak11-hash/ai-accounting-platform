-- FINLEDIQ Mini — roles for verifying role enforcement against the LOCAL TEST database only (Module 01.1).
--
-- STATUS: PROPOSED. Not executed by any tool or test. Run manually after approval, on a LOCAL development
-- server only (never staging/production: there use provision_db_roles.sql).
--
-- WHAT IT DOES (cluster-wide, because roles always are):
--   * creates finlediq_app and finlediq_maintenance as NOLOGIN roles: no password, nobody can sign in as them;
--   * lets the test login switch to them with SET ROLE, WITHOUT inheriting their privileges
--     (INHERIT FALSE, SET TRUE). Switching to them only ever REDUCES what the test login can do.
-- WHAT IT DOES NOT DO: create, alter or grant anything inside any database. No schema, table, function or
-- ownership changes, in finlediq_test or in finlediq.
--
-- Privileges inside finlediq_test then come from migration 0004: the test suite rebuilds finlediq_test
-- (downgrade to base, upgrade to head) at the start of every pytest run, and 0004 grants to these roles once
-- they exist. The development database finlediq is NOT touched by this script or by pytest; it would receive
-- the same grants only when 0004 is next applied to it (a separate, explicit decision).
--
-- Requires: PostgreSQL 16+; a superuser, or a CREATEROLE role (PostgreSQL 16+ gives the creator ADMIN on the new
-- roles, which the GRANTs below need). Run connected to the maintenance database:
--
--   psql -v ON_ERROR_STOP=1 -v test_login=finlediq -U <admin> -d postgres -f scripts/provision_test_db_roles.sql
--
-- "test_login" is the role in FINLEDIQ_TEST_DATABASE_URL. CREATE ROLE fails if a role already exists, and the
-- whole transaction is then rolled back.
--
-- UNDO (as a superuser; DROP OWNED removes the roles' privileges in the database it runs in):
--   psql -U <admin> -d finlediq_test -c "DROP OWNED BY finlediq_app, finlediq_maintenance"
--   (repeat in finlediq ONLY if migration 0004 was applied there after the roles existed)
--   psql -U <admin> -d postgres -c "DROP ROLE finlediq_app; DROP ROLE finlediq_maintenance"

\if :{?test_login}
\else
  \echo 'Set the test login: psql -v test_login=<role in FINLEDIQ_TEST_DATABASE_URL> ...'
  \quit
\endif

BEGIN;

CREATE ROLE finlediq_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE finlediq_maintenance NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

GRANT finlediq_app TO :"test_login" WITH INHERIT FALSE, SET TRUE;
GRANT finlediq_maintenance TO :"test_login" WITH INHERIT FALSE, SET TRUE;

COMMIT;
