import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

// The starter data has 6 trips. This adds more so a full default page (10) exists.
const addTrips = async (count) => {
  const documents = Array.from({ length: count }, (_, index) => ({
    id: `extra-${String(index).padStart(2, '0')}`,
    name: `Extra Trip ${String(index).padStart(2, '0')}`,
    region: 'central',
    bestSeason: 'spring',
    distance: 100
  }));

  await getDb().collection('trips').insertMany(documents);
};

describe('GET /api/trips pagination', () => {
  test('returns the first page with metadata', async () => {
    const response = await request(app).get('/api/trips?limit=4&page=1');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(4);
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 4,
      totalItems: 6,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false
    });
  });

  test('returns the partial last page', async () => {
    const response = await request(app).get('/api/trips?limit=4&page=2');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.pagination).toMatchObject({
      page: 2,
      totalItems: 6,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true
    });
  });

  test('defaults to 10 per page', async () => {
    await addTrips(6);

    const response = await request(app).get('/api/trips');

    expect(response.body.data).toHaveLength(10);
    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 10,
      totalItems: 12,
      totalPages: 2
    });
  });

  test('pages never overlap and together contain every trip once', async () => {
    await addTrips(6);

    const first = await request(app).get('/api/trips?limit=5&page=1');
    const second = await request(app).get('/api/trips?limit=5&page=2');
    const third = await request(app).get('/api/trips?limit=5&page=3');

    const ids = [...first.body.data, ...second.body.data, ...third.body.data]
      .map((trip) => trip.id);

    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });

  test('keeps a stable order when many trips share the same sort value', async () => {
    await addTrips(6);

    // All six extra trips have distance 100, so the id tiebreaker decides their order.
    const first = await request(app).get('/api/trips?sort=distance&limit=4&page=1');
    const second = await request(app).get('/api/trips?sort=distance&limit=4&page=2');
    const third = await request(app).get('/api/trips?sort=distance&limit=4&page=3');

    const ids = [...first.body.data, ...second.body.data, ...third.body.data]
      .map((trip) => trip.id);

    expect(new Set(ids).size).toBe(12);
  });

  test('sorts by name ascending by default', async () => {
    const response = await request(app).get('/api/trips');
    const names = response.body.data.map((trip) => trip.name);

    expect(names).toEqual([...names].sort());
    expect(response.body.query).toEqual({ sort: 'name', order: 'asc' });
  });

  test('sorts by distance descending', async () => {
    const response = await request(app).get('/api/trips?sort=distance&order=desc');
    const distances = response.body.data.map((trip) => trip.distance);

    expect(distances).toEqual([...distances].sort((a, b) => b - a));
    expect(response.body.query).toEqual({ sort: 'distance', order: 'desc' });
  });

  test('returns 200 with no trips for a page past the end', async () => {
    const response = await request(app).get('/api/trips?page=99');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toMatchObject({
      page: 99,
      totalItems: 6,
      totalPages: 1,
      hasNextPage: false
    });
  });

  test('returns 200 with empty metadata when there are no trips', async () => {
    await getDb().collection('trips').deleteMany({});

    const response = await request(app).get('/api/trips');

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
});

describe('GET /api/trips invalid query parameters', () => {
  test.each([
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=abc', 'page'],
    ['page=1.5', 'page'],
    ['page=1&page=2', 'page'],
    ['limit=0', 'limit'],
    ['limit=51', 'limit'],
    ['limit=ten', 'limit'],
    ['sort=passwordHash', 'sort'],
    ['sort=constructor', 'sort'],
    ['order=banana', 'order']
  ])('returns 400 for %s', async (queryString, field) => {
    const response = await request(app).get(`/api/trips?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toBeTypeOf('string');
  });
});
