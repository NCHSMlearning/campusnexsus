-- Permit JPEG evidence snapshots in the existing private proctoring bucket.
-- Preserve existing video/webm and any other configured MIME types.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY(
  SELECT DISTINCT mime
  FROM unnest(COALESCE(allowed_mime_types, ARRAY[]::text[]) || ARRAY['image/jpeg']::text[]) AS mime
  ORDER BY mime
)
WHERE id = 'proctoring';
