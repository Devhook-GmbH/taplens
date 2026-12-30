-- ── Let the `metrics` Edge Function read the snapshot (ADR-0065) ───────────────────────────────
-- 20261227120000_ops_metrics.sql relied on the schema's default privileges for service_role, which
-- this project does not apply to new tables: has_table_privilege('service_role',
-- 'public.ops_metric_values', 'select') is false, so the function's read fails with 42501
-- (permission denied) and the endpoint answers 503 after a valid bearer token. Grant exactly the
-- one privilege it needs; anon and authenticated stay revoked, and only refresh_ops_metrics()
-- (security definer) writes the table.
grant select on table public.ops_metric_values to service_role;
