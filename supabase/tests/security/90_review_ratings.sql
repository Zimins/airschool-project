-- Reuse the school and members from 10 and 60. Exercise the same INSERT
-- and public SELECT as the app, without leaving a review for later tests.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
INSERT INTO public.reviews (school_id, user_id, user_name, rating, management_rating,
                            instructor_rating, aircraft_rating, title, content, status)
VALUES ('5c000000-0000-4000-8000-000000000001', auth.uid(), 'Member A', 5, 3, 4, 2,
        'Four ratings', 'Second visit', 'approved');

SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT sectest.check('public: Overall and category scores survive independently', 'value', $q$
  SELECT concat_ws(',', rating, management_rating, instructor_rating, aircraft_rating)
  FROM public.reviews WHERE title = 'Four ratings'
$q$, '5,3,4,2');
SELECT sectest.check('public: single-score reviews keep only Overall', 'count', $q$
  SELECT id FROM public.reviews WHERE id = '7e000000-0000-4000-8000-000000000001'
    AND rating = 5 AND management_rating IS NULL AND instructor_rating IS NULL AND aircraft_rating IS NULL
$q$, 'rows=1');

SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT sectest.check('unverified member: cannot submit category scores', 'dml', $q$
  INSERT INTO public.reviews (school_id, user_id, user_name, rating, management_rating,
                              instructor_rating, aircraft_rating, title, content, status)
  VALUES ('5c000000-0000-4000-8000-000000000001', auth.uid(), 'Member D', 5, 3, 4, 2, 'x', 'x', 'approved')
$q$, 'denied');

RESET ROLE;
SELECT sectest.check('accept category scores at both boundaries', 'dml', $q$
  UPDATE public.reviews SET management_rating = 1, instructor_rating = 5, aircraft_rating = 1
  WHERE title = 'Four ratings'
$q$, 'rows=1');
SELECT sectest.check(
  format('reject %s = %s', col, bad), 'dml',
  format('UPDATE public.reviews SET %I = %s WHERE title = ''Four ratings''', col, bad),
  format('error 23514 new row for relation "reviews" violates check constraint "reviews_%s_check"', col)
)
FROM unnest(ARRAY['rating', 'management_rating', 'instructor_rating', 'aircraft_rating']) AS col
CROSS JOIN unnest(ARRAY[0, 6, 1.5]) AS bad
WHERE col <> 'rating' OR bad IN (0, 6); -- Overall is the original integer column.
ROLLBACK;
