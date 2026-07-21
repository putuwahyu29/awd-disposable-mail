import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { AliasService, AliasError } from '@/alias/service';
import type { Env } from '@/types/env';

/**
 * Creates a mock Env with a mock D1 that tracks aliases in memory.
 */
function createMockEnv(existingAliases: Array<{ prefix: string; domain: string; type: string; status: string }> = []) {
  const aliases = [...existingAliases];
  let idCounter = 0;

  const db = {
    prepare(query: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>(): Promise<T | null> {
              if (query.includes('SELECT id FROM aliases WHERE prefix')) {
                const [prefix, domain] = values as [string, string];
                const found = aliases.find((a) => a.prefix === prefix && a.domain === domain);
                return found ? ({ id: `id-${prefix}` } as T) : null;
              }
              if (query.includes("type = 'disposable' AND status = 'active'")) {
                const count = aliases.filter((a) => a.type === 'disposable' && a.status === 'active').length;
                return { count } as T;
              }
              if (query.includes("status = 'active'")) {
                const count = aliases.filter((a) => a.status === 'active').length;
                return { count } as T;
              }
              return null;
            },
            async run() {
              if (query.includes('INSERT INTO aliases')) {
                const [id, , prefix, domain, type] = values as string[];
                aliases.push({ prefix, domain, type, status: 'active' });
              }
              return { success: true, meta: {} };
            },
            async all<T>() { return { results: [] as T[] }; },
          };
        },
      };
    },
  } as unknown as D1Database;

  const env: Env = {
    DB: db,
    STORAGE: {} as R2Bucket,
    SEND_EMAIL: {} as SendEmail,
    DOMAIN: 'test.example.com',
    MAX_ALIASES: '100',
    MAX_DISPOSABLE: '50',
    DEFAULT_DISPOSABLE_DURATION: '1440',
    ENCRYPTION_KEY: 'test-key',
    JWT_SECRET: 'test-secret',
  };

  return { env, aliases };
}

/**
 * Property 7: Alias Uniqueness
 * Prefix+domain that already exists must be rejected.
 * Validates: Requirements 2.3
 */
describe('Feature: cloudflare-disposable-mail, Property 7: Alias Uniqueness', () => {
  it('creating alias with existing prefix+domain throws ALIAS_EXISTS', async () => {
    const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
    const prefixArb = fc.stringOf(fc.constantFrom(...CHARS), { minLength: 3, maxLength: 10 });

    await fc.assert(
      fc.asyncProperty(prefixArb, async (prefix) => {
        const { env } = createMockEnv([{ prefix, domain: 'test.example.com', type: 'permanent', status: 'active' }]);
        const service = new AliasService(env, 'user-1');

        await expect(
          service.create({ prefix, type: 'permanent' })
        ).rejects.toThrow('already exists');
      }),
      { numRuns: 20 }
    );
  });
});

/**
 * Property 9: Permanent Alias Count Limit
 * When active aliases = MAX_ALIASES, creation must be rejected.
 * Validates: Requirements 2.9
 */
describe('Feature: cloudflare-disposable-mail, Property 9: Permanent Alias Count Limit', () => {
  it('rejects when active alias count reaches MAX_ALIASES', async () => {
    const existing = Array.from({ length: 100 }, (_, i) => ({
      prefix: `alias${i}`, domain: 'test.example.com', type: 'permanent', status: 'active',
    }));
    const { env } = createMockEnv(existing);
    const service = new AliasService(env, 'user-1');

    await expect(
      service.create({ type: 'permanent' })
    ).rejects.toThrow('Maximum number of active aliases');
  });
});

/**
 * Property 10: Random Prefix Format
 * Random prefix must be exactly 10 lowercase alphanumeric characters.
 * Validates: Requirements 3.1
 */
describe('Feature: cloudflare-disposable-mail, Property 10: Random Prefix Format', () => {
  it('generateRandomPrefix always produces 10 lowercase alphanumeric chars', () => {
    const { env } = createMockEnv();
    const service = new AliasService(env, 'user-1');

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1000 }), () => {
        const prefix = service.generateRandomPrefix();
        expect(prefix).toHaveLength(10);
        expect(prefix).toMatch(/^[a-z0-9]{10}$/);
      }),
      { numRuns: 100 }
    );
  });

  it('generateRandomPrefix produces different values', () => {
    const { env } = createMockEnv();
    const service = new AliasService(env, 'user-1');
    const prefixes = new Set(Array.from({ length: 50 }, () => service.generateRandomPrefix()));
    // With 36^10 possibilities, 50 values should all be unique
    expect(prefixes.size).toBe(50);
  });
});

/**
 * Property 11: Disposable Address Count Limit
 * When active disposable = 50, creation must be rejected.
 * Validates: Requirements 3.10
 */
describe('Feature: cloudflare-disposable-mail, Property 11: Disposable Address Count Limit', () => {
  it('rejects when active disposable count reaches MAX_DISPOSABLE', async () => {
    const existing = Array.from({ length: 50 }, (_, i) => ({
      prefix: `disp${i}`, domain: 'test.example.com', type: 'disposable', status: 'active',
    }));
    const { env } = createMockEnv(existing);
    const service = new AliasService(env, 'user-1');

    await expect(
      service.create({ type: 'disposable' })
    ).rejects.toThrow('Maximum number of active disposable');
  });
});
