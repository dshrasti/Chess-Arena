import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

export interface AppDatabase {
  db: DatabaseSyncType;
  dbPath: string;
  transaction<T>(fn: () => T): T;
  close(): void;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  title TEXT,
  country TEXT,
  bio TEXT,
  blitz_rating INTEGER NOT NULL DEFAULT 1500,
  rapid_rating INTEGER NOT NULL DEFAULT 1500,
  bullet_rating INTEGER NOT NULL DEFAULT 1500,
  classical_rating INTEGER NOT NULL DEFAULT 1500,
  puzzle_rating INTEGER NOT NULL DEFAULT 1500,
  puzzle_streak INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  white_user_id TEXT,
  black_user_id TEXT,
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
  winner_user_id TEXT,
  played_by_user_id TEXT,
  player_color TEXT CHECK (player_color IN ('w', 'b') OR player_color IS NULL),
  move_count INTEGER NOT NULL DEFAULT 0 CHECK (move_count >= 0),
  created_at TEXT NOT NULL,
  FOREIGN KEY (white_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (black_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (winner_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (played_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_games_created_at ON games(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_white_user ON games(white_user_id);
CREATE INDEX IF NOT EXISTS idx_games_black_user ON games(black_user_id);
CREATE INDEX IF NOT EXISTS idx_games_played_by ON games(played_by_user_id);

CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK (format IN ('single_elimination', 'round_robin', 'swiss', 'arena')),
  time_control TEXT NOT NULL,
  prize_pool TEXT NOT NULL DEFAULT '',
  max_participants INTEGER NOT NULL CHECK (max_participants >= 2 AND max_participants <= 512),
  registration_deadline TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'registering' CHECK (status IN ('upcoming', 'registering', 'live', 'completed', 'cancelled')),
  created_by TEXT NOT NULL,
  current_round INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status);
CREATE INDEX IF NOT EXISTS idx_tournaments_starts_at ON tournaments(starts_at);
CREATE INDEX IF NOT EXISTS idx_tournaments_created_by ON tournaments(created_by);

CREATE TABLE IF NOT EXISTS tournament_registrations (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seed INTEGER,
  registered_at TEXT NOT NULL,
  UNIQUE (tournament_id, user_id),
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_treg_tournament ON tournament_registrations(tournament_id);
CREATE INDEX IF NOT EXISTS idx_treg_user ON tournament_registrations(user_id);

CREATE TABLE IF NOT EXISTS tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  round INTEGER NOT NULL CHECK (round >= 1),
  match_number INTEGER NOT NULL CHECK (match_number >= 1),
  white_user_id TEXT,
  black_user_id TEXT,
  winner_user_id TEXT,
  result TEXT CHECK (result IN ('1-0', '0-1', '1/2-1/2', 'bye') OR result IS NULL),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'completed', 'bye')),
  next_match_id TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  FOREIGN KEY (white_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (black_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (winner_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (next_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tmatch_tournament ON tournament_matches(tournament_id, round, match_number);

CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  puzzle_id TEXT NOT NULL,
  solved INTEGER NOT NULL CHECK (solved IN (0, 1)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_user ON puzzle_attempts(user_id, created_at DESC);
`;

export function createDatabase(customPath?: string): AppDatabase {
  const dbPath =
    customPath ||
    process.env.DATABASE_PATH ||
    path.resolve(process.cwd(), 'data', 'chess-arena.db');

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);

  const transaction = <T,>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error if transaction already closed
      }
      throw err;
    }
  };

  return {
    db,
    dbPath,
    transaction,
    close: () => {
      db.close();
    },
  };
}
