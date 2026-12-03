-- Checks for migration 080 (Accessibility Statement update, LIGH-575). Run by
-- run.sh after every migration has been applied twice, so it also shows that
-- re-running 080 does nothing. Output: "PASS <label>" / "FAIL <label>: ...".

\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\pset tuples_only on
\pset format unaligned

SELECT CASE WHEN content LIKE 'Preflightnet wants everyone%'
             AND content LIKE '%last updated on December 3, 2026%'
             AND content NOT LIKE '%The Service is **partially conformant**%'
            THEN 'PASS 080 replaces the draft accessibility statement'
            ELSE 'FAIL 080 replaces the draft accessibility statement: ' || left(content, 80) END
FROM public.legal_documents WHERE slug = 'accessibility';

SELECT CASE WHEN effective_date = DATE '2026-12-03' AND updated_by IS NULL
            THEN 'PASS 080 sets the new effective date'
            ELSE 'FAIL 080 sets the new effective date: ' || effective_date || ' / ' || coalesce(updated_by::text, 'null') END
FROM public.legal_documents WHERE slug = 'accessibility';

-- 070's draft is archived once; the second pass of 080 changed nothing.
SELECT CASE WHEN count(*) = 1 AND bool_and(content LIKE '%The Service is **partially conformant**%')
            THEN 'PASS 080 archives the draft once (re-run is a no-op)'
            ELSE 'FAIL 080 archives the draft once (re-run is a no-op): ' || count(*) || ' versions' END
FROM public.legal_document_versions WHERE slug = 'accessibility';
