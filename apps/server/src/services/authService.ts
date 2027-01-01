import crypto from 'node:crypto';
import type { PublicUser, AuthSessionResponse } from '@chess-arena/shared';
import type { AppDatabase } from '../db/database.js';
import { HttpError, isUniqueConstraintError } from '../lib/errors.js';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function mapUserRow(row: Record<string, unknown>): PublicUser {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    title: row.title ? String(row.title) : null,
    country: row.country ? String(row.country) : null,
    bio: row.bio ? String(row.bio) : null,
    blitzRating: Number(row.blitz_rating ?? 1500),
    rapidRating: Number(row.rapid_rating ?? 1500),
    bulletRating: Number(row.bullet_rating ?? 1500),
    classicalRating: Number(row.classical_rating ?? 1500),
    puzzleRating: Number(row.puzzle_rating ?? 1500),
    puzzleStreak: Number(row.puzzle_streak ?? 0),
    createdAt: String(row.created_at),
  };
}

export class AuthService {
  constructor(private readonly database: AppDatabase) {}

  public register(input: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
    country?: string;
  }): AuthSessionResponse {
    const username = input.username.trim();
    const email = input.email.trim().toLowerCase();
    const displayName = (input.displayName || username).trim();
    const country = input.country ? input.country.trim().toUpperCase().slice(0, 3) : null;

    const existingUsername = this.database.db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(username);
    if (existingUsername) {
      throw new HttpError(409, 'Username is already taken', 'USERNAME_TAKEN');
    }

    const existingEmail = this.database.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email);
    if (existingEmail) {
      throw new HttpError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    try {
      this.database.db
        .prepare(
          `INSERT INTO users (
            id, username, email, display_name, password_hash, country, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, username, email, displayName, passwordHash, country, now, now);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new HttpError(409, 'Username or email is already registered', 'USER_EXISTS');
      }
      throw err;
    }

    const token = this.createSession(id);
    const user = this.getUserById(id);
    if (!user) {
      throw new HttpError(500, 'Failed to load newly created user', 'USER_LOAD_FAILED');
    }
    return { token, user };
  }

  public login(input: { identifier: string; password: string }): AuthSessionResponse {
    const identifier = input.identifier.trim();
    const row = this.database.db
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(identifier.toLowerCase(), identifier);

    if (!row || !verifyPassword(input.password, String(row.password_hash))) {
      throw new HttpError(401, 'Invalid username/email or password', 'INVALID_CREDENTIALS');
    }

    const user = mapUserRow(row);
    const token = this.createSession(user.id);
    return { token, user };
  }

  public logout(token: string): void {
    const tokenHash = hashToken(token);
    this.database.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  public verifyToken(token: string): PublicUser | null {
    if (!token || token.length < 16) return null;
    const tokenHash = hashToken(token);
    const row = this.database.db
      .prepare(
        `SELECT u.*, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?
         LIMIT 1`
      )
      .get(tokenHash);

    if (!row) return null;
    const expiresAt = Date.parse(String(row.expires_at));
    if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
      this.database.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    return mapUserRow(row);
  }

  public getUserById(userId: string): PublicUser | null {
    const row = this.database.db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(userId);
    return row ? mapUserRow(row) : null;
  }

  public getRegisteredUserCount(): number {
    const row = this.database.db.prepare('SELECT COUNT(*) AS count FROM users').get();
    return Number(row?.count ?? 0);
  }

  private createSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

    this.database.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresAt, now.toISOString());

    return token;
  }
}
