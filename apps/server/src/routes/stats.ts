import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { StatsService } from '../services/statsService.js';
import { HttpError } from '../lib/errors.js';

const PuzzleAttemptSchema = z.object({
  puzzleId: z.string().trim().min(1).max(64),
  solved: z.boolean(),
});

export function registerStatsRoutes(
  app: FastifyInstance,
  statsService: StatsService,
  hooks: {
    optionalAuth: (req: any) => Promise<void>;
    requireAuth: (req: any, reply: any) => Promise<void>;
  }
) {
  app.get('/api/stats/arena', { preHandler: hooks.optionalAuth }, async (request) => {
    return statsService.getArenaStats(request.authUser?.id ?? null);
  });

  app.get('/api/stats/me', { preHandler: hooks.requireAuth }, async (request) => {
    return { stats: statsService.getPlayerStats(request.authUser!.id) };
  });

  app.get('/api/leaderboard', async (request) => {
    const query = request.query as { limit?: string };
    const parsedLimit = query.limit ? parseInt(query.limit, 10) : 50;
    const limit = Number.isFinite(parsedLimit) ? parsedLimit : 50;
    const players = statsService.getLeaderboard(limit);
    return {
      players,
      totalRegistered: players.length,
      timestamp: new Date().toISOString(),
    };
  });

  app.post('/api/puzzles/attempt', { preHandler: hooks.requireAuth }, async (request) => {
    const parsed = PuzzleAttemptSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid puzzle attempt', 'VALIDATION_ERROR');
    }
    return statsService.recordPuzzleAttempt(
      request.authUser!.id,
      parsed.data.puzzleId,
      parsed.data.solved
    );
  });
}
