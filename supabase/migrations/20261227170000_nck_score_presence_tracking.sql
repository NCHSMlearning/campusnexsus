-- Track which NCK clinical columns were actually entered.
-- Legacy clients stored empty inputs as numeric zero; only non-zero values can
-- be unambiguously backfilled. A zero counts only when explicitly present.
ALTER TABLE public.nck_marks
  ADD COLUMN IF NOT EXISTS score_presence text[] NOT NULL DEFAULT ARRAY[]::text[];

UPDATE public.nck_marks m
SET score_presence = COALESCE((
  SELECT array_agg(e.key ORDER BY e.key)
  FROM jsonb_each(m.scores) AS e(key,value)
  WHERE jsonb_typeof(e.value) = 'number'
    AND (e.value #>> '{}') ~ '^-?[0-9]+(\\.[0-9]+)?$'
    AND (e.value #>> '{}')::numeric <> 0
), ARRAY[]::text[])
WHERE jsonb_typeof(m.scores) = 'object'
  AND cardinality(m.score_presence) = 0;
