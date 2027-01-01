import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { WebSocketServer } from 'ws';
import { PresenceManager } from './presence.js';
import { createDatabase, type AppDatabase } from './db/database.js';
import { AuthService } from './services/authService.js';
import { GameService } from './services/gameService.js';
import { StatsService } from './services/statsService.js';
import { TournamentService } from './services/tournamentService.js';
import { createAuthHooks } from './middleware/auth.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerGameRoutes } from './routes/games.js';
import { registerStatsRoutes } from './routes/stats.js';
import { registerTournamentRoutes } from './routes/tournaments.js';
import { HttpError } from './lib/errors.js';

export interface AppInstanceWithPresence extends FastifyInstance {
  presenceManager?: PresenceManager;
  database?: AppDatabase;
}

export interface BuildAppOptions {
  databasePath?: string;
  loggerLevel?: string;
}

function getAllowedOrigins(): string[] {
  const envOrigins = process.env.ALLOWED_ORIGINS;
  if (envOrigins) {
    return envOrigins
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    'http://127.0.0.1:5175',
  ];
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: options.loggerLevel || process.env.LOG_LEVEL || 'info',
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: getAllowedOrigins(),
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  const database = createDatabase(options.databasePath);

  // Attach WebSocketServer to the underlying Node HTTP server
  const wss = new WebSocketServer({
    server: app.server,
    path: '/ws',
  });

  const presenceManager = new PresenceManager(wss, app.log);
  const authService = new AuthService(database);
  const gameService = new GameService(database);
  const statsService = new StatsService(database, () => presenceManager.getUniqueCount());
  const tournamentService = new TournamentService(database);
  const authHooks = createAuthHooks(authService);

  (app as AppInstanceWithPresence).presenceManager = presenceManager;
  (app as AppInstanceWithPresence).database = database;

  const broadcastStatsChanged = () => {
    presenceManager.broadcast({
      type: 'stats.update',
      timestamp: new Date().toISOString(),
    });
  };

  const broadcastTournamentChanged = (tournamentId?: string) => {
    presenceManager.broadcast({
      type: 'tournament.update',
      tournamentId: tournamentId ?? null,
      timestamp: new Date().toISOString(),
    });
    broadcastStatsChanged();
  };

  // Consistent JSON error handler
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        error: error.message,
        code: error.code,
      });
    }

    const statusCode =
      typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (statusCode >= 500) {
      app.log.error(error);
    }

    const message = error instanceof Error ? error.message : 'Request failed';
    return reply.code(statusCode).send({
      error: statusCode >= 500 ? 'Internal server error' : message,
      code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    });
  });

  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'chess-arena-server',
      database: database.dbPath === ':memory:' ? 'sqlite-memory' : 'sqlite',
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      timestamp: new Date().toISOString(),
    };
  });

  // REST endpoint for real-time presence
  app.get('/api/presence', async () => {
    return {
      count: presenceManager.getUniqueCount(),
      timestamp: new Date().toISOString(),
    };
  });

  registerAuthRoutes(app, authService, {
    requireAuth: authHooks.requireAuth,
    onStatsChanged: broadcastStatsChanged,
  });

  registerGameRoutes(app, gameService, {
    optionalAuth: authHooks.optionalAuth,
    onStatsChanged: broadcastStatsChanged,
  });

  registerStatsRoutes(app, statsService, {
    optionalAuth: authHooks.optionalAuth,
    requireAuth: authHooks.requireAuth,
  });

  registerTournamentRoutes(app, tournamentService, {
    optionalAuth: authHooks.optionalAuth,
    requireAuth: authHooks.requireAuth,
    onTournamentChanged: broadcastTournamentChanged,
  });

  app.addHook('onClose', async () => {
    presenceManager.close();
    wss.close();
    database.close();
  });

  return app;
}
