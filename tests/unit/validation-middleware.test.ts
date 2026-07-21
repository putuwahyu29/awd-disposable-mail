import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { inputValidation, sanitizeString, validateAndSanitize, MAX_BODY_SIZE, MAX_STRING_LENGTH } from '../../src/middleware/validation';

describe('inputValidation middleware', () => {
  function createApp() {
    const app = new Hono();
    app.use('/test', inputValidation());
    app.post('/test', (c) => {
      const body = c.get('validatedBody');
      return c.json({ status: 'success', data: body });
    });
    app.put('/test', (c) => {
      const body = c.get('validatedBody');
      return c.json({ status: 'success', data: body });
    });
    app.get('/test', (c) => {
      return c.json({ status: 'success', data: 'ok' });
    });
    app.delete('/test', (c) => {
      return c.json({ status: 'success', data: 'deleted' });
    });
    return app;
  }

  describe('skips validation for GET and DELETE', () => {
    it('passes through GET requests without body validation', async () => {
      const app = createApp();
      const res = await app.request('/test', { method: 'GET' });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('success');
    });

    it('passes through DELETE requests without body validation', async () => {
      const app = createApp();
      const res = await app.request('/test', { method: 'DELETE' });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe('success');
    });
  });

  describe('body size validation', () => {
    it('rejects requests with Content-Length exceeding 1MB', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(MAX_BODY_SIZE + 1),
        },
        body: JSON.stringify({ name: 'test' }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.status).toBe('error');
      expect(json.error.code).toBe('PAYLOAD_TOO_LARGE');
      expect(json.error.fields.body).toContain('1MB');
    });

    it('rejects requests with actual body size exceeding 1MB', async () => {
      const app = createApp();
      const largeString = 'x'.repeat(MAX_BODY_SIZE + 100);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: largeString,
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.status).toBe('error');
      expect(json.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('allows requests within 1MB limit', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'valid' }),
      });
      expect(res.status).toBe(200);
    });
  });

  describe('JSON parsing', () => {
    it('rejects invalid JSON with HTTP 400', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not valid json {{{',
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.status).toBe('error');
      expect(json.error.code).toBe('INVALID_JSON');
      expect(json.error.fields.body).toContain('valid JSON');
    });

    it('passes through empty body without error', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '',
      });
      expect(res.status).toBe(200);
    });
  });

  describe('string field length validation', () => {
    it('rejects string fields exceeding 1000 characters', async () => {
      const app = createApp();
      const longString = 'a'.repeat(MAX_STRING_LENGTH + 1);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: longString }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.status).toBe('error');
      expect(json.error.code).toBe('VALIDATION_ERROR');
      expect(json.error.fields.name).toContain('1000');
    });

    it('allows string fields at exactly 1000 characters', async () => {
      const app = createApp();
      const exactString = 'a'.repeat(MAX_STRING_LENGTH);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: exactString }),
      });
      expect(res.status).toBe(200);
    });

    it('validates nested object string fields', async () => {
      const app = createApp();
      const longString = 'b'.repeat(MAX_STRING_LENGTH + 1);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nested: { deep: longString } }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.fields['nested.deep']).toContain('1000');
    });

    it('validates array element string fields', async () => {
      const app = createApp();
      const longString = 'c'.repeat(MAX_STRING_LENGTH + 1);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [longString] }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.fields['items[0]']).toContain('1000');
    });

    it('reports multiple field errors at once', async () => {
      const app = createApp();
      const longString = 'd'.repeat(MAX_STRING_LENGTH + 1);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field1: longString, field2: longString }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.fields.field1).toBeDefined();
      expect(json.error.fields.field2).toBeDefined();
    });
  });

  describe('input sanitization', () => {
    it('strips null bytes from string fields', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'hello\x00world' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.name).toBe('helloworld');
    });

    it('removes control characters except newline and tab', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'hello\x01\x02world' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.name).toBe('helloworld');
    });

    it('collapses multiple spaces into single space', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'hello    world' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.name).toBe('hello world');
    });

    it('trims leading and trailing whitespace', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '  hello  ' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.name).toBe('hello');
    });

    it('collapses excessive newlines to max 2', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'line1\n\n\n\n\nline2' }),
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.text).toBe('line1\n\nline2');
    });
  });

  describe('response format', () => {
    it('returns proper error response structure', async () => {
      const app = createApp();
      const longString = 'x'.repeat(MAX_STRING_LENGTH + 1);
      const res = await app.request('/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: longString }),
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json).toHaveProperty('status', 'error');
      expect(json).toHaveProperty('error');
      expect(json.error).toHaveProperty('code');
      expect(json.error).toHaveProperty('message');
      expect(json.error).toHaveProperty('fields');
    });
  });

  describe('PUT method validation', () => {
    it('validates PUT request bodies the same as POST', async () => {
      const app = createApp();
      const res = await app.request('/test', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid json',
      });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe('INVALID_JSON');
    });
  });
});

describe('sanitizeString', () => {
  it('strips null bytes', () => {
    expect(sanitizeString('abc\x00def')).toBe('abcdef');
  });

  it('removes control characters', () => {
    expect(sanitizeString('a\x01b\x02c\x1Fd')).toBe('abcd');
  });

  it('preserves newlines', () => {
    expect(sanitizeString('line1\nline2')).toBe('line1\nline2');
  });

  it('collapses tabs to spaces', () => {
    expect(sanitizeString('a\t\tb')).toBe('a b');
  });

  it('collapses carriage returns to spaces', () => {
    expect(sanitizeString('a\r\rb')).toBe('a b');
  });

  it('trims whitespace', () => {
    expect(sanitizeString('  hello  ')).toBe('hello');
  });

  it('handles empty string', () => {
    expect(sanitizeString('')).toBe('');
  });

  it('handles string with only whitespace', () => {
    expect(sanitizeString('   ')).toBe('');
  });
});

describe('validateAndSanitize', () => {
  it('passes through null', () => {
    const errors: Record<string, string> = {};
    expect(validateAndSanitize(null, '', errors)).toBeNull();
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('passes through undefined', () => {
    const errors: Record<string, string> = {};
    expect(validateAndSanitize(undefined, '', errors)).toBeUndefined();
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('passes through numbers unchanged', () => {
    const errors: Record<string, string> = {};
    expect(validateAndSanitize(42, '', errors)).toBe(42);
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('passes through booleans unchanged', () => {
    const errors: Record<string, string> = {};
    expect(validateAndSanitize(true, '', errors)).toBe(true);
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('sanitizes strings', () => {
    const errors: Record<string, string> = {};
    const result = validateAndSanitize('hello\x00world', 'field', errors);
    expect(result).toBe('helloworld');
    expect(Object.keys(errors)).toHaveLength(0);
  });

  it('records error for strings exceeding max length', () => {
    const errors: Record<string, string> = {};
    const longStr = 'x'.repeat(MAX_STRING_LENGTH + 1);
    validateAndSanitize(longStr, 'myField', errors);
    expect(errors.myField).toContain('1000');
  });

  it('recursively validates nested objects', () => {
    const errors: Record<string, string> = {};
    const longStr = 'x'.repeat(MAX_STRING_LENGTH + 1);
    validateAndSanitize({ a: { b: longStr } }, '', errors);
    expect(errors['a.b']).toContain('1000');
  });

  it('recursively validates arrays', () => {
    const errors: Record<string, string> = {};
    const longStr = 'x'.repeat(MAX_STRING_LENGTH + 1);
    validateAndSanitize([longStr], '', errors);
    expect(errors['[0]']).toContain('1000');
  });

  it('sanitizes all string fields in a complex object', () => {
    const errors: Record<string, string> = {};
    const result = validateAndSanitize(
      { name: '  hello\x00  ', items: ['  world\x00  '] },
      '',
      errors
    ) as { name: string; items: string[] };
    expect(result.name).toBe('hello');
    expect(result.items[0]).toBe('world');
    expect(Object.keys(errors)).toHaveLength(0);
  });
});
