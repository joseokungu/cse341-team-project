import { describe, expect, test } from 'vitest';
import {
  TRIP_REGIONS,
  TRIP_SEASONS,
  validateTripInput
} from '../src/includes/trip-validation.js';

const validTrip = () => ({
  id: 'lakeside-limited',
  name: 'Lakeside Limited',
  description: 'A slow ride along the lake with mountain views.',
  region: 'central',
  startStation: 'nagoya',
  endStation: 'toyama',
  duration: '3 hours',
  distance: 95,
  bestSeason: 'autumn'
});

describe('validateTripInput on create', () => {
  test('accepts a trip with only the required fields and returns them unchanged', () => {
    const result = validateTripInput(validTrip());

    expect(result).toEqual({ ok: true, value: validTrip() });
  });

  test('accepts the optional fields', () => {
    const body = {
      ...validTrip(),
      highlights: ['Lake views', 'Old town'],
      operatingMonths: [4, 5, 6],
      imageUrl: '/images/routes/lakeside-limited.png'
    };

    expect(validateTripInput(body)).toEqual({ ok: true, value: body });
  });

  test('trims text fields', () => {
    const result = validateTripInput({
      ...validTrip(),
      name: '  Lakeside Limited  ',
      highlights: ['  Lake views ']
    });

    expect(result.ok).toBe(true);
    expect(result.value.name).toBe('Lakeside Limited');
    expect(result.value.highlights).toEqual(['Lake views']);
  });

  test('accepts every region and season in the shared lists', () => {
    for (const region of TRIP_REGIONS) {
      expect(validateTripInput({ ...validTrip(), region }).ok).toBe(true);
    }
    for (const bestSeason of TRIP_SEASONS) {
      expect(validateTripInput({ ...validTrip(), bestSeason }).ok).toBe(true);
    }
  });

  test.each([
    'id',
    'name',
    'description',
    'region',
    'startStation',
    'endStation',
    'duration',
    'distance',
    'bestSeason'
  ])('reports %s when it is missing', (field) => {
    const body = validTrip();
    delete body[field];

    expect(validateTripInput(body)).toEqual({
      ok: false,
      body: { error: `${field} is required`, field }
    });
  });

  test.each([
    ['id', 'Has Spaces'],
    ['id', 'UPPER'],
    ['id', 'double--hyphen'],
    ['id', '-leading'],
    ['id', ''],
    ['id', 'a'.repeat(61)],
    ['id', 5],
    ['name', ''],
    ['name', '   '],
    ['name', 123],
    ['name', 'a'.repeat(101)],
    ['description', 'a'.repeat(1001)],
    ['region', 'mars'],
    ['region', 'Central'],
    ['region', null],
    ['bestSeason', 'monsoon'],
    ['distance', 0],
    ['distance', -5],
    ['distance', '180'],
    ['distance', null],
    ['highlights', 'not a list'],
    ['highlights', [1]],
    ['highlights', ['']],
    ['highlights', Array.from({ length: 11 }, () => 'x')],
    ['operatingMonths', [0]],
    ['operatingMonths', [13]],
    ['operatingMonths', [1.5]],
    ['operatingMonths', [3, 3]],
    ['operatingMonths', ['3']],
    ['imageUrl', 'javascript:alert(1)'],
    ['imageUrl', ''],
    ['imageUrl', 42]
  ])('rejects %s = %j and names the field', (field, value) => {
    const result = validateTripInput({ ...validTrip(), [field]: value });

    expect(result.ok).toBe(false);
    expect(result.body.field).toBe(field);
    expect(result.body.error).toEqual(expect.any(String));
  });

  test('rejects a field that is not part of a trip', () => {
    expect(validateTripInput({ ...validTrip(), price: 10 })).toEqual({
      ok: false,
      body: { error: 'price is not a valid trip field', field: 'price' }
    });
  });

  test.each([undefined, null, 'text', 5, []])('rejects a body that is %j', (body) => {
    expect(validateTripInput(body)).toEqual({
      ok: false,
      body: { error: 'Request body must be a JSON object', field: 'body' }
    });
  });

  test('rejects a __proto__ key as an unknown field', () => {
    const body = JSON.parse('{"__proto__": {"admin": true}}');

    expect(validateTripInput(body).body.field).toBe('__proto__');
  });
});

describe('validateTripInput on update (partial)', () => {
  const options = { partial: true, currentId: 'alpine-panorama' };

  test('accepts any subset of fields and returns only those', () => {
    const result = validateTripInput({ name: 'New name', distance: 200 }, options);

    expect(result).toEqual({ ok: true, value: { name: 'New name', distance: 200 } });
  });

  test('accepts the same id in the body and leaves it out of the changes', () => {
    const result = validateTripInput({ id: 'alpine-panorama', name: 'New name' }, options);

    expect(result).toEqual({ ok: true, value: { name: 'New name' } });
  });

  test('rejects a different id', () => {
    expect(validateTripInput({ id: 'other-trip' }, options)).toEqual({
      ok: false,
      body: { error: 'id cannot be changed', field: 'id' }
    });
  });

  test('rejects an empty body, and a body with only the same id', () => {
    const empty = validateTripInput({}, options);
    const onlyId = validateTripInput({ id: 'alpine-panorama' }, options);

    expect(empty.body).toEqual({ error: 'Send at least one field to update', field: 'body' });
    expect(onlyId.body).toEqual({ error: 'Send at least one field to update', field: 'body' });
  });

  test('applies the same value rules as create', () => {
    expect(validateTripInput({ region: 'mars' }, options).body.field).toBe('region');
    expect(validateTripInput({ distance: -1 }, options).body.field).toBe('distance');
    expect(validateTripInput({ price: 1 }, options).body.field).toBe('price');
  });
});
