// Validation for the trip write routes (POST /api/trips and PUT /api/trips/:id).
// validateTripInput returns { ok: true, value } or { ok: false, body: { error, field } },
// the same shape as the helpers in query-params.js. Controllers send failures with:
// res.status(400).json(result.body)

// Values the region and season fields accept. The trip list page builds its filter
// dropdowns from the same lists, so the filters and the write routes always agree.
export const TRIP_REGIONS = ['central', 'hokkaido', 'kansai', 'northern'];
export const TRIP_SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// Trip ids are used in URLs and by schedules and bookings (tripId), so they are slugs:
// lowercase letters and numbers separated by single hyphens, like "alpine-panorama".
const TRIP_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const REQUIRED_FIELDS = [
  'id',
  'name',
  'description',
  'region',
  'startStation',
  'endStation',
  'duration',
  'distance',
  'bestSeason'
];
const OPTIONAL_FIELDS = ['highlights', 'operatingMonths', 'imageUrl'];
const ALLOWED_FIELDS = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS];

const fail = (field, error) => ({ ok: false, body: { error, field } });

const isPlainObject = (value) => {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
};

// Each rule below returns { value } for a good input or { error } for a bad one.
const accept = (value) => ({ value });
const reject = (error) => ({ error });

const textRule = (field, maxLength) => (raw) => {
  if (typeof raw !== 'string') {
    return reject(`${field} must be a string`);
  }
  const text = raw.trim();
  if (text.length === 0) {
    return reject(`${field} cannot be empty`);
  }
  if (text.length > maxLength) {
    return reject(`${field} must be at most ${maxLength} characters`);
  }
  return accept(text);
};

const idRule = (raw) => {
  if (typeof raw !== 'string') {
    return reject('id must be a string');
  }
  const id = raw.trim();
  if (id.length === 0 || id.length > 60 || !TRIP_ID_PATTERN.test(id)) {
    return reject(
      'id must be 1 to 60 lowercase letters, numbers, or single hyphens (for example alpine-panorama)'
    );
  }
  return accept(id);
};

// The value must match one of the allowed values exactly. Nothing is changed silently.
const enumRule = (field, allowed) => (raw) => {
  if (typeof raw !== 'string' || !allowed.includes(raw)) {
    return reject(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return accept(raw);
};

const distanceRule = (raw) => {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return reject('distance must be a number greater than 0 (kilometers)');
  }
  return accept(raw);
};

const highlightsRule = (raw) => {
  if (!Array.isArray(raw) || raw.length > 10) {
    return reject('highlights must be a list of at most 10 texts');
  }
  const highlights = [];
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > 100) {
      return reject('each highlight must be a text of 1 to 100 characters');
    }
    highlights.push(item.trim());
  }
  return accept(highlights);
};

const operatingMonthsRule = (raw) => {
  if (!Array.isArray(raw) || raw.length > 12) {
    return reject('operatingMonths must be a list of at most 12 month numbers');
  }
  const seen = new Set();
  for (const month of raw) {
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return reject('each operating month must be a whole number from 1 to 12');
    }
    if (seen.has(month)) {
      return reject('operatingMonths cannot repeat a month');
    }
    seen.add(month);
  }
  return accept(raw);
};

// The image is shown in an <img> tag, so only a site path or an http(s) address is
// accepted. This rejects values such as "javascript:...".
const imageUrlRule = (raw) => {
  if (typeof raw !== 'string') {
    return reject('imageUrl must be a string');
  }
  const url = raw.trim();
  if (url.length === 0 || url.length > 200 || !/^(\/|https?:\/\/)/.test(url)) {
    return reject('imageUrl must be a site path or an http(s) address of at most 200 characters');
  }
  return accept(url);
};

const FIELD_RULES = {
  id: idRule,
  name: textRule('name', 100),
  description: textRule('description', 1000),
  region: enumRule('region', TRIP_REGIONS),
  startStation: textRule('startStation', 50),
  endStation: textRule('endStation', 50),
  duration: textRule('duration', 50),
  distance: distanceRule,
  highlights: highlightsRule,
  bestSeason: enumRule('bestSeason', TRIP_SEASONS),
  operatingMonths: operatingMonthsRule,
  imageUrl: imageUrlRule
};

// Checks the body of a trip request and returns only the known, cleaned fields.
//   create (default): every required field must be present.
//   partial: true (update): any subset of the fields may be sent, but at least one.
//     `currentId` is the id in the URL. The body may repeat it, but cannot change it,
//     because schedules and bookings refer to the trip by id.
// Unknown fields are reported first, then a missing required field, then bad values in
// the order they appear in the body. Only the first problem found is returned.
export const validateTripInput = (body, { partial = false, currentId } = {}) => {
  if (!isPlainObject(body)) {
    return fail('body', 'Request body must be a JSON object');
  }

  const sent = Object.keys(body);
  for (const field of sent) {
    if (!ALLOWED_FIELDS.includes(field)) {
      return fail(field, `${field} is not a valid trip field`);
    }
  }

  if (!partial) {
    for (const field of REQUIRED_FIELDS) {
      if (!Object.hasOwn(body, field)) {
        return fail(field, `${field} is required`);
      }
    }
  }

  const value = {};
  for (const field of sent) {
    if (partial && field === 'id') {
      if (body.id !== currentId) {
        return fail('id', 'id cannot be changed');
      }
      continue;
    }

    const result = FIELD_RULES[field](body[field]);
    if (result.error) {
      return fail(field, result.error);
    }
    value[field] = result.value;
  }

  if (partial && Object.keys(value).length === 0) {
    return fail('body', 'Send at least one field to update');
  }

  return { ok: true, value };
};
