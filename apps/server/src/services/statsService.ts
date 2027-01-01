import crypto from 'node:crypto';
import type { ArenaStats, LeaderboardEntry, PlayerStats } from '@chess-arena/shared';
import type { AppDatabase } from '../db/database.js';

export class StatsService {
  constructor(
    private readonly database: AppDatabase,
    private readonly getOnlineCount: () => number
  ) {}

  public getPlayerStats(userId: string): PlayerStats {
    const gameRows = this.database.db
      .prepare(
        `SELECT result, white_user_id, black_user_id, player_color, played_by_user_id, opening_eco, opening_name
         FROM games
         WHERE white_user_id = ? OR black_user_id = ? OR played_by_user_id = ?`
      )
      .all(userId, userId, userId);

    let wins = 0;
    let losses = 0;
    let draws = 0;
    const openingMap = new Map<string, { eco: string; name: string; games: number; wins: number }>();

    for (const row of gameRows) {
      const result = String(row.result);
      const isWhite =
        row.white_user_id === userId || (row.played_by_user_id === userId && row.player_color === 'w');
      const isBlack =
        row.black_user_id === userId || (row.played_by_user_id === userId && row.player_color === 'b');

      let won = false;
      if (result === '1/2-1/2') {
        draws++;
      } else if ((result === '1-0' && isWhite) || (result === '0-1' && isBlack)) {
        wins++;
        won = true;
      } else if (isWhite || isBlack) {
        losses++;
      }

      if (row.opening_eco && row.opening_name) {
        const eco = String(row.opening_eco);
        const name = String(row.opening_name);
        const key = `${eco}:${name}`;
        const existing = openingMap.get(key) || { eco, name, games: 0, wins: 0 };
        existing.games++;
        if (won) existing.wins++;
        openingMap.set(key, existing);
      }
    }

    const gamesPlayed = wins + losses + draws;
    const winRate = gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;

    let favoriteOpening: PlayerStats['favoriteOpening'] = null;
    for (const entry of openingMap.values()) {
      if (!favoriteOpening || entry.games > favoriteOpening.games) {
        favoriteOpening = {
          eco: entry.eco,
          name: entry.name,
          games: entry.games,
          wins: entry.wins,
          winRate: entry.games > 0 ? Math.round((entry.wins / entry.games) * 100) : 0,
        };
      }
    }

    const tournamentsPlayedRow = this.database.db
      .prepare('SELECT COUNT(DISTINCT tournament_id) AS count FROM tournament_registrations WHERE user_id = ?')
      .get(userId);

    // Count completed tournaments where this user has the top match wins/points
    const completedTournamentRows = this.database.db
      .prepare(
        `SELECT DISTINCT t.id
         FROM tournaments t
         JOIN tournament_registrations r ON r.tournament_id = t.id
         WHERE t.status = 'completed' AND r.user_id = ?`
      )
      .all(userId);

    let tournamentWins = 0;
    for (const tRow of completedTournamentRows) {
      const tid = String(tRow.id);
      const matchRows = this.database.db
        .prepare('SELECT white_user_id, black_user_id, winner_user_id, result FROM tournament_matches WHERE tournament_id = ?')
        .all(tid);

      const scores = new Map<string, number>();
      for (const m of matchRows) {
        if (m.result === '1-0' && m.white_user_id) {
          const uid = String(m.white_user_id);
          scores.set(uid, (scores.get(uid) || 0) + 1);
        } else if (m.result === '0-1' && m.black_user_id) {
          const uid = String(m.black_user_id);
          scores.set(uid, (scores.get(uid) || 0) + 1);
        } else if (m.result === '1/2-1/2') {
          if (m.white_user_id) {
            const uid = String(m.white_user_id);
            scores.set(uid, (scores.get(uid) || 0) + 0.5);
          }
          if (m.black_user_id) {
            const uid = String(m.black_user_id);
            scores.set(uid, (scores.get(uid) || 0) + 0.5);
          }
        } else if (m.result === 'bye' && m.winner_user_id) {
          const uid = String(m.winner_user_id);
          scores.set(uid, (scores.get(uid) || 0) + 1);
        }
      }

      if (scores.size > 0) {
        let topUser: string | null = null;
        let topScore = -1;
        for (const [uid, score] of scores.entries()) {
          if (score > topScore) {
            topScore = score;
            topUser = uid;
          }
        }
        if (topUser === userId && topScore > 0) {
          tournamentWins++;
        }
      }
    }

    return {
      userId,
      gamesPlayed,
      wins,
      losses,
      draws,
      winRate,
      favoriteOpening,
      tournamentWins,
      tournamentsPlayed: Number(tournamentsPlayedRow?.count ?? 0),
    };
  }

  public getArenaStats(userId: string | null): ArenaStats {
    const globalTotals = this.database.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN result = '1-0' THEN 1 ELSE 0 END) AS white_wins,
           SUM(CASE WHEN result = '0-1' THEN 1 ELSE 0 END) AS black_wins,
           SUM(CASE WHEN result = '1/2-1/2' THEN 1 ELSE 0 END) AS draws
         FROM games`
      )
      .get();

    const userCountRow = this.database.db.prepare('SELECT COUNT(*) AS count FROM users').get();
    const activeTRow = this.database.db
      .prepare("SELECT COUNT(*) AS count FROM tournaments WHERE status = 'live'")
      .get();
    const openTRow = this.database.db
      .prepare(
        "SELECT COUNT(*) AS count FROM tournaments WHERE status IN ('registering', 'upcoming')"
      )
      .get();

    const totalGames = Number(globalTotals?.total ?? 0);
    const whiteWins = Number(globalTotals?.white_wins ?? 0);
    const blackWins = Number(globalTotals?.black_wins ?? 0);
    const globalDraws = Number(globalTotals?.draws ?? 0);

    const playerStats = userId ? this.getPlayerStats(userId) : null;

    // For authenticated users, surface their personal W/L/D in the Arena Stats card;
    // for guests, show real global arena totals (no fake/random numbers).
    const wins = playerStats ? playerStats.wins : whiteWins + blackWins;
    const losses = playerStats ? playerStats.losses : 0;
    const draws = playerStats ? playerStats.draws : globalDraws;
    const gamesPlayed = playerStats ? playerStats.gamesPlayed : totalGames;

    return {
      gamesPlayed,
      wins,
      losses,
      draws,
      whiteWins,
      blackWins,
      onlineUsers: this.getOnlineCount(),
      registeredUsers: Number(userCountRow?.count ?? 0),
      activeTournaments: Number(activeTRow?.count ?? 0),
      openTournaments: Number(openTRow?.count ?? 0),
      scope: playerStats ? 'player' : 'global',
      playerStats,
      timestamp: new Date().toISOString(),
    };
  }

  public getLeaderboard(limit = 50): LeaderboardEntry[] {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const users = this.database.db
      .prepare(
        `SELECT id, username, display_name, title, country, blitz_rating, rapid_rating, bullet_rating
         FROM users
         ORDER BY blitz_rating DESC, rapid_rating DESC, created_at ASC
         LIMIT ?`
      )
      .all(safeLimit);

    return users.map((row, idx) => {
      const userId = String(row.id);
      const stats = this.getPlayerStats(userId);
      return {
        rank: idx + 1,
        userId,
        username: String(row.username),
        displayName: String(row.display_name),
        title: row.title ? String(row.title) : null,
        country: row.country ? String(row.country) : null,
        blitzRating: Number(row.blitz_rating ?? 1500),
        rapidRating: Number(row.rapid_rating ?? 1500),
        bulletRating: Number(row.bullet_rating ?? 1500),
        gamesPlayed: stats.gamesPlayed,
        wins: stats.wins,
        losses: stats.losses,
        draws: stats.draws,
        winRate: stats.gamesPlayed > 0 ? stats.winRate : null,
      };
    });
  }

  public recordPuzzleAttempt(userId: string, puzzleId: string, solved: boolean): { puzzleStreak: number } {
    const now = new Date().toISOString();
    return this.database.transaction(() => {
      this.database.db
        .prepare(
          'INSERT INTO puzzle_attempts (id, user_id, puzzle_id, solved, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(crypto.randomUUID(), userId, puzzleId, solved ? 1 : 0, now);

      const userRow = this.database.db
        .prepare('SELECT puzzle_streak FROM users WHERE id = ?')
        .get(userId);
      const currentStreak = Number(userRow?.puzzle_streak ?? 0);
      const nextStreak = solved ? currentStreak + 1 : 0;

      this.database.db
        .prepare('UPDATE users SET puzzle_streak = ?, updated_at = ? WHERE id = ?')
        .run(nextStreak, now, userId);

      return { puzzleStreak: nextStreak };
    });
  }
}
