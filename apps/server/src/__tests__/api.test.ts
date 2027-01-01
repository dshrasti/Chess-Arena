import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app';

async function registerUser(
  app: FastifyInstance,
  username: string,
  email: string,
  password = 'password123',
  displayName?: string
) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, email, password, displayName: displayName || username },
  });
  return { statusCode: res.statusCode, body: res.json() };
}

describe('Chess Arena Full-Stack API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({ databasePath: ':memory:', loggerLevel: 'silent' });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns clean empty Arena Stats and real zero counts initially', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json().database).toBe('sqlite-memory');

    const statsRes = await app.inject({ method: 'GET', url: '/api/stats/arena' });
    expect(statsRes.statusCode).toBe(200);
    const stats = statsRes.json();
    expect(stats.gamesPlayed).toBe(0);
    expect(stats.wins).toBe(0);
    expect(stats.losses).toBe(0);
    expect(stats.draws).toBe(0);
    expect(stats.registeredUsers).toBe(0);
    expect(stats.onlineUsers).toBe(0);
    expect(stats.activeTournaments).toBe(0);
    expect(stats.scope).toBe('global');

    const lbRes = await app.inject({ method: 'GET', url: '/api/leaderboard' });
    expect(lbRes.statusCode).toBe(200);
    expect(lbRes.json().players).toEqual([]);
  });

  it('handles auth registration, duplicate prevention, login, /me, and logout', async () => {
    const reg = await registerUser(app, 'alice_chess', 'alice@example.com', 'secret123', 'Alice');
    expect(reg.statusCode).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.username).toBe('alice_chess');

    // Duplicate username & email
    const dupUser = await registerUser(app, 'alice_chess', 'other@example.com');
    expect(dupUser.statusCode).toBe(409);
    const dupEmail = await registerUser(app, 'bob_chess', 'alice@example.com');
    expect(dupEmail.statusCode).toBe(409);

    // Wrong password
    const badLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: 'alice_chess', password: 'wrong' },
    });
    expect(badLogin.statusCode).toBe(401);

    // Valid login
    const goodLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: 'alice@example.com', password: 'secret123' },
    });
    expect(goodLogin.statusCode).toBe(200);
    const token = goodLogin.json().token as string;

    // /me succeeds
    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.displayName).toBe('Alice');

    // Registered count reflects real user
    const stats = await app.inject({ method: 'GET', url: '/api/stats/arena' });
    expect(stats.json().registeredUsers).toBe(1);

    // Logout revokes token
    const logout = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(logout.statusCode).toBe(200);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(meAfter.statusCode).toBe(401);
  });

  it('records real games and computes accurate global and personal Arena Stats', async () => {
    const alice = await registerUser(app, 'alice', 'alice@example.com');
    const authHeader = { authorization: `Bearer ${alice.body.token}` };

    // Record win (White), loss (Black), draw (White)
    await app.inject({
      method: 'POST',
      url: '/api/games',
      headers: authHeader,
      payload: {
        whiteName: 'Alice',
        blackName: 'Stockfish',
        mode: 'local_engine',
        result: '1-0',
        termination: 'checkmate',
        openingEco: 'B90',
        openingName: 'Sicilian Najdorf',
        playerColor: 'w',
        moveCount: 40,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/games',
      headers: authHeader,
      payload: {
        whiteName: 'Stockfish',
        blackName: 'Alice',
        mode: 'local_engine',
        result: '1-0',
        termination: 'checkmate',
        openingEco: 'C50',
        openingName: 'Italian Game',
        playerColor: 'b',
        moveCount: 32,
      },
    });
    await app.inject({
      method: 'POST',
      url: '/api/games',
      headers: authHeader,
      payload: {
        whiteName: 'Alice',
        blackName: 'Stockfish',
        mode: 'local_engine',
        result: '1/2-1/2',
        termination: 'stalemate',
        openingEco: 'B90',
        openingName: 'Sicilian Najdorf',
        playerColor: 'w',
        moveCount: 60,
      },
    });

    const playerArenaStats = await app.inject({
      method: 'GET',
      url: '/api/stats/arena',
      headers: authHeader,
    });
    const pStats = playerArenaStats.json();
    expect(pStats.scope).toBe('player');
    expect(pStats.gamesPlayed).toBe(3);
    expect(pStats.wins).toBe(1);
    expect(pStats.losses).toBe(1);
    expect(pStats.draws).toBe(1);
    expect(pStats.playerStats.favoriteOpening.eco).toBe('B90');
    expect(pStats.playerStats.favoriteOpening.games).toBe(2);

    const globalStats = await app.inject({ method: 'GET', url: '/api/stats/arena' });
    expect(globalStats.json().scope).toBe('global');
    expect(globalStats.json().gamesPlayed).toBe(3);
    expect(globalStats.json().whiteWins).toBe(2);
    expect(globalStats.json().blackWins).toBe(0);
    expect(globalStats.json().draws).toBe(1);

    const lb = await app.inject({ method: 'GET', url: '/api/leaderboard' });
    expect(lb.json().players).toHaveLength(1);
    expect(lb.json().players[0].gamesPlayed).toBe(3);
    expect(lb.json().players[0].winRate).toBe(33);
  });

  it('enforces tournament creation, auth, duplicate prevention, deadline, capacity, and leave', async () => {
    const host = await registerUser(app, 'host_u', 'host@example.com');
    const p1 = await registerUser(app, 'player1', 'p1@example.com');
    const p2 = await registerUser(app, 'player2', 'p2@example.com');

    const futureDeadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const futureStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    // Unauthenticated create -> 401
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      payload: {
        title: 'Blocked Cup',
        format: 'single_elimination',
        timeControl: '3+2',
        maxParticipants: 4,
        registrationDeadline: futureDeadline,
        startsAt: futureStart,
      },
    });
    expect(unauth.statusCode).toBe(401);

    // Invalid schedule (deadline after start) -> 400
    const badSchedule = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Bad Schedule',
        format: 'single_elimination',
        timeControl: '3+2',
        maxParticipants: 4,
        registrationDeadline: futureStart,
        startsAt: futureDeadline,
      },
    });
    expect(badSchedule.statusCode).toBe(400);

    // Valid create (max 2 participants)
    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Duel Championship',
        format: 'single_elimination',
        timeControl: '5+3',
        maxParticipants: 2,
        registrationDeadline: futureDeadline,
        startsAt: futureStart,
      },
    });
    expect(created.statusCode).toBe(201);
    const tid = created.json().tournament.id as string;

    // Host registers
    const rHost = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(rHost.statusCode).toBe(200);
    expect(rHost.json().tournament.participantCount).toBe(1);

    // Duplicate registration -> 409
    const rDup = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(rDup.statusCode).toBe(409);

    // Cannot start with only 1 participant -> 400
    const earlyStart = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/start`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(earlyStart.statusCode).toBe(400);

    // Second player registers (tournament now full)
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${p1.body.token}` },
    });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().tournament.participantCount).toBe(2);

    // Third player rejected because full -> 409
    const rFull = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    expect(rFull.statusCode).toBe(409);

    // p1 leaves -> count drops to 1
    const left = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${p1.body.token}` },
    });
    expect(left.statusCode).toBe(200);
    expect(left.json().tournament.participantCount).toBe(1);

    // Non-host cannot remove participants -> 403
    const forbiddenRemove = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${tid}/participants/${host.body.user.id}`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    expect(forbiddenRemove.statusCode).toBe(403);

    // Expired deadline blocks registration -> 400
    const pastDeadline = new Date(Date.now() - 60 * 1000).toISOString();
    const expiredT = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Closed Cup',
        format: 'round_robin',
        timeControl: '3+0',
        maxParticipants: 4,
        registrationDeadline: pastDeadline,
        startsAt: futureStart,
      },
    });
    expect(expiredT.statusCode).toBe(201);
    const expiredReg = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${expiredT.json().tournament.id}/register`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    expect(expiredReg.statusCode).toBe(400);

    // Non-existent tournament -> 404
    const notFound = await app.inject({ method: 'GET', url: '/api/tournaments/non-existent-id' });
    expect(notFound.statusCode).toBe(404);
  });

  it('generates single-elimination bracket with bye, advances winners, computes standings, and completes tournament', async () => {
    const host = await registerUser(app, 'host', 'host@example.com');
    const p2 = await registerUser(app, 'player_b', 'b@example.com');
    const p3 = await registerUser(app, 'player_c', 'c@example.com');

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Three Player Knockout',
        format: 'single_elimination',
        timeControl: '3+2',
        maxParticipants: 8,
        registrationDeadline: new Date(Date.now() + 3600000).toISOString(),
        startsAt: new Date(Date.now() + 7200000).toISOString(),
      },
    });
    const tid = created.json().tournament.id as string;

    for (const u of [host, p2, p3]) {
      await app.inject({
        method: 'POST',
        url: `/api/tournaments/${tid}/register`,
        headers: { authorization: `Bearer ${u.body.token}` },
      });
    }

    // Non-host cannot start -> 403
    const nonHostStart = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/start`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    expect(nonHostStart.statusCode).toBe(403);

    const started = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/start`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(started.statusCode).toBe(200);
    const matches = started.json().tournament.matches as Array<any>;
    expect(started.json().tournament.status).toBe('live');
    expect(matches.length).toBe(3); // 2 round-1 matches (1 bye) + 1 final

    const pendingR1 = matches.find((m) => m.round === 1 && m.status === 'pending');
    expect(pendingR1).toBeTruthy();

    // Draw rejected in single elimination -> 400
    const drawAttempt = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${pendingR1.id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '1/2-1/2' },
    });
    expect(drawAttempt.statusCode).toBe(400);

    // Record semifinal win
    const semiRes = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${pendingR1.id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '1-0' },
    });
    expect(semiRes.statusCode).toBe(200);

    const finalMatch = semiRes.json().tournament.matches.find((m: any) => m.round === 2);
    expect(finalMatch.whiteUserId).toBeTruthy();
    expect(finalMatch.blackUserId).toBeTruthy();

    // Record final win -> tournament completes
    const finalRes = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${finalMatch.id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '0-1' },
    });
    expect(finalRes.statusCode).toBe(200);
    expect(finalRes.json().tournament.status).toBe('completed');

    const standingsRes = await app.inject({
      method: 'GET',
      url: `/api/tournaments/${tid}/standings`,
    });
    expect(standingsRes.statusCode).toBe(200);
    const standings = standingsRes.json().standings as Array<any>;
    expect(standings[0].rank).toBe(1);
    expect(standings[0].points).toBe(2);
  });

  it('tracks real puzzle streak attempts per authenticated user', async () => {
    const user = await registerUser(app, 'tactician', 't@example.com');
    const authHeader = { authorization: `Bearer ${user.body.token}` };

    const s1 = await app.inject({
      method: 'POST',
      url: '/api/puzzles/attempt',
      headers: authHeader,
      payload: { puzzleId: 'pz-01', solved: true },
    });
    expect(s1.json().puzzleStreak).toBe(1);

    const s2 = await app.inject({
      method: 'POST',
      url: '/api/puzzles/attempt',
      headers: authHeader,
      payload: { puzzleId: 'pz-02', solved: true },
    });
    expect(s2.json().puzzleStreak).toBe(2);

    const miss = await app.inject({
      method: 'POST',
      url: '/api/puzzles/attempt',
      headers: authHeader,
      payload: { puzzleId: 'pz-03', solved: false },
    });
    expect(miss.json().puzzleStreak).toBe(0);
  });

  it('runs a round-robin tournament with draws, wins, losses, accurate standings, and auto-completion', async () => {
    const host = await registerUser(app, 'rr_host', 'rrhost@example.com');
    const p2 = await registerUser(app, 'rr_p2', 'rrp2@example.com');
    const p3 = await registerUser(app, 'rr_p3', 'rrp3@example.com');

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Triangular Round Robin',
        format: 'round_robin',
        timeControl: '10+0',
        maxParticipants: 6,
        registrationDeadline: new Date(Date.now() + 3600000).toISOString(),
        startsAt: new Date(Date.now() + 7200000).toISOString(),
      },
    });
    expect(created.statusCode).toBe(201);
    const tid = created.json().tournament.id as string;

    for (const u of [host, p2, p3]) {
      const r = await app.inject({
        method: 'POST',
        url: `/api/tournaments/${tid}/register`,
        headers: { authorization: `Bearer ${u.body.token}` },
      });
      expect(r.statusCode).toBe(200);
    }

    const started = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/start`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(started.statusCode).toBe(200);
    const allMatches = started.json().tournament.matches as Array<any>;
    const playable = allMatches.filter((m) => m.status === 'pending');
    const byes = allMatches.filter((m) => m.status === 'bye');
    expect(playable.length).toBe(3); // 3 players => 3 pairings
    expect(byes.length).toBe(3); // 1 bye per round across 3 rounds

    // Record 1 draw and 2 decisive results
    const m1 = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${playable[0].id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '1/2-1/2' },
    });
    expect(m1.statusCode).toBe(200);

    // Duplicate result rejected with 409
    const dupResult = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${playable[0].id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '1-0' },
    });
    expect(dupResult.statusCode).toBe(409);

    await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${playable[1].id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '1-0' },
    });

    const finalRes = await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/matches/${playable[2].id}/result`,
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: { result: '0-1' },
    });
    expect(finalRes.statusCode).toBe(200);
    expect(finalRes.json().tournament.status).toBe('completed');

    const standings = finalRes.json().tournament.standings as Array<any>;
    expect(standings).toHaveLength(3);
    expect(standings[0].rank).toBe(1);
    expect(standings[1].rank).toBe(2);
    expect(standings[2].rank).toBe(3);
    // Total points across 3 matches (3 pts) + 3 byes (3 pts) = 6 pts
    const totalPoints = standings.reduce((sum, s) => sum + s.points, 0);
    expect(totalPoints).toBe(6);
    // Everyone played 2 real games and got 1 bye
    for (const s of standings) {
      expect(s.gamesPlayed).toBe(2);
      expect(s.byes).toBe(1);
    }
  });

  it('handles validation errors, invalid tokens, and prevents leaving a live tournament', async () => {
    const badToken = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: 'Bearer invalid-token-string-12345' },
    });
    expect(badToken.statusCode).toBe(401);

    const badGame = await app.inject({
      method: 'POST',
      url: '/api/games',
      payload: { result: 'invalid-result' },
    });
    expect(badGame.statusCode).toBe(400);

    const host = await registerUser(app, 'lv_host', 'lvhost@example.com');
    const p2 = await registerUser(app, 'lv_p2', 'lvp2@example.com');

    const created = await app.inject({
      method: 'POST',
      url: '/api/tournaments',
      headers: { authorization: `Bearer ${host.body.token}` },
      payload: {
        title: 'Locked Tournament',
        format: 'single_elimination',
        timeControl: '3+2',
        maxParticipants: 4,
        registrationDeadline: new Date(Date.now() + 3600000).toISOString(),
        startsAt: new Date(Date.now() + 7200000).toISOString(),
      },
    });
    const tid = created.json().tournament.id as string;

    await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    await app.inject({
      method: 'POST',
      url: `/api/tournaments/${tid}/start`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });

    const leaveLive = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${tid}/register`,
      headers: { authorization: `Bearer ${p2.body.token}` },
    });
    expect(leaveLive.statusCode).toBe(409);

    const removeLive = await app.inject({
      method: 'DELETE',
      url: `/api/tournaments/${tid}/participants/${p2.body.user.id}`,
      headers: { authorization: `Bearer ${host.body.token}` },
    });
    expect(removeLive.statusCode).toBe(409);
  });
});
