-- Ensure profiles table has a dedicated grace_coins column
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS grace_coins INTEGER DEFAULT 0 NOT NULL;

-- Backfill any existing coins previously persisted in active_session_state JSON
UPDATE public.profiles
SET grace_coins = GREATEST(
  grace_coins,
  COALESCE((active_session_state->>'grace_coins')::INTEGER, 0)
)
WHERE active_session_state ? 'grace_coins';
