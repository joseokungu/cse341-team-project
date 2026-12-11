
import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('Schedule and trip relationships', () => {
  test('returns only schedules belonging to the requested trip', async () => {
    const response = await request(app)
      .get('/api/trips/alpine-panorama/schedules');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);

    for (const schedule of response.body) {
      expect(schedule.tripId).toBe('alpine-panorama');
    }
  });

  test('keeps schedules associated with their correct trips', async () => {
    const [alpineResponse, coastalResponse] = await Promise.all([
      request(app).get('/api/trips/alpine-panorama/schedules'),
      request(app).get('/api/trips/coastal-breeze/schedules'),
    ]);

    expect(alpineResponse.status).toBe(200);
    expect(coastalResponse.status).toBe(200);

    expect(alpineResponse.body).toHaveLength(2);
    expect(coastalResponse.body).toHaveLength(2);

    expect(
      alpineResponse.body.every(
        (schedule) => schedule.tripId === 'alpine-panorama'
      )
    ).toBe(true);

    expect(
      coastalResponse.body.every(
        (schedule) => schedule.tripId === 'coastal-breeze'
      )
    ).toBe(true);

    const alpineIds = alpineResponse.body.map((schedule) => schedule.id);
    const coastalIds = coastalResponse.body.map((schedule) => schedule.id);

    expect(alpineIds).not.toEqual(
      expect.arrayContaining(coastalIds)
    );
  });
});
