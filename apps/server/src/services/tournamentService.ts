import crypto from 'node:crypto';
import type {
  TournamentDetail,
  TournamentFormat,
  TournamentMatch,
  TournamentParticipant,
  TournamentStanding,
  TournamentStatus,
  TournamentSummary,
} from '@chess-arena/shared';
import type { AppDatabase } from '../db/database.js';
import { HttpError, isUniqueConstraintError } from '../lib/errors.js';

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export class TournamentService {
  constructor(private readonly database: AppDatabase) {}

  private computeRegistrationOpen(status: TournamentStatus, deadline: string, participantCount: number, maxParticipants: number): boolean {
    if (status !== 'registering' && status !== 'upcoming') return false;
    if (participantCount >= maxParticipants) return false;
    const deadlineMs = Date.parse(deadline);
    if (Number.isNaN(deadlineMs)) return false;
    return deadlineMs > Date.now();
  }

  private mapSummaryRow(row: Record<string, unknown>, viewerUserId: string | null): TournamentSummary {
    const id = String(row.id);
    const status = String(row.status) as TournamentStatus;
    const registrationDeadline = String(row.registration_deadline);
    const participantCount = Number(row.participant_count ?? 0);
    const maxParticipants = Number(row.max_participants);

    let isRegistered = false;
    if (viewerUserId) {
      const reg = this.database.db
        .prepare('SELECT id FROM tournament_registrations WHERE tournament_id = ? AND user_id = ? LIMIT 1')
        .get(id, viewerUserId);
      isRegistered = Boolean(reg);
    }

    return {
      id,
      title: String(row.title),
      description: String(row.description ?? ''),
      format: String(row.format) as TournamentFormat,
      timeControl: String(row.time_control),
      prizePool: String(row.prize_pool ?? ''),
      maxParticipants,
      participantCount,
      registrationDeadline,
      startsAt: String(row.starts_at),
      status,
      createdBy: String(row.created_by),
      creatorUsername: String(row.creator_username ?? 'unknown'),
      creatorDisplayName: String(row.creator_display_name ?? 'Unknown'),
      currentRound: Number(row.current_round ?? 0),
      isRegistered,
      isRegistrationOpen: this.computeRegistrationOpen(status, registrationDeadline, participantCount, maxParticipants),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public listTournaments(options: { status?: TournamentStatus; viewerUserId: string | null }): TournamentSummary[] {
    const baseSelect = `
      SELECT t.*,
             u.username AS creator_username,
             u.display_name AS creator_display_name,
             (SELECT COUNT(*) FROM tournament_registrations r WHERE r.tournament_id = t.id) AS participant_count
      FROM tournaments t
      JOIN users u ON u.id = t.created_by
    `;

    const rows = options.status
      ? this.database.db
          .prepare(`${baseSelect} WHERE t.status = ? ORDER BY t.starts_at ASC, t.created_at DESC`)
          .all(options.status)
      : this.database.db
          .prepare(`${baseSelect} ORDER BY CASE t.status WHEN 'live' THEN 0 WHEN 'registering' THEN 1 WHEN 'upcoming' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END, t.starts_at ASC, t.created_at DESC`)
          .all();

    return rows.map((r) => this.mapSummaryRow(r, options.viewerUserId));
  }

  public getTournamentSummary(id: string, viewerUserId: string | null): TournamentSummary {
    const row = this.database.db
      .prepare(
        `SELECT t.*,
                u.username AS creator_username,
                u.display_name AS creator_display_name,
                (SELECT COUNT(*) FROM tournament_registrations r WHERE r.tournament_id = t.id) AS participant_count
         FROM tournaments t
         JOIN users u ON u.id = t.created_by
         WHERE t.id = ?
         LIMIT 1`
      )
      .get(id);

    if (!row) {
      throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
    }
    return this.mapSummaryRow(row, viewerUserId);
  }

  public getParticipants(tournamentId: string): TournamentParticipant[] {
    const rows = this.database.db
      .prepare(
        `SELECT r.id, r.tournament_id, r.user_id, r.seed, r.registered_at,
                u.username, u.display_name, u.title, u.blitz_rating, u.rapid_rating
         FROM tournament_registrations r
         JOIN users u ON u.id = r.user_id
         WHERE r.tournament_id = ?
         ORDER BY COALESCE(r.seed, 999999) ASC, r.registered_at ASC`
      )
      .all(tournamentId);

    return rows.map((r) => ({
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      userId: String(r.user_id),
      username: String(r.username),
      displayName: String(r.display_name),
      title: r.title ? String(r.title) : null,
      blitzRating: Number(r.blitz_rating ?? 1500),
      rapidRating: Number(r.rapid_rating ?? 1500),
      seed: r.seed === null || r.seed === undefined ? null : Number(r.seed),
      registeredAt: String(r.registered_at),
    }));
  }

  public getMatches(tournamentId: string): TournamentMatch[] {
    const rows = this.database.db
      .prepare(
        `SELECT m.*,
                wu.display_name AS white_name,
                bu.display_name AS black_name,
                wn.display_name AS winner_name
         FROM tournament_matches m
         LEFT JOIN users wu ON wu.id = m.white_user_id
         LEFT JOIN users bu ON bu.id = m.black_user_id
         LEFT JOIN users wn ON wn.id = m.winner_user_id
         WHERE m.tournament_id = ?
         ORDER BY m.round ASC, m.match_number ASC`
      )
      .all(tournamentId);

    return rows.map((r) => ({
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      round: Number(r.round),
      matchNumber: Number(r.match_number),
      whiteUserId: r.white_user_id ? String(r.white_user_id) : null,
      whiteName: r.white_name ? String(r.white_name) : null,
      blackUserId: r.black_user_id ? String(r.black_user_id) : null,
      blackName: r.black_name ? String(r.black_name) : null,
      winnerUserId: r.winner_user_id ? String(r.winner_user_id) : null,
      winnerName: r.winner_name ? String(r.winner_name) : null,
      result: r.result ? (String(r.result) as TournamentMatch['result']) : null,
      status: String(r.status) as TournamentMatch['status'],
      nextMatchId: r.next_match_id ? String(r.next_match_id) : null,
      completedAt: r.completed_at ? String(r.completed_at) : null,
    }));
  }

  public getStandings(tournamentId: string): TournamentStanding[] {
    // Ensure tournament exists
    const exists = this.database.db.prepare('SELECT id FROM tournaments WHERE id = ?').get(tournamentId);
    if (!exists) {
      throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
    }

    const participants = this.getParticipants(tournamentId);
    const matches = this.getMatches(tournamentId);

    const table = new Map<string, TournamentStanding>();
    for (const p of participants) {
      table.set(p.userId, {
        rank: 0,
        userId: p.userId,
        username: p.username,
        displayName: p.displayName,
        title: p.title,
        points: 0,
        gamesPlayed: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        byes: 0,
      });
    }

    for (const m of matches) {
      if (m.status === 'bye' && m.winnerUserId) {
        const st = table.get(m.winnerUserId);
        if (st) {
          st.byes++;
          st.points += 1;
        }
        continue;
      }

      if (m.status !== 'completed' || !m.result) continue;

      const white = m.whiteUserId ? table.get(m.whiteUserId) : undefined;
      const black = m.blackUserId ? table.get(m.blackUserId) : undefined;

      if (m.result === '1-0') {
        if (white) {
          white.gamesPlayed++;
          white.wins++;
          white.points += 1;
        }
        if (black) {
          black.gamesPlayed++;
          black.losses++;
        }
      } else if (m.result === '0-1') {
        if (black) {
          black.gamesPlayed++;
          black.wins++;
          black.points += 1;
        }
        if (white) {
          white.gamesPlayed++;
          white.losses++;
        }
      } else if (m.result === '1/2-1/2') {
        if (white) {
          white.gamesPlayed++;
          white.draws++;
          white.points += 0.5;
        }
        if (black) {
          black.gamesPlayed++;
          black.draws++;
          black.points += 0.5;
        }
      }
    }

    const sorted = Array.from(table.values()).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.gamesPlayed !== a.gamesPlayed) return b.gamesPlayed - a.gamesPlayed;
      return a.displayName.localeCompare(b.displayName);
    });

    return sorted.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  }

  public getTournamentDetail(id: string, viewerUserId: string | null): TournamentDetail {
    const summary = this.getTournamentSummary(id, viewerUserId);
    const participants = this.getParticipants(id);
    const matches = this.getMatches(id);
    const standings = this.getStandings(id);
    return { ...summary, participants, matches, standings };
  }

  public createTournament(
    input: {
      title: string;
      description?: string;
      format: TournamentFormat;
      timeControl: string;
      prizePool?: string;
      maxParticipants: number;
      registrationDeadline: string;
      startsAt: string;
    },
    creatorUserId: string
  ): TournamentDetail {
    const deadlineMs = Date.parse(input.registrationDeadline);
    const startsMs = Date.parse(input.startsAt);

    if (Number.isNaN(deadlineMs) || Number.isNaN(startsMs)) {
      throw new HttpError(400, 'Invalid registration deadline or start date', 'INVALID_DATE');
    }
    if (deadlineMs > startsMs) {
      throw new HttpError(400, 'Registration deadline cannot be after the tournament start time', 'INVALID_SCHEDULE');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const initialStatus: TournamentStatus = deadlineMs > Date.now() ? 'registering' : 'upcoming';

    this.database.db
      .prepare(
        `INSERT INTO tournaments (
          id, title, description, format, time_control, prize_pool,
          max_participants, registration_deadline, starts_at, status,
          created_by, current_round, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        id,
        input.title.trim(),
        (input.description || '').trim(),
        input.format,
        input.timeControl.trim(),
        (input.prizePool || '').trim(),
        input.maxParticipants,
        new Date(deadlineMs).toISOString(),
        new Date(startsMs).toISOString(),
        initialStatus,
        creatorUserId,
        now,
        now
      );

    return this.getTournamentDetail(id, creatorUserId);
  }

  public registerParticipant(tournamentId: string, userId: string): TournamentDetail {
    return this.database.transaction(() => {
      const tournament = this.database.db
        .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
        .get(tournamentId);

      if (!tournament) {
        throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
      }

      const status = String(tournament.status) as TournamentStatus;
      if (status !== 'registering' && status !== 'upcoming') {
        throw new HttpError(409, `Registration is closed because tournament is ${status}`, 'REGISTRATION_CLOSED');
      }

      const deadlineMs = Date.parse(String(tournament.registration_deadline));
      if (Number.isNaN(deadlineMs) || deadlineMs <= Date.now()) {
        throw new HttpError(400, 'The registration deadline for this tournament has passed', 'DEADLINE_PASSED');
      }

      const existing = this.database.db
        .prepare('SELECT id FROM tournament_registrations WHERE tournament_id = ? AND user_id = ? LIMIT 1')
        .get(tournamentId, userId);

      if (existing) {
        throw new HttpError(409, 'You are already registered for this tournament', 'ALREADY_REGISTERED');
      }

      const countRow = this.database.db
        .prepare('SELECT COUNT(*) AS count FROM tournament_registrations WHERE tournament_id = ?')
        .get(tournamentId);
      const currentCount = Number(countRow?.count ?? 0);
      const maxParticipants = Number(tournament.max_participants);

      if (currentCount >= maxParticipants) {
        throw new HttpError(409, 'This tournament has reached maximum capacity', 'TOURNAMENT_FULL');
      }

      const now = new Date().toISOString();
      try {
        this.database.db
          .prepare(
            'INSERT INTO tournament_registrations (id, tournament_id, user_id, registered_at) VALUES (?, ?, ?, ?)'
          )
          .run(crypto.randomUUID(), tournamentId, userId, now);
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new HttpError(409, 'You are already registered for this tournament', 'ALREADY_REGISTERED');
        }
        throw err;
      }

      this.database.db
        .prepare('UPDATE tournaments SET updated_at = ? WHERE id = ?')
        .run(now, tournamentId);

      return this.getTournamentDetail(tournamentId, userId);
    });
  }

  public unregisterParticipant(tournamentId: string, userId: string): TournamentDetail {
    return this.database.transaction(() => {
      const tournament = this.database.db
        .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
        .get(tournamentId);

      if (!tournament) {
        throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
      }

      const status = String(tournament.status) as TournamentStatus;
      if (status === 'live' || status === 'completed') {
        throw new HttpError(409, `Cannot leave a tournament that is already ${status}`, 'CANNOT_LEAVE');
      }

      const deleted = this.database.db
        .prepare('DELETE FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?')
        .run(tournamentId, userId);

      if (Number(deleted.changes) === 0) {
        throw new HttpError(404, 'You are not registered for this tournament', 'NOT_REGISTERED');
      }

      this.database.db
        .prepare('UPDATE tournaments SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), tournamentId);

      return this.getTournamentDetail(tournamentId, userId);
    });
  }

  public removeParticipantByHost(tournamentId: string, targetUserId: string, actorUserId: string): TournamentDetail {
    return this.database.transaction(() => {
      const tournament = this.database.db
        .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
        .get(tournamentId);

      if (!tournament) {
        throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
      }
      if (String(tournament.created_by) !== actorUserId) {
        throw new HttpError(403, 'Only the tournament host can remove participants', 'FORBIDDEN');
      }

      const status = String(tournament.status) as TournamentStatus;
      if (status === 'live' || status === 'completed') {
        throw new HttpError(409, `Cannot remove participants while tournament is ${status}`, 'TOURNAMENT_STARTED');
      }

      const deleted = this.database.db
        .prepare('DELETE FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?')
        .run(tournamentId, targetUserId);

      if (Number(deleted.changes) === 0) {
        throw new HttpError(404, 'Participant not found in this tournament', 'NOT_REGISTERED');
      }

      this.database.db
        .prepare('UPDATE tournaments SET updated_at = ? WHERE id = ?')
        .run(new Date().toISOString(), tournamentId);

      return this.getTournamentDetail(tournamentId, actorUserId);
    });
  }

  public updateStatus(tournamentId: string, status: TournamentStatus, actorUserId: string): TournamentDetail {
    const tournament = this.database.db
      .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
      .get(tournamentId);

    if (!tournament) {
      throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
    }
    if (String(tournament.created_by) !== actorUserId) {
      throw new HttpError(403, 'Only the tournament host can update tournament status', 'FORBIDDEN');
    }

    this.database.db
      .prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), tournamentId);

    return this.getTournamentDetail(tournamentId, actorUserId);
  }

  public startTournament(tournamentId: string, actorUserId: string): TournamentDetail {
    return this.database.transaction(() => {
      const tournament = this.database.db
        .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
        .get(tournamentId);

      if (!tournament) {
        throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
      }
      if (String(tournament.created_by) !== actorUserId) {
        throw new HttpError(403, 'Only the tournament host can start the tournament', 'FORBIDDEN');
      }

      const status = String(tournament.status) as TournamentStatus;
      if (status !== 'registering' && status !== 'upcoming') {
        throw new HttpError(409, `Tournament cannot be started from status "${status}"`, 'INVALID_STATUS');
      }

      const participants = this.database.db
        .prepare(
          `SELECT r.user_id, u.blitz_rating, r.registered_at
           FROM tournament_registrations r
           JOIN users u ON u.id = r.user_id
           WHERE r.tournament_id = ?
           ORDER BY u.blitz_rating DESC, r.registered_at ASC`
        )
        .all(tournamentId);

      if (participants.length < 2) {
        throw new HttpError(400, 'At least 2 registered participants are required to start a tournament', 'NOT_ENOUGH_PARTICIPANTS');
      }

      // Assign deterministic seeds based on rating & registration order
      const updateSeed = this.database.db.prepare(
        'UPDATE tournament_registrations SET seed = ? WHERE tournament_id = ? AND user_id = ?'
      );
      const seededUserIds: string[] = [];
      participants.forEach((p, idx) => {
        const uid = String(p.user_id);
        seededUserIds.push(uid);
        updateSeed.run(idx + 1, tournamentId, uid);
      });

      const now = new Date().toISOString();
      const format = String(tournament.format) as TournamentFormat;

      // Clear any stale matches (should be none)
      this.database.db.prepare('DELETE FROM tournament_matches WHERE tournament_id = ?').run(tournamentId);

      if (format === 'single_elimination') {
        this.generateSingleEliminationBracket(tournamentId, seededUserIds, now);
      } else {
        this.generateRoundRobinPairings(tournamentId, seededUserIds, now);
      }

      this.database.db
        .prepare("UPDATE tournaments SET status = 'live', current_round = 1, updated_at = ? WHERE id = ?")
        .run(now, tournamentId);

      return this.getTournamentDetail(tournamentId, actorUserId);
    });
  }

  private generateSingleEliminationBracket(tournamentId: string, seededUserIds: string[], now: string): void {
    const bracketSize = nextPowerOfTwo(seededUserIds.length);
    const totalRounds = Math.log2(bracketSize);

    // Pre-create match IDs per round from final (totalRounds) down to round 1 so next_match_id exists
    const roundMatchIds: string[][] = [];
    for (let r = 1; r <= totalRounds; r++) {
      const count = bracketSize / Math.pow(2, r);
      const ids: string[] = [];
      for (let m = 0; m < count; m++) {
        ids.push(crypto.randomUUID());
      }
      roundMatchIds.push(ids);
    }

    const insertMatch = this.database.db.prepare(
      `INSERT INTO tournament_matches (
        id, tournament_id, round, match_number, white_user_id, black_user_id,
        winner_user_id, result, status, next_match_id, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Insert rounds from final backward so FK next_match_id is already present
    for (let r = totalRounds; r >= 2; r--) {
      const ids = roundMatchIds[r - 1]!;
      const nextIds = r < totalRounds ? roundMatchIds[r]! : null;
      for (let i = 0; i < ids.length; i++) {
        const nextMatchId = nextIds ? nextIds[Math.floor(i / 2)]! : null;
        insertMatch.run(ids[i]!, tournamentId, r, i + 1, null, null, null, null, 'pending', nextMatchId, null, now);
      }
    }

    // Standard bracket seeding slots: 1 vs N, 2 vs N-1, etc.
    const slots: Array<string | null> = new Array(bracketSize).fill(null);
    for (let i = 0; i < seededUserIds.length; i++) {
      slots[i] = seededUserIds[i]!;
    }

    const round1Ids = roundMatchIds[0]!;
    const round2Ids = totalRounds >= 2 ? roundMatchIds[1]! : null;

    const byeAdvances: Array<{ nextMatchId: string; slot: 'white' | 'black'; userId: string }> = [];

    for (let i = 0; i < round1Ids.length; i++) {
      const matchId = round1Ids[i]!;
      const white = slots[i] ?? null;
      const black = slots[bracketSize - 1 - i] ?? null;
      const nextMatchId = round2Ids ? round2Ids[Math.floor(i / 2)]! : null;

      if (white && !black) {
        insertMatch.run(matchId, tournamentId, 1, i + 1, white, null, white, 'bye', 'bye', nextMatchId, now, now);
        if (nextMatchId) {
          byeAdvances.push({ nextMatchId, slot: i % 2 === 0 ? 'white' : 'black', userId: white });
        }
      } else if (!white && black) {
        insertMatch.run(matchId, tournamentId, 1, i + 1, null, black, black, 'bye', 'bye', nextMatchId, now, now);
        if (nextMatchId) {
          byeAdvances.push({ nextMatchId, slot: i % 2 === 0 ? 'white' : 'black', userId: black });
        }
      } else {
        insertMatch.run(matchId, tournamentId, 1, i + 1, white, black, null, null, 'pending', nextMatchId, null, now);
      }
    }

    for (const adv of byeAdvances) {
      const column = adv.slot === 'white' ? 'white_user_id' : 'black_user_id';
      this.database.db
        .prepare(`UPDATE tournament_matches SET ${column} = ? WHERE id = ?`)
        .run(adv.userId, adv.nextMatchId);
    }
  }

  private generateRoundRobinPairings(tournamentId: string, seededUserIds: string[], now: string): void {
    const players: Array<string | null> = [...seededUserIds];
    if (players.length % 2 === 1) {
      players.push(null); // bye slot
    }

    const n = players.length;
    const rounds = n - 1;
    const half = n / 2;

    const insertMatch = this.database.db.prepare(
      `INSERT INTO tournament_matches (
        id, tournament_id, round, match_number, white_user_id, black_user_id,
        winner_user_id, result, status, next_match_id, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    );

    const rotation = [...players];
    for (let r = 1; r <= rounds; r++) {
      for (let i = 0; i < half; i++) {
        const p1 = rotation[i] ?? null;
        const p2 = rotation[n - 1 - i] ?? null;
        const white = r % 2 === 0 ? p2 : p1;
        const black = r % 2 === 0 ? p1 : p2;

        if (white && !black) {
          insertMatch.run(crypto.randomUUID(), tournamentId, r, i + 1, white, null, white, 'bye', 'bye', now, now);
        } else if (!white && black) {
          insertMatch.run(crypto.randomUUID(), tournamentId, r, i + 1, null, black, black, 'bye', 'bye', now, now);
        } else if (white && black) {
          insertMatch.run(crypto.randomUUID(), tournamentId, r, i + 1, white, black, null, null, 'pending', null, now);
        }
      }
      // Rotate all except index 0
      const fixed = rotation[0]!;
      const rest = rotation.slice(1);
      rest.unshift(rest.pop()!);
      rotation.splice(0, rotation.length, fixed, ...rest);
    }
  }

  public recordMatchResult(
    tournamentId: string,
    matchId: string,
    result: '1-0' | '0-1' | '1/2-1/2',
    actorUserId: string
  ): TournamentDetail {
    return this.database.transaction(() => {
      const tournament = this.database.db
        .prepare('SELECT * FROM tournaments WHERE id = ? LIMIT 1')
        .get(tournamentId);

      if (!tournament) {
        throw new HttpError(404, 'Tournament not found', 'TOURNAMENT_NOT_FOUND');
      }
      if (String(tournament.created_by) !== actorUserId) {
        throw new HttpError(403, 'Only the tournament host can record match results', 'FORBIDDEN');
      }
      if (String(tournament.status) !== 'live') {
        throw new HttpError(409, 'Match results can only be recorded while tournament is live', 'TOURNAMENT_NOT_LIVE');
      }

      const match = this.database.db
        .prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ? LIMIT 1')
        .get(matchId, tournamentId);

      if (!match) {
        throw new HttpError(404, 'Match not found in this tournament', 'MATCH_NOT_FOUND');
      }
      if (!match.white_user_id || !match.black_user_id) {
        throw new HttpError(400, 'Both players must be assigned before recording a result', 'PLAYERS_PENDING');
      }
      if (match.status === 'completed' || match.status === 'bye') {
        throw new HttpError(409, 'This match already has a recorded result', 'MATCH_ALREADY_COMPLETED');
      }

      const format = String(tournament.format) as TournamentFormat;
      if (format === 'single_elimination' && result === '1/2-1/2') {
        throw new HttpError(400, 'Draws cannot advance in single elimination; record a decisive result', 'DRAW_NOT_ALLOWED');
      }

      const winnerUserId =
        result === '1-0'
          ? String(match.white_user_id)
          : result === '0-1'
          ? String(match.black_user_id)
          : null;

      const now = new Date().toISOString();
      this.database.db
        .prepare(
          "UPDATE tournament_matches SET result = ?, winner_user_id = ?, status = 'completed', completed_at = ? WHERE id = ?"
        )
        .run(result, winnerUserId, now, matchId);

      // Advance winner in single elimination bracket
      if (match.next_match_id && winnerUserId) {
        const matchNumber = Number(match.match_number);
        const slotColumn = matchNumber % 2 === 1 ? 'white_user_id' : 'black_user_id';
        this.database.db
          .prepare(`UPDATE tournament_matches SET ${slotColumn} = ? WHERE id = ?`)
          .run(winnerUserId, String(match.next_match_id));
      }

      // Check remaining pending matches to advance current_round or complete tournament
      const remaining = this.database.db
        .prepare(
          "SELECT COUNT(*) AS count, MIN(round) AS next_round FROM tournament_matches WHERE tournament_id = ? AND status IN ('pending', 'live')"
        )
        .get(tournamentId);

      const remainingCount = Number(remaining?.count ?? 0);
      if (remainingCount === 0) {
        this.database.db
          .prepare("UPDATE tournaments SET status = 'completed', updated_at = ? WHERE id = ?")
          .run(now, tournamentId);
      } else if (remaining?.next_round !== null && remaining?.next_round !== undefined) {
        this.database.db
          .prepare('UPDATE tournaments SET current_round = ?, updated_at = ? WHERE id = ?')
          .run(Number(remaining.next_round), now, tournamentId);
      }

      return this.getTournamentDetail(tournamentId, actorUserId);
    });
  }
}
