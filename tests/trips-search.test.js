import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

// Starter data (6 trips):
//   central:  alpine-panorama (autumn), gorge-explorer (autumn)
//   kansai:   sakura-valley (spring), romantic-gorge (autumn)
//   northern: coastal-breeze (summer)
//   hokkaido: winter-wetlands (winter)
const idsOf = (response) => response.body.data.map((trip) => trip.id).sort();

describe('GET /api/trips filters', () => {
  test('region returns only trips in that region', async () => {
    const response = await request(app).get('/api/trips?region=central');

    expect(response.status).toBe(200);
    expect(idsOf(response)).toEqual(['alpine-panorama', 'gorge-explorer']);
    expect(response.body.pagination.totalItems).toBe(2);
    expect(response.body.query).toMatchObject({ region: 'central' });
  });

  test('season returns only trips with that best season', async () => {
    const response = await request(app).get('/api/trips?season=autumn');

    expect(idsOf(response)).toEqual([
      'alpine-panorama',
      'gorge-explorer',
      'romantic-gorge'
    ]);
    expect(response.body.query).toMatchObject({ season: 'autumn' });
  });

  test('region and season together return only trips matching both', async () => {
    const response = await request(app).get('/api/trips?region=kansai&season=autumn');

    expect(idsOf(response)).toEqual(['romantic-gorge']);
    expect(response.body.pagination.totalItems).toBe(1);
  });

  test('filter values are not case sensitive', async () => {
    const response = await request(app).get('/api/trips?region=Central');

    expect(idsOf(response)).toEqual(['alpine-panorama', 'gorge-explorer']);
    expect(response.body.query.region).toBe('central');
  });

  test('a filter with no matches returns an empty page, not an error', async () => {
    const response = await request(app).get('/api/trips?region=hokkaido&season=spring');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      totalItems: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    });
  });

  test('pagination counts only the filtered trips', async () => {
    const first = await request(app).get('/api/trips?season=autumn&limit=2&page=1');
    const second = await request(app).get('/api/trips?season=autumn&limit=2&page=2');

    expect(first.body.data).toHaveLength(2);
    expect(first.body.pagination).toMatchObject({
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true
    });
    expect(second.body.data).toHaveLength(1);
    expect(second.body.pagination).toMatchObject({
      totalItems: 3,
      hasNextPage: false,
      hasPreviousPage: true
    });
  });

  test('filters work together with sorting', async () => {
    const response = await request(app)
      .get('/api/trips?season=autumn&sort=distance&order=desc');
    const distances = response.body.data.map((trip) => trip.distance);

    expect(distances).toEqual([...distances].sort((a, b) => b - a));
    expect(response.body.query).toMatchObject({
      season: 'autumn',
      sort: 'distance',
      order: 'desc'
    });
  });
});

describe('GET /api/trips keyword search', () => {
  test('finds a word in a trip name', async () => {
    const response = await request(app).get('/api/trips?q=alpine');

    expect(idsOf(response)).toEqual(['alpine-panorama']);
    expect(response.body.query.q).toBe('alpine');
  });

  test('finds a word that is only in a description', async () => {
    const response = await request(app).get('/api/trips?q=steam');

    expect(idsOf(response)).toEqual(['winter-wetlands']);
  });

  test('matches part of a word', async () => {
    const response = await request(app).get('/api/trips?q=alp');

    expect(idsOf(response)).toContain('alpine-panorama');
  });

  test('is not case sensitive', async () => {
    const response = await request(app).get('/api/trips?q=ALPINE');

    expect(idsOf(response)).toEqual(['alpine-panorama']);
  });

  test('trims the search text', async () => {
    const response = await request(app).get('/api/trips?q=%20%20alpine%20%20');

    expect(idsOf(response)).toEqual(['alpine-panorama']);
    expect(response.body.query.q).toBe('alpine');
  });

  test('searches both name and description', async () => {
    const response = await request(app).get('/api/trips?q=gorge');

    expect(idsOf(response)).toEqual(['gorge-explorer', 'romantic-gorge']);
  });

  test('regular expression characters are searched for literally', async () => {
    const dotStar = await request(app).get('/api/trips?q=.*');
    const bracket = await request(app).get('/api/trips?q=(');

    expect(dotStar.status).toBe(200);
    expect(dotStar.body.data).toEqual([]);
    expect(bracket.status).toBe(200);
    expect(bracket.body.data).toEqual([]);
  });

  test('a search with no matches returns an empty page', async () => {
    const response = await request(app).get('/api/trips?q=zzzz');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
    expect(response.body.pagination.totalPages).toBe(0);
  });

  test('search combines with the filters', async () => {
    const response = await request(app).get('/api/trips?q=gorge&region=central');

    expect(idsOf(response)).toEqual(['gorge-explorer']);
    expect(response.body.pagination.totalItems).toBe(1);
  });

  test('search finds trips added to the database', async () => {
    await getDb().collection('trips').insertOne({
      id: 'zephyr-line',
      name: 'Zephyr Line',
      description: 'A breezy ride',
      region: 'central',
      bestSeason: 'spring',
      distance: 50
    });

    const response = await request(app).get('/api/trips?q=zephyr');

    expect(idsOf(response)).toEqual(['zephyr-line']);
  });
});

describe('GET /api/trips invalid filters', () => {
  test.each([
    ['region=mars', 'region'],
    ['region=', 'region'],
    ['region=central&region=kansai', 'region'],
    ['season=monsoon', 'season'],
    ['season=', 'season'],
    ['season=autumn&season=winter', 'season'],
    ['q=', 'q'],
    ['q=%20%20%20', 'q'],
    [`q=${'x'.repeat(101)}`, 'q'],
    ['q=a&q=b', 'q']
  ])('returns 400 for %s', async (queryString, field) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toBeTypeOf('string');
  });

  test('accepts a search of exactly 100 characters', async () => {
    const response = await request(app).get(`/api/trips?q=${'x'.repeat(100)}`);

    expect(response.status).toBe(200);
  });
});

describe('GET /trips filter controls', () => {
  test('renders the filter form with options from the allowed values', async () => {
    const response = await request(app).get('/trips');

    expect(response.status).toBe(200);
    expect(response.text).toContain('id="trips-filters"');
    expect(response.text).toContain('id="trip-search"');
    expect(response.text).toContain('id="trips-clear"');
    expect(response.text).toContain('<option value="hokkaido">Hokkaido</option>');
    expect(response.text).toContain('<option value="winter">Winter</option>');
    expect(response.text).not.toContain('id="region-filter" disabled');
  });
});
