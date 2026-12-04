import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import seededTrips from '../src/db/seeds/trips.json' with { type: 'json' };
import { createTestUser, signIn } from './helpers/auth.js';

// Read tests for the trips API (Week 6, Feature Set 1, Task 1).
// tests/trips.test.js already checks the basic list, one trip, the 404 body, and the
// pages. This file adds the cases it does not cover: every key field on every trip,
// exact seeded values, id matching rules, and public access.

// The starter data is imported by the database seeding code too, and the MongoDB driver
// adds an `_id` to the objects it inserts. Compare against a copy without that `_id`,
// because the API returns it as a string and tests must not depend on generated ids.
const withoutId = (trip) => {
  const { _id, ...fields } = trip;
  return fields;
};

const keyFields = {
  id: 'string',
  name: 'string',
  description: 'string',
  region: 'string',
  startStation: 'string',
  endStation: 'string',
  duration: 'string',
  distance: 'number',
  bestSeason: 'string',
  imageUrl: 'string'
};

describe('GET /api/trips read behavior', () => {
  test('returns every seeded trip with all of its key fields', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(seededTrips.length);

    for (const trip of response.body.data) {
      for (const [field, type] of Object.entries(keyFields)) {
        expect(typeof trip[field], `${trip.id} ${field}`).toBe(type);
      }
      expect(Array.isArray(trip.highlights), `${trip.id} highlights`).toBe(true);
      expect(Array.isArray(trip.operatingMonths), `${trip.id} operatingMonths`).toBe(true);
    }
  });

  test('returns each seeded trip exactly as it appears in the starter data', async () => {
    const response = await request(app).get('/api/trips');

    for (const seeded of seededTrips) {
      const returned = response.body.data.find((trip) => trip.id === seeded.id);

      expect(returned, `${seeded.id} is in the list`).toBeDefined();
      expect(returned).toMatchObject(withoutId(seeded));
    }
  });

  test('lets a signed-out visitor read the list', async () => {
    const response = await request(app).get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(6);
  });

  test('lets a signed-in customer read the same list', async () => {
    const customer = await createTestUser({ role: 'customer' });
    const agent = request.agent(app);
    await signIn(agent, customer);

    const response = await agent.get('/api/trips');

    expect(response.status).toBe(200);
    expect(response.body.data.map((trip) => trip.id).sort()).toEqual(
      seededTrips.map((trip) => trip.id).sort()
    );
  });
});

describe('GET /api/trips/:id read behavior', () => {
  test('returns the known values for the Alpine Panorama Express', async () => {
    const response = await request(app).get('/api/trips/alpine-panorama');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: 'alpine-panorama',
      name: 'Alpine Panorama Express',
      region: 'central',
      startStation: 'nagoya',
      endStation: 'toyama',
      duration: '4.5 hours',
      distance: 180,
      bestSeason: 'autumn',
      operatingMonths: [4, 5, 6, 7, 8, 9, 10, 11]
    });
  });

  test('returns the known values for the Winter Wetlands Steam Train', async () => {
    const response = await request(app).get('/api/trips/winter-wetlands');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: 'winter-wetlands',
      name: 'Winter Wetlands Steam Train',
      region: 'hokkaido',
      startStation: 'kushiro',
      endStation: 'shibecha',
      distance: 31,
      bestSeason: 'winter',
      operatingMonths: [1, 2]
    });
  });

  test.each(seededTrips.map((trip) => [trip.id]))(
    'returns the full seeded record for %s',
    async (id) => {
      const seeded = withoutId(seededTrips.find((trip) => trip.id === id));

      const response = await request(app).get(`/api/trips/${id}`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject(seeded);
    }
  );

  test('returns a different trip for a different id', async () => {
    const first = await request(app).get('/api/trips/alpine-panorama');
    const second = await request(app).get('/api/trips/gorge-explorer');

    expect(first.body.id).not.toBe(second.body.id);
    expect(first.body.name).not.toBe(second.body.name);
  });

  test('lets a signed-in customer read one trip', async () => {
    const customer = await createTestUser({ role: 'customer' });
    const agent = request.agent(app);
    await signIn(agent, customer);

    const response = await agent.get('/api/trips/sakura-valley');

    expect(response.status).toBe(200);
    expect(response.body.id).toBe('sakura-valley');
  });

  test.each([
    ['a different letter case', 'Alpine-Panorama'],
    ['only part of an id', 'alpine'],
    ['an id with extra characters', 'alpine-panorama-2'],
    ['a blank id', '%20']
  ])('returns 404 for %s', async (_description, id) => {
    const response = await request(app).get(`/api/trips/${id}`);

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toEqual({ error: 'Trip not found' });
  });
});
