import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';

// Pagination, filter, and search tests for the trips API (Week 6, Feature Set 1, Task 3).
// tests/trips-pagination.test.js and tests/trips-search.test.js already cover the basics.
// This file adds what they do not: exact record order across pages, every sort field,
// the id tiebreaker, filters combined with sorting and paging, and what the response
// reports for filtered or empty results.
//
// Seeded trips, for reference:
//   alpine-panorama  central   autumn  180   Alpine Panorama Express
//   coastal-breeze   northern  summer  147   Coastal Breeze Line
//   sakura-valley    kansai    spring   63   Sakura Valley Limited
//   gorge-explorer   central   autumn   20   Kurobe Gorge Explorer
//   winter-wetlands  hokkaido  winter   31   Winter Wetlands Steam Train
//   romantic-gorge   kansai    autumn    7   Sagano Romantic Train

const idsOf = (response) => response.body.data.map((trip) => trip.id);

const byName = [
  'alpine-panorama',
  'coastal-breeze',
  'gorge-explorer',
  'romantic-gorge',
  'sakura-valley',
  'winter-wetlands'
];

describe('GET /api/trips order across pages', () => {
  test('returns the trips in name order, two per page, with correct metadata on every page', async () => {
    const first = await request(app).get('/api/trips?limit=2&page=1');
    const second = await request(app).get('/api/trips?limit=2&page=2');
    const third = await request(app).get('/api/trips?limit=2&page=3');

    expect(idsOf(first)).toEqual(byName.slice(0, 2));
    expect(idsOf(second)).toEqual(byName.slice(2, 4));
    expect(idsOf(third)).toEqual(byName.slice(4, 6));

    expect(first.body.pagination).toEqual({
      page: 1, limit: 2, totalItems: 6, totalPages: 3,
      hasNextPage: true, hasPreviousPage: false
    });
    expect(second.body.pagination).toEqual({
      page: 2, limit: 2, totalItems: 6, totalPages: 3,
      hasNextPage: true, hasPreviousPage: true
    });
    expect(third.body.pagination).toEqual({
      page: 3, limit: 2, totalItems: 6, totalPages: 3,
      hasNextPage: false, hasPreviousPage: true
    });
  });

  test('walks every trip one page at a time, then returns an empty page', async () => {
    const seen = [];

    for (let page = 1; page <= 6; page += 1) {
      const response = await request(app).get(`/api/trips?limit=1&page=${page}`);

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.pagination.totalPages).toBe(6);
      seen.push(...idsOf(response));
    }

    expect(seen).toEqual(byName);

    const past = await request(app).get('/api/trips?limit=1&page=7');

    expect(past.status).toBe(200);
    expect(past.body.data).toEqual([]);
  });

  test('accepts the maximum limit of 50', async () => {
    const response = await request(app).get('/api/trips?limit=50');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(6);
    expect(response.body.pagination).toMatchObject({
      limit: 50, totalItems: 6, totalPages: 1,
      hasNextPage: false, hasPreviousPage: false
    });
  });
});

describe('GET /api/trips sorting', () => {
  test.each([
    ['name', byName],
    ['region', [
      'alpine-panorama', 'gorge-explorer',
      'winter-wetlands',
      'romantic-gorge', 'sakura-valley',
      'coastal-breeze'
    ]],
    ['distance', [
      'romantic-gorge', 'gorge-explorer', 'winter-wetlands',
      'sakura-valley', 'coastal-breeze', 'alpine-panorama'
    ]],
    ['bestSeason', [
      'alpine-panorama', 'gorge-explorer', 'romantic-gorge',
      'sakura-valley', 'coastal-breeze', 'winter-wetlands'
    ]]
  ])('sorts ascending by %s, using the trip id to order equal values', async (field, expected) => {
    const response = await request(app).get(`/api/trips?sort=${field}&order=asc`);

    expect(response.status).toBe(200);
    expect(idsOf(response)).toEqual(expected);
    expect(response.body.query).toEqual({ sort: field, order: 'asc' });
  });

  test('sorts descending and reverses the id tiebreaker too', async () => {
    const response = await request(app).get('/api/trips?sort=bestSeason&order=desc');

    expect(idsOf(response)).toEqual([
      'winter-wetlands', 'coastal-breeze', 'sakura-valley',
      'romantic-gorge', 'gorge-explorer', 'alpine-panorama'
    ]);
  });

  test('keeps the same order across pages when many trips share a sort value', async () => {
    // Three trips share bestSeason "autumn", so only the id tiebreaker keeps them stable.
    const first = await request(app).get('/api/trips?sort=bestSeason&limit=2&page=1');
    const second = await request(app).get('/api/trips?sort=bestSeason&limit=2&page=2');
    const third = await request(app).get('/api/trips?sort=bestSeason&limit=2&page=3');

    expect([...idsOf(first), ...idsOf(second), ...idsOf(third)]).toEqual([
      'alpine-panorama', 'gorge-explorer', 'romantic-gorge',
      'sakura-valley', 'coastal-breeze', 'winter-wetlands'
    ]);
  });
});

describe('GET /api/trips filters combined with sorting and paging', () => {
  test('filters, sorts, and pages together, and counts only the filtered trips', async () => {
    const first = await request(app)
      .get('/api/trips?season=autumn&sort=distance&order=desc&limit=2&page=1');
    const second = await request(app)
      .get('/api/trips?season=autumn&sort=distance&order=desc&limit=2&page=2');

    expect(idsOf(first)).toEqual(['alpine-panorama', 'gorge-explorer']);
    expect(idsOf(second)).toEqual(['romantic-gorge']);
    expect(first.body.pagination).toMatchObject({
      totalItems: 3, totalPages: 2, hasNextPage: true, hasPreviousPage: false
    });
    expect(second.body.pagination).toMatchObject({
      totalItems: 3, totalPages: 2, hasNextPage: false, hasPreviousPage: true
    });
    expect(first.body.query).toEqual({
      sort: 'distance', order: 'desc', season: 'autumn'
    });
  });

  test('combines region, season, and keyword', async () => {
    const response = await request(app)
      .get('/api/trips?region=central&season=autumn&q=kurobe');

    expect(idsOf(response)).toEqual(['gorge-explorer']);
    expect(response.body.pagination.totalItems).toBe(1);
  });

  test('returns no trips when the region and season never occur together', async () => {
    const response = await request(app).get('/api/trips?region=kansai&season=winter');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
  });

  test('reports the filtered totals for a page past the end of a filtered result', async () => {
    const response = await request(app).get('/api/trips?season=autumn&page=5');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toMatchObject({
      page: 5, totalItems: 3, totalPages: 1, hasNextPage: false
    });
  });

  test('reports zero totals when page 2 is requested and nothing matches', async () => {
    const response = await request(app)
      .get('/api/trips?region=hokkaido&season=spring&page=2');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toEqual({
      page: 2, limit: 10, totalItems: 0, totalPages: 0,
      hasNextPage: false, hasPreviousPage: false
    });
  });

  test('echoes every applied filter in lowercase and trimmed, along with sort and order', async () => {
    const response = await request(app)
      .get('/api/trips?region=Kansai&season=Spring&q=%20valley%20&sort=name&order=desc');

    expect(idsOf(response)).toEqual(['sakura-valley']);
    expect(response.body.query).toEqual({
      sort: 'name',
      order: 'desc',
      region: 'kansai',
      season: 'spring',
      q: 'valley'
    });
  });
});

describe('GET /api/trips keyword search fields', () => {
  test('finds a word that is only in a trip name', async () => {
    const response = await request(app).get('/api/trips?q=sagano');

    expect(idsOf(response)).toEqual(['romantic-gorge']);
  });

  test('finds a word that is only in a description', async () => {
    const response = await request(app).get('/api/trips?q=cherry');

    expect(idsOf(response)).toEqual(['sakura-valley']);
  });

  test('does not search the highlights', async () => {
    // "Hida River gorge" and "Mount Tateyama views" are highlights of alpine-panorama only.
    const hida = await request(app).get('/api/trips?q=hida');
    const tateyama = await request(app).get('/api/trips?q=tateyama');

    expect(hida.body.data).toEqual([]);
    expect(tateyama.body.data).toEqual([]);
  });

  test('returns every match for a common word, in name order', async () => {
    const response = await request(app).get('/api/trips?q=the');

    expect(idsOf(response)).toEqual([
      'alpine-panorama', 'coastal-breeze', 'gorge-explorer', 'romantic-gorge'
    ]);
  });
});

describe('GET /api/trips invalid parameters', () => {
  test.each([
    ['region=central&limit=0', 'limit'],
    ['region=mars&limit=5', 'region'],
    ['season=autumn&order=sideways', 'order'],
    ['q=alpine&sort=passwordHash', 'sort'],
    ['region=central&season=monsoon', 'season'],
    ['page=2&q=', 'q']
  ])('returns 400 for %s even though the other parameters are valid', async (queryString, field) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toBeTypeOf('string');
  });
});
