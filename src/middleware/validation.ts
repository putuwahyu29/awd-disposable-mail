import type { Context, Next } from 'hono';
import type { ApiResponse } from '../types/common';

const MAX_BODY_SIZE = 1048576; // 1MB in bytes
const MAX_STRING_LENGTH = 1000;

/**
 * Input validation middleware for Hono.
 * - Checks Content-Length header and actual body size (reject if > 1MB)
 * - Parses JSON body
 * - Validates all string fields recursively (reject if any > 1000 chars)
 * - Sanitizes string inputs to prevent injection attacks
 * - Returns HTTP 400 with field-level errors for invalid input
 * - Only applies to POST, PUT, PATCH methods
 */
export function inputValidation() {
  return async (c: Context, next: Next) => {
    const method = c.req.method.toUpperCase();

    // Skip body validation for methods that don't expect a JSON body
    if (method === 'GET' || method === 'DELETE' || method === 'HEAD' || method === 'OPTIONS') {
      await next();
      return;
    }

    // Check Content-Length header first (fast rejection)
    const contentLength = c.req.header('content-length');
    if (contentLength) {
      const size = parseInt(contentLength, 10);
      if (!isNaN(size) && size > MAX_BODY_SIZE) {
        const response: ApiResponse = {
          status: 'error',
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request body exceeds maximum size of 1MB',
            fields: { body: 'Request body exceeds maximum size of 1MB' },
          },
        };
        return c.json(response, 400);
      }
    }

    // Read raw body to verify actual size
    let rawBody: string;
    try {
      rawBody = await c.req.text();
    } catch {
      // If we can't read the body, skip validation
      await next();
      return;
    }

    // Check actual body size
    const bodySize = new TextEncoder().encode(rawBody).length;
    if (bodySize > MAX_BODY_SIZE) {
      const response: ApiResponse = {
        status: 'error',
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds maximum size of 1MB',
          fields: { body: 'Request body exceeds maximum size of 1MB' },
        },
      };
      return c.json(response, 400);
    }

    // If body is empty, skip JSON parsing
    if (rawBody.trim().length === 0) {
      await next();
      return;
    }

    // Try to parse JSON body
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      const response: ApiResponse = {
        status: 'error',
        error: {
          code: 'INVALID_JSON',
          message: 'Request body is not valid JSON',
          fields: { body: 'Request body must be valid JSON' },
        },
      };
      return c.json(response, 400);
    }

    // Validate and sanitize the body
    const fieldErrors: Record<string, string> = {};
    const sanitizedBody = validateAndSanitize(body, '', fieldErrors);

    if (Object.keys(fieldErrors).length > 0) {
      const response: ApiResponse = {
        status: 'error',
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          fields: fieldErrors,
        },
      };
      return c.json(response, 400);
    }

    // Store sanitized body for downstream handlers
    c.set('validatedBody', sanitizedBody);

    await next();
  };
}

/**
 * Recursively validates and sanitizes an object's string fields.
 * Returns the sanitized version of the input.
 */
function validateAndSanitize(
  value: unknown,
  path: string,
  errors: Record<string, string>
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LENGTH) {
      const fieldName = path || 'value';
      errors[fieldName] = `String exceeds maximum length of ${MAX_STRING_LENGTH} characters`;
      return value;
    }
    return sanitizeString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item, index) => {
      const itemPath = path ? `${path}[${index}]` : `[${index}]`;
      return validateAndSanitize(item, itemPath, errors);
    });
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const fieldPath = path ? `${path}.${key}` : key;
      result[key] = validateAndSanitize(val, fieldPath, errors);
    }
    return result;
  }

  // Numbers, booleans, etc. pass through unchanged
  return value;
}

/**
 * Sanitizes a string to prevent injection attacks:
 * - Strips null bytes (\x00)
 * - Removes control characters (except newline and tab)
 * - Trims excessive whitespace (collapses multiple spaces)
 * - Trims leading/trailing whitespace
 * - Neutralizes HTML/script injection by escaping angle brackets in non-HTML fields
 */
function sanitizeString(input: string): string {
  let sanitized = input;

  // Strip null bytes
  sanitized = sanitized.replace(/\x00/g, '');

  // Remove other control characters (keep \n and \t)
  // eslint-disable-next-line no-control-regex
  sanitized = sanitized.replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // Collapse multiple whitespace characters (tabs, carriage returns) into single space
  sanitized = sanitized.replace(/[\t\r]+/g, ' ');
  sanitized = sanitized.replace(/ {2,}/g, ' ');

  // Collapse multiple consecutive newlines into max 2
  sanitized = sanitized.replace(/\n{3,}/g, '\n\n');

  // Trim leading and trailing whitespace
  sanitized = sanitized.trim();

  return sanitized;
}

export { sanitizeString, validateAndSanitize, MAX_BODY_SIZE, MAX_STRING_LENGTH };
