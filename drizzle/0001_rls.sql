-- Row-Level Security: org isolation as defence in depth (spec D10).
--
-- How it works
--   The app connects as `clausewise_app` (no superuser, no BYPASSRLS). At the
--   start of every transaction it runs
--       SELECT set_config('app.org_id', '<org uuid>', true);
--   The third argument `true` makes the setting LOCAL to the transaction, so a
--   pooled connection handed to the next request (PgBouncer transaction mode,
--   or postgres.js's own pool) never carries the previous tenant's org.
--
-- Fail closed
--   If app.org_id was never set, current_setting(..., true) returns NULL (or ''
--   after a reset), the comparison is NULL, and every policy hides every row.
--
-- What RLS does NOT do here
--   Matter-level access (ethical walls) is enforced in the query WHERE clause
--   via matter_members. RLS answers "which org?", the app answers "which matter?".

CREATE OR REPLACE FUNCTION app_current_org() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint

GRANT EXECUTE ON FUNCTION app_current_org() TO clausewise_app;
--> statement-breakpoint

-- orgs: a tenant can only see its own org row.
ALTER TABLE orgs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON orgs
  USING (id = app_current_org()) WITH CHECK (id = app_current_org());
--> statement-breakpoint

-- Every table with an org_id column gets the same policy.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'matters', 'matter_members',
    'documents', 'document_pages', 'chunks',
    'obligations', 'playbooks', 'playbook_rules', 'reviews', 'findings',
    'approvals', 'audit_log'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_current_org()) WITH CHECK (org_id = app_current_org())',
      t
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- audit_log is append-only for the app: it can write and read, never rewrite history.
REVOKE UPDATE, DELETE ON audit_log FROM clausewise_app;
