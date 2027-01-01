import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { TournamentStatus } from '@chess-arena/shared';
import type { TournamentService } from '../services/tournamentService.js';
import { HttpError } from '../lib/errors.js';

const CreateTournamentSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z.string().trim().max(500).optional(),
  format: z.enum(['single_elimination', 'round_robin', 'swiss', 'arena']),
  timeControl: z.string().trim().min(1, 'Time control is required').max(40),
  prizePool: z.string().trim().max(80).optional(),
  maxParticipants: z.number().int().min(2, 'Minimum 2 participants').max(512, 'Maximum 512 participants'),
  registrationDeadline: z.string().min(1, 'Registration deadline is required'),
  startsAt: z.string().min(1, 'Start time is required'),
});

const MatchResultSchema = z.object({
  result: z.enum(['1-0', '0-1', '1/2-1/2']),
});

const UpdateStatusSchema = z.object({
  status: z.enum(['upcoming', 'registering', 'live', 'completed', 'cancelled']),
});

export function registerTournamentRoutes(
  app: FastifyInstance,
  tournamentService: TournamentService,
  hooks: {
    optionalAuth: (req: any) => Promise<void>;
    requireAuth: (req: any, reply: any) => Promise<void>;
    onTournamentChanged: (tournamentId?: string) => void;
  }
) {
  app.get('/api/tournaments', { preHandler: hooks.optionalAuth }, async (request) => {
    const query = request.query as { status?: string };
    const allowed: TournamentStatus[] = ['upcoming', 'registering', 'live', 'completed', 'cancelled'];
    const statusFilter =
      query.status && allowed.includes(query.status as TournamentStatus)
        ? (query.status as TournamentStatus)
        : undefined;

    const tournaments = tournamentService.listTournaments({
      status: statusFilter,
      viewerUserId: request.authUser?.id ?? null,
    });
    return { tournaments };
  });

  app.get('/api/tournaments/:id', { preHandler: hooks.optionalAuth }, async (request) => {
    const { id } = request.params as { id: string };
    const tournament = tournamentService.getTournamentDetail(id, request.authUser?.id ?? null);
    return { tournament };
  });

  app.get('/api/tournaments/:id/standings', async (request) => {
    const { id } = request.params as { id: string };
    const standings = tournamentService.getStandings(id);
    return { standings };
  });

  app.post('/api/tournaments', { preHandler: hooks.requireAuth }, async (request, reply) => {
    const parsed = CreateTournamentSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid tournament data', 'VALIDATION_ERROR');
    }
    const tournament = tournamentService.createTournament(parsed.data, request.authUser!.id);
    hooks.onTournamentChanged(tournament.id);
    return reply.code(201).send({ tournament });
  });

  app.post('/api/tournaments/:id/register', { preHandler: hooks.requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    const tournament = tournamentService.registerParticipant(id, request.authUser!.id);
    hooks.onTournamentChanged(id);
    return { tournament };
  });

  app.delete('/api/tournaments/:id/register', { preHandler: hooks.requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    const tournament = tournamentService.unregisterParticipant(id, request.authUser!.id);
    hooks.onTournamentChanged(id);
    return { tournament };
  });

  app.delete(
    '/api/tournaments/:id/participants/:userId',
    { preHandler: hooks.requireAuth },
    async (request) => {
      const { id, userId } = request.params as { id: string; userId: string };
      const tournament = tournamentService.removeParticipantByHost(id, userId, request.authUser!.id);
      hooks.onTournamentChanged(id);
      return { tournament };
    }
  );

  app.patch('/api/tournaments/:id/status', { preHandler: hooks.requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateStatusSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid status', 'VALIDATION_ERROR');
    }
    const tournament = tournamentService.updateStatus(id, parsed.data.status, request.authUser!.id);
    hooks.onTournamentChanged(id);
    return { tournament };
  });

  app.post('/api/tournaments/:id/start', { preHandler: hooks.requireAuth }, async (request) => {
    const { id } = request.params as { id: string };
    const tournament = tournamentService.startTournament(id, request.authUser!.id);
    hooks.onTournamentChanged(id);
    return { tournament };
  });

  app.post(
    '/api/tournaments/:id/matches/:matchId/result',
    { preHandler: hooks.requireAuth },
    async (request) => {
      const { id, matchId } = request.params as { id: string; matchId: string };
      const parsed = MatchResultSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid match result', 'VALIDATION_ERROR');
      }
      const tournament = tournamentService.recordMatchResult(
        id,
        matchId,
        parsed.data.result,
        request.authUser!.id
      );
      hooks.onTournamentChanged(id);
      return { tournament };
    }
  );
}
