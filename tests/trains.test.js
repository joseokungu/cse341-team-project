
import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';

// These tests run against a temporary in-memory MongoDB.
// tests/setup.js resets it to starter data before every test.

describe('GET /api/trains', () => {
  test('returns a successful JSON response', async () => {
    const response = await request(app).get('/api/trains');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toHaveProperty('trains');
    expect(response.body).toHaveProperty('pagination');
    expect(response.body).toHaveProperty('filters');
    expect(response.body.trains).toBeInstanceOf(Array);
  });

  test('returns the starter trains and pagination metadata', async () => {
    const response = await request(app).get('/api/trains');

    expect(response.status).toBe(200);
    expect(response.body.trains).toHaveLength(4);

    expect(response.body.trains).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'series-e353',
          name: 'Series E353 Limited Express',
          powerSource: 'Electric'
        })
      ])
    );

    expect(response.body.pagination).toEqual({
      currentPage: 1,
      totalPages: 1,
      totalTrains: 4,
      limit: 10
    });
  });

  test('returns the default filter values', async () => {
    const response = await request(app).get('/api/trains');

    expect(response.body.filters).toEqual({
      search: '',
      type: '',
      sortBy: 'name',
      sortOrder: 'asc'
    });
  });

  test('returns a train added to the test database', async () => {
    await getDb().collection('trains').insertOne({
      id: 'test-express',
      name: 'Test Express',
      operator: 'Test Railway'
    });

    const response = await request(app).get('/api/trains');

    expect(response.status).toBe(200);
    expect(response.body.trains).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'test-express',
          name: 'Test Express'
        })
      ])
    );

    expect(response.body.pagination.totalTrains).toBe(5);
  });

  test('searches trains by name', async () => {
    const response = await request(app)
      .get('/api/trains')
      .query({ search: 'series e353' });

    expect(response.status).toBe(200);
    expect(response.body.trains).toHaveLength(1);
    expect(response.body.trains[0].id).toBe('series-e353');
  });

  test('filters trains by type', async () => {
    const response = await request(app)
      .get('/api/trains')
      .query({ type: 'Steam Excursion' });

    expect(response.status).toBe(200);
    expect(response.body.trains).toHaveLength(1);
    expect(response.body.trains[0].id).toBe('steam-c11');
  });

  test('sorts trains by maximum speed in ascending order', async () => {
    const response = await request(app)
      .get('/api/trains')
      .query({ sortBy: 'speed', sortOrder: 'asc' });

    expect(response.status).toBe(200);

    const speeds = response.body.trains.map((item) => item.maxSpeedKmh);

    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
  });
});

describe('GET /trains', () => {
  test('renders the trains page', async () => {
    const response = await request(app).get('/trains');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
  });
});