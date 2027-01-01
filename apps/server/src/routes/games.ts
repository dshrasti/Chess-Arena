import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { GameService } from '../services/gameService.js';
import { HttpError } from '../lib/errors.js';

const RecordGameSchema = z.object({
  whiteName: z.string().trim().min(1).max(80),
  blackName: z.string().trim().min(1).max(80),
  timeControl: z.string().trim().max(24).optional(),
  category: z.enum(['bullet', 'blitz', 'rapid', 'classical']).optional(),
  mode: z.enum(['local_pvp', 'local_engine', 'online']).optional(),
  result: z.enum(['1-0', '0-1', '1/2-1/2']),
  termination: z.string().trim().min(1).max(60),
  pgn: z.string().max(20000).optional(),
  openingEco: z.string().trim().max(10).nullable().optional(),
  openingName: z.string().trim().max(120).nullable().optional(),
  playerColor: z.enum(['w', 'b']).nullable().optional(),
  moveCount: z.number().int().min(0).max(1000).optional(),
  whiteUserId: z.string().uuid().nullable().optional(),
  blackUserId: z.string().uuid().nullable().optional(),
});

export function registerGameRoutes(
  app: FastifyInstance,
  gameService: GameService,
  hooks: {
    optionalAuth: (req: any) => Promise<void>;
    onStatsChanged: () => void;
  }
) {
  app.post('/api/games', { preHandler: hooks.optionalAuth }, async (request, reply) => {
    const parsed = RecordGameSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid game payload', 'VALIDATION_ERROR');
    }
    const game = gameService.recordGame(parsed.data, request.authUser?.id ?? null);
    hooks.onStatsChanged();
    return reply.code(201).send({ game });
  });

  app.get('/api/games', { preHandler: hooks.optionalAuth }, async (request) => {
    const query = request.query as { mine?: string; userId?: string; limit?: string };
    const limit = query.limit ? parseInt(query.limit, 10) : 20;
    const safeLimit = Number.isFinite(limit) ? limit : 20;

    let userId: string | undefined;
    if (query.mine === 'true') {
      if (!request.authUser) {
        throw new HttpError(401, 'Authentication required to fetch your games', 'UNAUTHORIZED');
      }
      userId = request.authUser.id;
    } else if (query.userId) {
      userId = query.userId;
    }

    const games = gameService.listGames({ userId, limit: safeLimit });
    return { games };
  });
}
