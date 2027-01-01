-- Chess Arena Initial PostgreSQL Schema for Supabase
-- Note: Local development defaults to Node built-in SQLite (apps/server/src/db/database.ts).
-- Apply this migration when deploying against Supabase PostgreSQL.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE CHECK (char_length(username) BETWEEN 3 AND 32),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 64),
  password_hash TEXT,
  title TEXT,
  country TEXT,
  bio TEXT,
  blitz_rating INTEGER NOT NULL DEFAULT 1500,
  rapid_rating INTEGER NOT NULL DEFAULT 1500,
  bullet_rating INTEGER NOT NULL DEFAULT 1500,
  classical_rating INTEGER NOT NULL DEFAULT 1500,
  puzzle_rating INTEGER NOT NULL DEFAULT 1500,
  puzzle_streak INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  white_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  black_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  white_name TEXT NOT NULL,
  black_name TEXT NOT NULL,
  time_control TEXT NOT NULL DEFAULT '5+3',
  category TEXT NOT NULL DEFAULT 'blitz' CHECK (category IN ('bullet', 'blitz', 'rapid', 'classical')),
  mode TEXT NOT NULL DEFAULT 'local_pvp' CHECK (mode IN ('local_pvp', 'local_engine', 'online')),
  result TEXT NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
  termination TEXT NOT NULL,
  pgn TEXT NOT NULL DEFAULT '',
  opening_eco TEXT,
  opening_name TEXT,
  winner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  played_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  player_color TEXT CHECK (player_color IN ('w', 'b')),
  move_count INTEGER NOT NULL DEFAULT 0 CHECK (move_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_games_created_at ON public.games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_white_user ON public.games(white_user_id);
CREATE INDEX IF NOT EXISTS idx_games_black_user ON public.games(black_user_id);
CREATE INDEX IF NOT EXISTS idx_games_played_by ON public.games(played_by_user_id);

CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK (format IN ('single_elimination', 'round_robin', 'swiss', 'arena')),
  time_control TEXT NOT NULL,
  prize_pool TEXT NOT NULL DEFAULT '',
  max_participants INTEGER NOT NULL CHECK (max_participants BETWEEN 2 AND 512),
  registration_deadline TIMESTAMPTZ NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'registering' CHECK (status IN ('upcoming', 'registering', 'live', 'completed', 'cancelled')),
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  current_round INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tournaments_status ON public.tournaments(status);
CREATE INDEX IF NOT EXISTS idx_tournaments_starts_at ON public.tournaments(starts_at);

CREATE TABLE IF NOT EXISTS public.tournament_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  seed INTEGER,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_treg_tournament ON public.tournament_registrations(tournament_id);
CREATE INDEX IF NOT EXISTS idx_treg_user ON public.tournament_registrations(user_id);

CREATE TABLE IF NOT EXISTS public.tournament_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  round INTEGER NOT NULL CHECK (round >= 1),
  match_number INTEGER NOT NULL CHECK (match_number >= 1),
  white_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  black_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  winner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  result TEXT CHECK (result IN ('1-0', '0-1', '1/2-1/2', 'bye')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'completed', 'bye')),
  next_match_id UUID REFERENCES public.tournament_matches(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tmatch_tournament ON public.tournament_matches(tournament_id, round, match_number);

CREATE TABLE IF NOT EXISTS public.puzzle_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  solved BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row-Level Security
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.puzzle_attempts ENABLE ROW LEVEL SECURITY;

-- Public read policies (non-sensitive columns enforced via API/views)
CREATE POLICY "Public tournaments read" ON public.tournaments FOR SELECT USING (true);
CREATE POLICY "Public registrations read" ON public.tournament_registrations FOR SELECT USING (true);
CREATE POLICY "Public matches read" ON public.tournament_matches FOR SELECT USING (true);
CREATE POLICY "Public games read" ON public.games FOR SELECT USING (true);
CREATE POLICY "Users manage own registrations" ON public.tournament_registrations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Creators manage tournaments" ON public.tournaments
  FOR UPDATE USING (auth.uid() = created_by);
CREATE POLICY "Authenticated create tournaments" ON public.tournaments
  FOR INSERT WITH CHECK (auth.uid() = created_by);
