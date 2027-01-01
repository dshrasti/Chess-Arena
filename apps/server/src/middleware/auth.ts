import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PublicUser } from '@chess-arena/shared';
import type { AuthService } from '../services/authService.js';
import { HttpError } from '../lib/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser: PublicUser | null;
    authToken: string | null;
  }
}

export function extractBearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function createAuthHooks(authService: AuthService) {
  const optionalAuth = async (request: FastifyRequest) => {
    const token = extractBearerToken(request);
    request.authToken = token;
    request.authUser = token ? authService.verifyToken(token) : null;
  };

  const requireAuth = async (request: FastifyRequest, _reply: FastifyReply) => {
    const token = extractBearerToken(request);
    request.authToken = token;
    const user = token ? authService.verifyToken(token) : null;
    if (!user) {
      throw new HttpError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED');
    }
    request.authUser = user;
  };

  return { optionalAuth, requireAuth };
}
