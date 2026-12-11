import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import seededSchedules from '../src/db/seeds/schedules.json' with { type: 'json' };

describe('GET /api/schedules', () => {
  test('returns all seeded schedules', async () => {
    const response = await request(app).get('/api/schedules');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toBeInstanceOf(Array);
    expect(response.body).toHaveLength(seededSchedules.length);

    for (const seeded of seededSchedules) {
      expect(response.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: seeded.id,
            tripId: seeded.tripId,
            departureTime: seeded.departureTime,
            arrivalTime: seeded.arrivalTime,
            daysOfWeek: seeded.daysOfWeek,
            status: seeded.status,
          }),
        ])
      );
    }
  });
});

describe('GET /api/schedules/:id', () => {
  test('returns a known schedule by its numeric ID', async () => {
    const response = await request(app).get('/api/schedules/1');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toMatchObject({
      id: 1,
      tripId: 'alpine-panorama',
      departureTime: '08:30',
      arrivalTime: '13:00',
      daysOfWeek: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
      status: true,
    });
  });

  test('returns 404 for a nonexistent schedule ID', async () => {
    const response = await request(app).get('/api/schedules/999');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'Schedule not found',
    });
  });

  test('returns 404 for a nonnumeric schedule ID', async () => {
    const response = await request(app).get('/api/schedules/abc');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'Schedule not found',
    });
  });
});