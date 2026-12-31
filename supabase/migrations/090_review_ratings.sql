-- rating stays the author's Overall score. No defaults or backfill: old
-- reviews and old clients do not have category scores. Use unconstrained
-- numeric so a fractional input fails the CHECK instead of being rounded.
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS management_rating numeric CHECK (management_rating IN (1, 2, 3, 4, 5)),
  ADD COLUMN IF NOT EXISTS instructor_rating numeric CHECK (instructor_rating IN (1, 2, 3, 4, 5)),
  ADD COLUMN IF NOT EXISTS aircraft_rating numeric CHECK (aircraft_rating IN (1, 2, 3, 4, 5));
