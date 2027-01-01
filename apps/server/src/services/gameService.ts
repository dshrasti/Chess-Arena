import crypto from 'node:crypto';
import type { RecordedGame } from '@chess-arena/shared';
import type { AppDatabase } from '../db/database.js';
import { HttpError } from '../lib/errors.js';

function mapGameRow(row: Record<string, unknown>): RecordedGame {
  return {
    id: String(row.id),
    whiteUserId: row.white_user_id ? String(row.white_user_id) : null,
    blackUserId: row.black_user_id ? String(row.black_user_id) : null,
    whiteName: String(row.white_name),
    blackName: String(row.black_name),
    timeControl: String(row.time_control),
    category: row.category as RecordedGame['category'],
    mode: row.mode as RecordedGame['mode'],
    result: row.result as RecordedGame['result'],
    termination: String(row.termination),
    pgn: String(row.pgn ?? ''),
    openingEco: row.opening_eco ? String(row.opening_eco) : null,
    openingName: row.opening_name ? String(row.opening_name) : null,
    winnerUserId: row.winner_user_id ? String(row.winner_user_id) : null,
    playedByUserId: row.played_by_user_id ? String(row.played_by_user_id) : null,
    playerColor: row.player_color ? (String(row.player_color) as 'w' | 'b') : null,
    moveCount: Number(row.move_count ?? 0),
    createdAt: String(row.created_at),
  };
}

export class GameService {
  constructor(private readonly database: AppDatabase) {}

  public recordGame(
    input: {
      whiteName: string;
      blackName: string;
      timeControl?: string;
      category?: 'bullet' | 'blitz' | 'rapid' | 'classical';
      mode?: 'local_pvp' | 'local_engine' | 'online';
      result: '1-0' | '0-1' | '1/2-1/2';
      termination: string;
      pgn?: string;
      openingEco?: string | null;
      openingName?: string | null;
      playerColor?: 'w' | 'b' | null;
      moveCount?: number;
      blackUserId?: string | null;
      whiteUserId?: string | null;
    },
    actorUserId: string | null
  ): RecordedGame {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const mode = input.mode ?? 'local_pvp';
    const playerColor = input.playerColor ?? null;

    let whiteUserId = input.whiteUserId ?? null;
    let blackUserId = input.blackUserId ?? null;

    if (actorUserId) {
      if (playerColor === 'w') {
        whiteUserId = actorUserId;
      } else if (playerColor === 'b') {
        blackUserId = actorUserId;
      } else if (mode === 'local_pvp' && !whiteUserId && !blackUserId) {
        whiteUserId = actorUserId;
      }
    }

    let winnerUserId: string | null = null;
    if (input.result === '1-0' && whiteUserId) {
      winnerUserId = whiteUserId;
    } else if (input.result === '0-1' && blackUserId) {
      winnerUserId = blackUserId;
    }

    // Validate optional foreign keys exist if passed
    for (const uid of [whiteUserId, blackUserId]) {
      if (uid) {
        const exists = this.database.db.prepare('SELECT id FROM users WHERE id = ?').get(uid);
        if (!exists) {
          throw new HttpError(400, `Referenced user ${uid} does not exist`, 'INVALID_USER');
        }
      }
    }

    this.database.db
      .prepare(
        `INSERT INTO games (
          id, white_user_id, black_user_id, white_name, black_name,
          time_control, category, mode, result, termination, pgn,
          opening_eco, opening_name, winner_user_id, played_by_user_id,
          player_color, move_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        whiteUserId,
        blackUserId,
        input.whiteName.trim(),
        input.blackName.trim(),
        input.timeControl || '5+3',
        input.category || 'blitz',
        mode,
        input.result,
        input.termination.trim(),
        input.pgn || '',
        input.openingEco || null,
        input.openingName || null,
        winnerUserId,
        actorUserId,
        playerColor,
        Math.max(0, Math.floor(input.moveCount ?? 0)),
        now
      );

    const row = this.database.db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    if (!row) {
      throw new HttpError(500, 'Failed to load recorded game', 'GAME_LOAD_FAILED');
    }
    return mapGameRow(row);
  }

  public listGames(options: { userId?: string; limit?: number } = {}): RecordedGame[] {
    const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
    const rows = options.userId
      ? this.database.db
          .prepare(
            `SELECT * FROM games
             WHERE white_user_id = ? OR black_user_id = ? OR played_by_user_id = ?
             ORDER BY created_at DESC
             LIMIT ?`
          )
          .all(options.userId, options.userId, options.userId, limit)
      : this.database.db
          .prepare('SELECT * FROM games ORDER BY created_at DESC LIMIT ?')
          .all(limit);

    return rows.map(mapGameRow);
  }
}
