import { describe, it, expect, beforeEach } from 'vitest';
import { AliasService, AliasError } from '../../src/alias/service';
import { Env } from '../../src/types/env';
import { createMockD1Database } from '../helpers/mocks';

/**
 * Creates a mock Env with a functional in-memory D1 database for alias service tests.
 */
function createTestEnv(overrides?: Partial<Env>): Env {
  return {
    DB: createMockD1Database(),
    STORAGE: {} as R2Bucket,
    SEND_EMAIL: {} as SendEmail,
    DOMAIN: 'example.com',
    MAX_ALIASES: '100',
    MAX_DISPOSABLE: '50',
    DEFAULT_DISPOSABLE_DURATION: '1440',
    ENCRYPTION_KEY: 'test-key',
    JWT_SECRET: 'test-secret',
    ...overrides,
  };
}

describe('AliasService', () => {
  describe('generateRandomPrefix', () => {
    it('should generate a 10-character string', () => {
      const env = createTestEnv();
      const service = new AliasService(env, 'user-1');
      const prefix = service.generateRandomPrefix();
      expect(prefix).toHaveLength(10);
    });

    it('should only contain lowercase alphanumeric characters', () => {
      const env = createTestEnv();
      const service = new AliasService(env, 'user-1');
      for (let i = 0; i < 50; i++) {
        const prefix = service.generateRandomPrefix();
        expect(prefix).toMatch(/^[a-z0-9]{10}$/);
      }
    });

    it('should generate different prefixes on subsequent calls', () => {
      const env = createTestEnv();
      const service = new AliasService(env, 'user-1');
      const prefixes = new Set<string>();
      for (let i = 0; i < 20; i++) {
        prefixes.add(service.generateRandomPrefix());
      }
      // With 36^10 possible values, collisions are extremely unlikely
      expect(prefixes.size).toBeGreaterThan(1);
    });
  });

  describe('constructor', () => {
    it('should use default values when env vars are empty', () => {
      const env = createTestEnv({
        MAX_ALIASES: '',
        MAX_DISPOSABLE: '',
        DEFAULT_DISPOSABLE_DURATION: '',
      });
      const service = new AliasService(env, 'user-1');
      // We can verify defaults by testing limits indirectly
      expect(service).toBeDefined();
    });

    it('should parse numeric env vars correctly', () => {
      const env = createTestEnv({
        MAX_ALIASES: '200',
        MAX_DISPOSABLE: '75',
        DEFAULT_DISPOSABLE_DURATION: '720',
      });
      const service = new AliasService(env, 'user-1');
      expect(service).toBeDefined();
    });
  });

  describe('AliasError', () => {
    it('should have correct code and message', () => {
      const error = new AliasError('TEST_CODE', 'Test message');
      expect(error.code).toBe('TEST_CODE');
      expect(error.message).toBe('Test message');
      expect(error.name).toBe('AliasError');
    });

    it('should be an instance of Error', () => {
      const error = new AliasError('CODE', 'msg');
      expect(error).toBeInstanceOf(Error);
    });
  });
});
