import { hashPassword, verifyPassword } from './password';
import { validatePassword } from './validation';
import {
  generateTokenPair,
  verifyAccessToken as verifyToken,
  storeRefreshToken,
  rotateRefreshToken,
  revokeAllUserRefreshTokens,
} from './token';
import type { TokenPair } from './types';

const REFRESH_TOKEN_EXPIRY = 604800; // 7 days in seconds

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface AuthService {
  login(email: string, password: string, ip?: string): Promise<TokenPair>;
  refresh(refreshToken: string): Promise<TokenPair>;
  verifyAccessToken(token: string): Promise<{ sub: string }>;
  setup(email: string, password: string): Promise<TokenPair>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
  isSetupComplete(): Promise<boolean>;
}

export function createAuthService(db: D1Database, jwtSecret: string): AuthService {
  return {
    async login(email, password, ip) {
      const normalizedEmail = normalizeEmail(email);
      const user = await db
        .prepare('SELECT id, password_hash FROM users WHERE email = ?')
        .bind(normalizedEmail)
        .first<{ id: string; password_hash: string }>();

      if (!user || !(await verifyPassword(password, user.password_hash))) {
        throw new Error('Invalid credentials');
      }

      // Update last login info
      await db
        .prepare('UPDATE users SET last_login_at = datetime(?), last_login_ip = ? WHERE id = ?')
        .bind(new Date().toISOString(), ip ?? null, user.id)
        .run();

      const pair = await generateTokenPair(user.id, jwtSecret);
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY * 1000);
      await storeRefreshToken(db, user.id, pair.refreshToken, expiresAt);

      return pair;
    },

    async refresh(refreshToken) {
      return rotateRefreshToken(db, refreshToken, jwtSecret);
    },

    async verifyAccessToken(token) {
      const payload = await verifyToken(token, jwtSecret);
      return { sub: payload.sub };
    },

    async setup(email, password) {
      const normalizedEmail = normalizeEmail(email);
      // Check if any user already exists
      const existing = await db.prepare('SELECT id FROM users LIMIT 1').first<{ id: string }>();
      if (existing) {
        throw new Error('Setup already completed');
      }

      const validation = validatePassword(password);
      if (!validation.valid) {
        throw new Error(`Invalid password: ${validation.errors.join(', ')}`);
      }

      const passwordHash = await hashPassword(password);
      const userId = crypto.randomUUID();

      await db
        .prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)')
        .bind(userId, normalizedEmail, passwordHash)
        .run();

      const pair = await generateTokenPair(userId, jwtSecret);
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY * 1000);
      await storeRefreshToken(db, userId, pair.refreshToken, expiresAt);

      return pair;
    },

    async changePassword(userId, currentPassword, newPassword) {
      const user = await db
        .prepare('SELECT password_hash FROM users WHERE id = ?')
        .bind(userId)
        .first<{ password_hash: string }>();

      if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
        throw new Error('Invalid credentials');
      }

      const validation = validatePassword(newPassword);
      if (!validation.valid) {
        throw new Error(`Invalid password: ${validation.errors.join(', ')}`);
      }

      const newHash = await hashPassword(newPassword);
      await db
        .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
        .bind(newHash, userId)
        .run();

      // Revoke all existing refresh tokens on password change
      await revokeAllUserRefreshTokens(db, userId);
    },

    async isSetupComplete() {
      const user = await db.prepare('SELECT id FROM users LIMIT 1').first<{ id: string }>();
      return user !== null;
    },
  };
}
