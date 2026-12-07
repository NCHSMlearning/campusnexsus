-- The shared set_updated_at() trigger expects every attached table to expose updated_at.
-- chat_sessions previously lacked that column, so closing a conversation raised
-- "record new has no field updated_at" and left stale sessions permanently active.
ALTER TABLE public.chat_sessions
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
