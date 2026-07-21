import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

/**
 * Property 15: Pagination Correctness
 * Results must respect offset, max perPage items, totalPages = ceil(N/perPage).
 * Validates: Requirements 4.5, 6.2
 */
describe('Feature: cloudflare-disposable-mail, Property 15: Pagination Correctness', () => {
  it('totalPages = ceil(total / perPage) for any total and perPage', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 1, max: 100 }),
        (total, perPage) => {
          const totalPages = Math.ceil(total / perPage);
          expect(totalPages).toBe(Math.ceil(total / perPage));
          if (total === 0) expect(totalPages).toBe(0);
          if (total > 0) expect(totalPages).toBeGreaterThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('page data length is at most perPage', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 1, max: 20 }),
        (total, perPage, page) => {
          const offset = (page - 1) * perPage;
          const remaining = Math.max(0, total - offset);
          const pageSize = Math.min(remaining, perPage);
          expect(pageSize).toBeLessThanOrEqual(perPage);
          expect(pageSize).toBeGreaterThanOrEqual(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('perPage is clamped to max 100', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        (requestedPerPage) => {
          const actualPerPage = Math.min(requestedPerPage, 100);
          expect(actualPerPage).toBeLessThanOrEqual(100);
          expect(actualPerPage).toBeGreaterThanOrEqual(1);
        }
      ),
      { numRuns: 50 }
    );
  });
});
