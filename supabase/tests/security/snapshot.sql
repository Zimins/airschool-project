-- Catalog query that produced 01_prod_baseline_*.sql (schema only, no rows).
-- Run it read-only against the project (SQL editor or Management API
-- /v1/projects/{ref}/database/query) and paste each JSON field into the file
-- in this order: tables, constraints_local, constraints_fk, indexes, functions,
-- triggers, rls, policies, buckets. The ACL fields are only for comparison with
-- the hand-written privilege section.

WITH tbls AS (
  SELECT c.oid, c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r'
),
cols AS (
  SELECT t.relname, string_agg(
    format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
      CASE WHEN a.attidentity IN ('a','d') THEN ' GENERATED '||CASE a.attidentity WHEN 'a' THEN 'ALWAYS' ELSE 'BY DEFAULT' END||' AS IDENTITY'
           WHEN d.adbin IS NOT NULL THEN ' DEFAULT '||pg_get_expr(d.adbin, d.adrelid) ELSE '' END,
      CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END), E',\n' ORDER BY a.attnum) AS body
  FROM tbls t JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped
  LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
  GROUP BY t.relname
)
SELECT json_build_object(
 'tables', (SELECT string_agg(format(E'CREATE TABLE public.%I (\n%s\n);', relname, body), E'\n' ORDER BY relname) FROM cols),
 'constraints_local', (SELECT string_agg(format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;', t.relname, co.conname, pg_get_constraintdef(co.oid)), E'\n' ORDER BY t.relname, co.contype DESC, co.conname)
     FROM tbls t JOIN pg_constraint co ON co.conrelid=t.oid WHERE co.contype IN ('p','u','c')),
 'constraints_fk', (SELECT string_agg(format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;', t.relname, co.conname, pg_get_constraintdef(co.oid)), E'\n' ORDER BY t.relname, co.conname)
     FROM tbls t JOIN pg_constraint co ON co.conrelid=t.oid WHERE co.contype='f'),
 'functions', (SELECT string_agg(pg_get_functiondef(p.oid)||';', E'\n\n' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'),
 'function_acl', (SELECT string_agg(format('-- %s(%s): %s', p.proname, pg_get_function_identity_arguments(p.oid), coalesce(p.proacl::text,'<default>')), E'\n') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'),
 'triggers', (SELECT string_agg(pg_get_triggerdef(tg.oid)||';', E'\n' ORDER BY c.relname, tg.tgname) FROM pg_trigger tg JOIN pg_class c ON c.oid=tg.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT tg.tgisinternal AND (n.nspname='public' OR (n.nspname='auth' AND c.relname='users'))),
 'rls', (SELECT string_agg(format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', relname), E'\n' ORDER BY relname) FROM tbls WHERE relrowsecurity),
 'policies', (SELECT string_agg(format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;', policyname, schemaname, tablename, permissive, cmd,
        array_to_string(roles, ', '), CASE WHEN qual IS NOT NULL THEN ' USING ('||qual||')' ELSE '' END, CASE WHEN with_check IS NOT NULL THEN ' WITH CHECK ('||with_check||')' ELSE '' END), E'\n' ORDER BY schemaname, tablename, policyname)
     FROM pg_policies WHERE schemaname IN ('public','storage')),
 'table_acl', (SELECT string_agg(format('-- %s: %s', relname, coalesce(c.relacl::text,'<default>')), E'\n' ORDER BY relname) FROM pg_class c JOIN tbls USING (relname) WHERE c.oid=tbls.oid),
 'indexes', (SELECT string_agg(pg_get_indexdef(i.indexrelid)||';', E'\n') FROM pg_index i JOIN tbls t ON t.oid=i.indrelid WHERE NOT i.indisprimary AND NOT EXISTS (SELECT 1 FROM pg_constraint co WHERE co.conindid=i.indexrelid)),
 'buckets', (SELECT string_agg(format('INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES (%L, %L, %s, %s, %L);', id, name, public, coalesce(file_size_limit::text,'NULL'), allowed_mime_types), E'\n') FROM storage.buckets),
 'extensions', (SELECT string_agg(extname||' '||extversion||' in '||n.nspname, ', ') FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace)
);
