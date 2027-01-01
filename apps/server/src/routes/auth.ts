import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthService } from '../services/authService.js';
import { HttpError } from '../lib/errors.js';

const RegisterSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores'),
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  displayName: z.string().trim().min(1).max(64).optional(),
  country: z.string().trim().max(3).optional(),
});

const LoginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  hooks: {
    requireAuth: (req: any, reply: any) => Promise<void>;
    onStatsChanged: () => void;
  }
) {
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = RegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid registration data', 'VALIDATION_ERROR');
    }
    const session = authService.register(parsed.data);
    hooks.onStatsChanged();
    return reply.code(201).send(session);
  });

  app.post('/api/auth/login', async (request) => {
    const parsed = LoginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid login credentials', 'VALIDATION_ERROR');
    }
    return authService.login(parsed.data);
  });

  app.post('/api/auth/logout', { preHandler: hooks.requireAuth }, async (request) => {
    if (request.authToken) {
      authService.logout(request.authToken);
    }
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: hooks.requireAuth }, async (request) => {
    return { user: request.authUser };
  });
}
