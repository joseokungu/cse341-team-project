import { describe, it, expect } from 'vitest';
import {
  parsePagination,
  buildSort,
  buildPagination,
  parseSearchText,
  parseEnumValue,
  parseDateValue,
  escapeRegex,
} from '../src/includes/query-params.js';

const options = {
  allowedSortFields: ['name', 'distance'],
  defaultSort: 'name',
};

describe('parsePagination', () => {
  it('uses defaults when nothing is given', () => {
    const result = parsePagination({}, options);
    expect(result).toEqual({
      ok: true,
      value: { page: 1, limit: 10, skip: 0, sort: 'name', order: 'asc' },
    });
  });

  it('parses valid values and computes skip', () => {
    const result = parsePagination(
      { page: '3', limit: '5', sort: 'distance', order: 'desc' },
      options,
    );
    expect(result.value).toEqual({
      page: 3, limit: 5, skip: 10, sort: 'distance', order: 'desc',
    });
  });

  it('allows the maximum limit and rejects one above it', () => {
    expect(parsePagination({ limit: '50' }, options).ok).toBe(true);
    const result = parsePagination({ limit: '51' }, options);
    expect(result.ok).toBe(false);
    expect(result.body.field).toBe('limit');
  });

  it.each([
    ['page', '0'], ['page', '-1'], ['page', '1.5'], ['page', 'abc'],
    ['page', ''], ['page', ' 2'], ['page', '1e2'],
    ['limit', '0'], ['limit', '-5'], ['limit', '2.5'], ['limit', 'ten'],
    ['page', '99999999999999999999'],
  ])('rejects %s=%j', (field, value) => {
    const result = parsePagination({ [field]: value }, options);
    expect(result.ok).toBe(false);
    expect(result.body.field).toBe(field);
    expect(typeof result.body.error).toBe('string');
  });

  it('rejects repeated parameters', () => {
    for (const field of ['page', 'limit', 'sort', 'order']) {
      const result = parsePagination({ [field]: ['1', '2'] }, options);
      expect(result.ok).toBe(false);
      expect(result.body.field).toBe(field);
    }
  });

  it('rejects sort fields outside the allowlist', () => {
    for (const sort of ['passwordHash', 'constructor', '__proto__', '']) {
      const result = parsePagination({ sort }, options);
      expect(result.ok).toBe(false);
      expect(result.body.field).toBe('sort');
    }
  });

  it('rejects an invalid order instead of defaulting', () => {
    const result = parsePagination({ order: 'banana' }, options);
    expect(result.ok).toBe(false);
    expect(result.body.field).toBe('order');
  });

  it('honours custom defaults', () => {
    const result = parsePagination({}, {
      ...options, defaultOrder: 'desc', defaultLimit: 20,
    });
    expect(result.value.order).toBe('desc');
    expect(result.value.limit).toBe(20);
  });
});

describe('buildSort', () => {
  it('adds the tiebreaker last, in the same direction', () => {
    expect(buildSort('name', 'asc', 'id')).toEqual({ name: 1, id: 1 });
    expect(Object.keys(buildSort('name', 'desc', 'id'))).toEqual(['name', 'id']);
    expect(buildSort('name', 'desc', 'id').id).toBe(-1);
  });

  it('does not repeat the tiebreaker when it is the sort field', () => {
    expect(buildSort('id', 'asc', 'id')).toEqual({ id: 1 });
  });
});

describe('buildPagination', () => {
  it('handles no items', () => {
    expect(buildPagination({ page: 1, limit: 10, totalItems: 0 })).toEqual({
      page: 1, limit: 10, totalItems: 0, totalPages: 0,
      hasNextPage: false, hasPreviousPage: false,
    });
  });

  it('handles the first page', () => {
    const result = buildPagination({ page: 1, limit: 10, totalItems: 25 });
    expect(result.totalPages).toBe(3);
    expect(result.hasNextPage).toBe(true);
    expect(result.hasPreviousPage).toBe(false);
  });

  it('handles a partial last page', () => {
    const result = buildPagination({ page: 3, limit: 10, totalItems: 25 });
    expect(result.hasNextPage).toBe(false);
    expect(result.hasPreviousPage).toBe(true);
  });

  it('handles an exact multiple', () => {
    expect(buildPagination({ page: 2, limit: 5, totalItems: 10 }).totalPages).toBe(2);
  });

  it('handles a page past the end', () => {
    const result = buildPagination({ page: 9, limit: 10, totalItems: 25 });
    expect(result.totalPages).toBe(3);
    expect(result.hasNextPage).toBe(false);
    expect(result.hasPreviousPage).toBe(true);
  });
});

describe('parseSearchText', () => {
  it('returns undefined when absent', () => {
    expect(parseSearchText(undefined)).toEqual({ ok: true, value: undefined });
  });

  it('trims the text', () => {
    expect(parseSearchText('  alpine ').value).toBe('alpine');
  });

  it('rejects empty, whitespace-only, too long, and repeated values', () => {
    for (const value of ['', '   ', 'x'.repeat(101), ['a', 'b']]) {
      const result = parseSearchText(value);
      expect(result.ok).toBe(false);
      expect(result.body.field).toBe('q');
    }
  });

  it('accepts exactly 100 characters', () => {
    expect(parseSearchText('x'.repeat(100)).ok).toBe(true);
  });
});

describe('parseEnumValue', () => {
  const allowed = ['central', 'kansai'];

  it('returns undefined when absent', () => {
    expect(parseEnumValue(undefined, allowed, 'region').value).toBeUndefined();
  });

  it('lowercases and accepts allowed values', () => {
    expect(parseEnumValue('Central', allowed, 'region').value).toBe('central');
  });

  it('rejects unknown and repeated values, naming the field', () => {
    for (const value of ['mars', '', ['central', 'kansai']]) {
      const result = parseEnumValue(value, allowed, 'region');
      expect(result.ok).toBe(false);
      expect(result.body.field).toBe('region');
    }
  });
});

describe('parseDateValue', () => {
  it('returns undefined when absent', () => {
    expect(parseDateValue(undefined, 'from').value).toBeUndefined();
  });

  it('parses a valid date as UTC midnight', () => {
    const result = parseDateValue('2026-03-01', 'from');
    expect(result.value.toISOString()).toBe('2026-03-01T00:00:00.000Z');
  });

  it('accepts a leap day only in a leap year', () => {
    expect(parseDateValue('2028-02-29', 'from').ok).toBe(true);
    expect(parseDateValue('2026-02-29', 'from').ok).toBe(false);
  });

  it('rejects impossible dates, bad formats, and repeated values', () => {
    for (const value of ['2026-02-31', '2026-13-01', '2026-3-1', '03/01/2026',
      '2026-03-01T10:00', 'tomorrow', ['2026-03-01', '2026-03-02']]) {
      const result = parseDateValue(value, 'from');
      expect(result.ok).toBe(false);
      expect(result.body.field).toBe('from');
    }
  });
});

describe('escapeRegex', () => {
  it('escapes special characters so they match literally', () => {
    const pattern = new RegExp(escapeRegex('a.b*(c)'), 'i');
    expect(pattern.test('A.B*(C)')).toBe(true);
    expect(pattern.test('aXb')).toBe(false);
  });
});