// Shared query-parameter helpers for list endpoints (pagination, search, filters).
// Every parser returns { ok: true, value } or { ok: false, body: { error, field } }.
// Controllers send failures with: res.status(400).json(result.body)

const DIGITS_ONLY = /^\d+$/;

const fail = (field, error) => ({ ok: false, body: { error, field } });
const succeed = (value) => ({ ok: true, value });

// Express gives an array when a parameter is repeated (?page=1&page=2).
const isRepeated = (value) => Array.isArray(value);

const parseWholeNumber = (raw, field, { defaultValue, min, max }) => {
  if (raw === undefined) {
    return succeed(defaultValue);
  }
  if (isRepeated(raw)) {
    return fail(field, `${field} must be given only once`);
  }
  if (typeof raw !== 'string' || !DIGITS_ONLY.test(raw)) {
    return fail(field, `${field} must be a whole number`);
  }
  const number = Number(raw);
  if (!Number.isSafeInteger(number) || number < min) {
    return fail(field, `${field} must be at least ${min}`);
  }
  if (max !== undefined && number > max) {
    return fail(field, `${field} must be at most ${max}`);
  }
  return succeed(number);
};

const parsePagination = (
  query,
  {
    allowedSortFields,
    defaultSort,
    defaultOrder = 'asc',
    defaultLimit = 10,
    maxLimit = 50,
  },
) => {
  const page = parseWholeNumber(query.page, 'page', {
    defaultValue: 1,
    min: 1,
  });
  if (!page.ok) {
    return page;
  }

  const limit = parseWholeNumber(query.limit, 'limit', {
    defaultValue: defaultLimit,
    min: 1,
    max: maxLimit,
  });
  if (!limit.ok) {
    return limit;
  }

  let sort = defaultSort;
  if (query.sort !== undefined) {
    if (isRepeated(query.sort) || typeof query.sort !== 'string') {
      return fail('sort', 'sort must be given only once');
    }
    // Own-property check, so "constructor" or "__proto__" can never pass.
    if (!allowedSortFields.includes(query.sort)) {
      return fail('sort', `sort must be one of: ${allowedSortFields.join(', ')}`);
    }
    sort = query.sort;
  }

  let order = defaultOrder;
  if (query.order !== undefined) {
    if (isRepeated(query.order) || !['asc', 'desc'].includes(query.order)) {
      return fail('order', 'order must be asc or desc');
    }
    order = query.order;
  }

  return succeed({
    page: page.value,
    limit: limit.value,
    skip: (page.value - 1) * limit.value,
    sort,
    order,
  });
};

// MongoDB sort object. The tiebreaker is always last, so equal values
// keep a stable order and pages never repeat or skip records.
const buildSort = (sort, order, tiebreaker) => {
  const direction = order === 'desc' ? -1 : 1;
  const sortObject = { [sort]: direction };
  if (tiebreaker !== sort) {
    sortObject[tiebreaker] = direction;
  }
  return sortObject;
};

const buildPagination = ({ page, limit, totalItems }) => {
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  };
};

// Absent -> ok with undefined. Present -> trimmed, 1 to 100 characters.
const parseSearchText = (raw, field = 'q') => {
  if (raw === undefined) {
    return succeed(undefined);
  }
  if (isRepeated(raw) || typeof raw !== 'string') {
    return fail(field, `${field} must be given only once`);
  }
  const text = raw.trim();
  if (text.length < 1 || text.length > 100) {
    return fail(field, `${field} must be 1 to 100 characters`);
  }
  return succeed(text);
};

// Absent -> ok with undefined. Present -> lowercased and must be allowed.
const parseEnumValue = (raw, allowedValues, field) => {
  if (raw === undefined) {
    return succeed(undefined);
  }
  if (isRepeated(raw) || typeof raw !== 'string') {
    return fail(field, `${field} must be given only once`);
  }
  const value = raw.trim().toLowerCase();
  if (!allowedValues.includes(value)) {
    return fail(field, `${field} must be one of: ${allowedValues.join(', ')}`);
  }
  return succeed(value);
};

// Absent -> ok with undefined. Present -> YYYY-MM-DD, a real date, as UTC midnight.
const parseDateValue = (raw, field) => {
  if (raw === undefined) {
    return succeed(undefined);
  }
  if (isRepeated(raw) || typeof raw !== 'string') {
    return fail(field, `${field} must be given only once`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return fail(field, `${field} must be a date written YYYY-MM-DD`);
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  // Rejects impossible dates: JavaScript would roll 2026-02-31 into March.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    return fail(field, `${field} is not a real date`);
  }
  return succeed(date);
};

// Escapes user text so it is matched literally inside a RegExp.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export {
  parsePagination,
  buildSort,
  buildPagination,
  parseSearchText,
  parseEnumValue,
  parseDateValue,
  escapeRegex,
};