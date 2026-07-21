import { Alias, AliasType, AliasStatus, CreateAliasRequest, UpdateAliasRequest } from './types';
import { PaginationParams, PaginatedResult } from '../types/common';
import { Env } from '../types/env';
import { validatePrefix, validateForwardingAddress } from './validation';

export interface AliasListParams extends PaginationParams {
  type?: AliasType;
  status?: AliasStatus;
}

export class AliasService {
  private db: D1Database;
  private domain: string;
  private maxAliases: number;
  private maxDisposable: number;
  private defaultDisposableDuration: number;
  private userId: string;

  constructor(env: Env, userId: string) {
    this.db = env.DB;
    this.domain = env.DOMAIN;
    this.maxAliases = parseInt(env.MAX_ALIASES, 10) || 100;
    this.maxDisposable = parseInt(env.MAX_DISPOSABLE, 10) || 50;
    this.defaultDisposableDuration = parseInt(env.DEFAULT_DISPOSABLE_DURATION, 10) || 1440;
    this.userId = userId;
  }

  /**
   * Generate a random prefix of 10 lowercase alphanumeric characters.
   */
  generateRandomPrefix(): string {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    let prefix = '';
    for (let i = 0; i < 10; i++) {
      prefix += chars[bytes[i] % chars.length];
    }
    return prefix;
  }

  /**
   * Create a new alias.
   */
  async create(req: CreateAliasRequest): Promise<Alias> {
    // Determine prefix
    const prefix = req.prefix ?? this.generateRandomPrefix();

    // Validate prefix if custom
    if (req.prefix) {
      const prefixValidation = validatePrefix(prefix);
      if (!prefixValidation.valid) {
        throw new AliasError('INVALID_PREFIX', prefixValidation.errors.join('; '));
      }
    }

    // Validate forwarding address if provided
    if (req.forwardingAddress) {
      const emailValidation = validateForwardingAddress(req.forwardingAddress);
      if (!emailValidation.valid) {
        throw new AliasError('INVALID_FORWARDING_ADDRESS', emailValidation.errors.join('; '));
      }
    }

    // Check uniqueness of prefix+domain
    const existing = await this.db
      .prepare('SELECT id FROM aliases WHERE prefix = ? AND domain = ?')
      .bind(prefix, this.domain)
      .first();

    if (existing) {
      throw new AliasError('ALIAS_EXISTS', `Alias ${prefix}@${this.domain} already exists`);
    }

    // Check alias limits based on type
    if (req.type === 'disposable') {
      const disposableCount = await this.db
        .prepare(
          "SELECT COUNT(*) as count FROM aliases WHERE user_id = ? AND type = 'disposable' AND status = 'active'"
        )
        .bind(this.userId)
        .first<{ count: number }>();

      if (disposableCount && disposableCount.count >= this.maxDisposable) {
        throw new AliasError(
          'DISPOSABLE_LIMIT_REACHED',
          `Maximum number of active disposable addresses (${this.maxDisposable}) reached`
        );
      }
    }

    // Check total active alias limit (permanent + disposable)
    const totalCount = await this.db
      .prepare(
        "SELECT COUNT(*) as count FROM aliases WHERE user_id = ? AND status = 'active'"
      )
      .bind(this.userId)
      .first<{ count: number }>();

    if (totalCount && totalCount.count >= this.maxAliases) {
      throw new AliasError(
        'ALIAS_LIMIT_REACHED',
        `Maximum number of active aliases (${this.maxAliases}) reached`
      );
    }

    // Calculate expiration for disposable
    let expiresAt: string | null = null;
    if (req.type === 'disposable') {
      const durationMinutes = req.duration ?? this.defaultDisposableDuration;
      const expiresDate = new Date(Date.now() + durationMinutes * 60 * 1000);
      expiresAt = expiresDate.toISOString();
    }

    // Generate ID
    const id = crypto.randomUUID().replace(/-/g, '');
    const now = new Date().toISOString();

    // Insert into database
    await this.db
      .prepare(
        `INSERT INTO aliases (id, user_id, prefix, domain, type, status, forwarding_address, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
      )
      .bind(
        id,
        this.userId,
        prefix,
        this.domain,
        req.type,
        req.type === 'disposable' ? null : (req.forwardingAddress ?? null),
        expiresAt,
        now,
        now
      )
      .run();

    return {
      id,
      prefix,
      domain: this.domain,
      type: req.type,
      status: 'active',
      forwardingAddress: req.type === 'disposable' ? null : (req.forwardingAddress ?? null),
      forwardingEnabled: true,
      expiresAt,
      createdAt: now,
      updatedAt: now,
      emailCount: 0,
      handledCount: 0,
      forwardedCount: 0,
      repliedCount: 0,
      blockedCount: 0,
    };
  }

  /**
   * Get an alias by ID.
   */
  async getById(id: string): Promise<Alias | null> {
    const row = await this.db
      .prepare(
        `SELECT a.*, COUNT(e.id) as email_count
         FROM aliases a
         LEFT JOIN emails e ON e.alias_id = a.id
         WHERE a.id = ? AND a.user_id = ?
         GROUP BY a.id`
      )
      .bind(id, this.userId)
      .first<AliasRow>();

    if (!row) return null;
    return this.mapRowToAlias(row);
  }

  /**
   * List aliases with pagination and optional filtering.
   */
  async list(params: AliasListParams): Promise<PaginatedResult<Alias>> {
    const page = params.page || 1;
    const perPage = Math.min(params.perPage || 20, 100);
    const offset = (page - 1) * perPage;

    // Build WHERE clause
    const conditions: string[] = ['a.user_id = ?'];
    const bindings: unknown[] = [this.userId];

    if (params.type) {
      conditions.push('a.type = ?');
      bindings.push(params.type);
    }

    if (params.status) {
      conditions.push('a.status = ?');
      bindings.push(params.status);
    }

    const whereClause = conditions.join(' AND ');

    // Get total count
    const countResult = await this.db
      .prepare(`SELECT COUNT(*) as count FROM aliases a WHERE ${whereClause}`)
      .bind(...bindings)
      .first<{ count: number }>();

    const total = countResult?.count ?? 0;

    // Get paginated results
    const results = await this.db
      .prepare(
        `SELECT a.*, COUNT(e.id) as email_count
         FROM aliases a
         LEFT JOIN emails e ON e.alias_id = a.id
         WHERE ${whereClause}
         GROUP BY a.id
         ORDER BY a.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...bindings, perPage, offset)
      .all<AliasRow>();

    const data = (results.results || []).map((row) => this.mapRowToAlias(row));

    return {
      data,
      pagination: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }

  /**
   * Update an alias.
   */
  async update(id: string, req: UpdateAliasRequest): Promise<Alias> {
    // Verify alias exists and belongs to user
    const existing = await this.getById(id);
    if (!existing) {
      throw new AliasError('NOT_FOUND', 'Alias not found');
    }

    // Validate forwarding address if provided
    if (req.forwardingAddress !== undefined) {
      if (req.forwardingAddress) {
        const emailValidation = validateForwardingAddress(req.forwardingAddress);
        if (!emailValidation.valid) {
          throw new AliasError('INVALID_FORWARDING_ADDRESS', emailValidation.errors.join('; '));
        }
      }
    }

    // Build update fields
    const updates: string[] = [];
    const bindings: unknown[] = [];

    if (req.forwardingAddress !== undefined) {
      updates.push('forwarding_address = ?');
      bindings.push(req.forwardingAddress || null);
    }

    if (req.forwardingEnabled !== undefined) {
      updates.push('forwarding_enabled = ?');
      bindings.push(req.forwardingEnabled ? 1 : 0);
    }

    if (req.status !== undefined) {
      updates.push('status = ?');
      bindings.push(req.status);
    }

    if (updates.length === 0) {
      return existing;
    }

    const now = new Date().toISOString();
    updates.push('updated_at = ?');
    bindings.push(now);

    // Add WHERE bindings
    bindings.push(id, this.userId);

    await this.db
      .prepare(
        `UPDATE aliases SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`
      )
      .bind(...bindings)
      .run();

    // Return updated alias
    const updated = await this.getById(id);
    return updated!;
  }

  /**
   * Delete an alias (sets status to inactive).
   */
  async delete(id: string): Promise<void> {
    // Verify alias exists and belongs to user
    const existing = await this.getById(id);
    if (!existing) {
      throw new AliasError('NOT_FOUND', 'Alias not found');
    }

    await this.db
      .prepare('DELETE FROM aliases WHERE id = ? AND user_id = ?')
      .bind(id, this.userId)
      .run();
  }

  /**
   * Extend a disposable alias's expiration.
   * Max cumulative lifetime: 30 days from created_at.
   * Cannot extend already expired aliases.
   */
  async extend(id: string, durationMinutes?: number): Promise<Alias> {
    const alias = await this.getById(id);
    if (!alias) throw new AliasError('NOT_FOUND', 'Alias not found');
    if (alias.type !== 'disposable') throw new AliasError('INVALID_TYPE', 'Only disposable aliases can be extended');
    if (alias.status === 'expired') throw new AliasError('ALREADY_EXPIRED', 'Cannot extend an expired alias');

    const duration = durationMinutes ?? this.defaultDisposableDuration;
    const createdAt = new Date(alias.createdAt).getTime();
    const maxExpiry = createdAt + 30 * 24 * 60 * 60 * 1000; // 30 days from creation

    const currentExpiry = alias.expiresAt ? new Date(alias.expiresAt).getTime() : Date.now();
    const newExpiry = Math.min(currentExpiry + duration * 60 * 1000, maxExpiry);

    if (newExpiry <= currentExpiry) {
      throw new AliasError('MAX_EXTENSION', 'Maximum cumulative lifetime of 30 days reached');
    }

    const now = new Date().toISOString();
    await this.db
      .prepare('UPDATE aliases SET expires_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(new Date(newExpiry).toISOString(), now, id, this.userId)
      .run();

    return (await this.getById(id))!;
  }

  /**
   * Check and expire disposable aliases that have passed their expiration time.
   */
  static async expireDisposables(db: D1Database): Promise<number> {
    const now = new Date().toISOString();
    const result = await db
      .prepare("UPDATE aliases SET status = 'expired', updated_at = ? WHERE type = 'disposable' AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?")
      .bind(now, now)
      .run();
    return result.meta?.changes ?? 0;
  }

  /**
   * Find an alias by its full email address (prefix@domain).
   */
  async findByAddress(address: string): Promise<Alias | null> {
    const atIndex = address.lastIndexOf('@');
    if (atIndex === -1) return null;

    const prefix = address.substring(0, atIndex);
    const domain = address.substring(atIndex + 1);

    const row = await this.db
      .prepare(
        `SELECT a.*, COUNT(e.id) as email_count
         FROM aliases a
         LEFT JOIN emails e ON e.alias_id = a.id
         WHERE a.prefix = ? AND a.domain = ?
         GROUP BY a.id`
      )
      .bind(prefix, domain)
      .first<AliasRow>();

    if (!row) return null;
    return this.mapRowToAlias(row);
  }

  /**
   * Map a database row to an Alias object.
   */
  private mapRowToAlias(row: AliasRow): Alias {
    return {
      id: row.id,
      prefix: row.prefix,
      domain: row.domain,
      type: row.type as AliasType,
      status: row.status as AliasStatus,
      forwardingAddress: row.forwarding_address,
      forwardingEnabled: row.forwarding_enabled !== 0,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      emailCount: row.email_count ?? 0,
      handledCount: row.handled_count ?? 0,
      forwardedCount: row.forwarded_count ?? 0,
      repliedCount: row.replied_count ?? 0,
      blockedCount: row.blocked_count ?? 0,
    };
  }

  static async incrementHandled(db: D1Database, aliasId: string): Promise<void> {
    await this.incrementCounter(db, aliasId, 'handled_count');
  }

  static async incrementForwarded(db: D1Database, aliasId: string): Promise<void> {
    await this.incrementCounter(db, aliasId, 'forwarded_count');
  }

  static async incrementReplied(db: D1Database, aliasId: string): Promise<void> {
    await this.incrementCounter(db, aliasId, 'replied_count');
  }

  static async incrementBlocked(db: D1Database, aliasId: string): Promise<void> {
    await this.incrementCounter(db, aliasId, 'blocked_count');
  }

  private static async incrementCounter(
    db: D1Database,
    aliasId: string,
    column: 'handled_count' | 'forwarded_count' | 'replied_count' | 'blocked_count'
  ): Promise<void> {
    await db
      .prepare(`UPDATE aliases SET ${column} = COALESCE(${column}, 0) + 1, updated_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), aliasId)
      .run();
  }
}

/**
 * Database row type for aliases query results.
 */
interface AliasRow {
  id: string;
  user_id: string;
  prefix: string;
  domain: string;
  type: string;
  status: string;
  forwarding_address: string | null;
  forwarding_enabled: number;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  email_count: number;
  handled_count: number;
  forwarded_count: number;
  replied_count: number;
  blocked_count: number;
}

/**
 * Custom error class for alias operations.
 */
export class AliasError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'AliasError';
  }
}
