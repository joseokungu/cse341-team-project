import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import { createTestUser, signIn } from './helpers/auth.js';

// A valid trip that is not in the starter data.
const newTrip = () => ({
  id: 'lakeside-limited',
  name: 'Lakeside Limited',
  description: 'A slow ride along the lake with mountain views.',
  region: 'kansai',
  startStation: 'kyoto',
  endStation: 'osaka',
  duration: '2 hours',
  distance: 75,
  highlights: ['Lake views', 'Old town'],
  bestSeason: 'spring',
  operatingMonths: [3, 4, 5],
  imageUrl: '/images/routes/lakeside-limited.png'
});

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

const SEEDED_TRIP_COUNT = 6;

// Returns an agent that is signed in with the given role.
const signedInAs = async (role) => {
  const user = await createTestUser({ role });
  const agent = request.agent(app);
  await signIn(agent, user);
  return agent;
};

const tripsCollection = () => getDb().collection('trips');

// Every trip in the database as plain JSON, ordered by id. Two snapshots are equal only
// if no trip was added, removed, or changed in between.
const snapshotTrips = async () => {
  const trips = await tripsCollection().find({}).sort({ id: 1 }).toArray();
  return JSON.parse(JSON.stringify(trips));
};

// Inserts a trip straight into the database (not through the API), so the update and
// delete tests do not depend on the create route.
const insertTrip = async (overrides = {}) => {
  await tripsCollection().insertOne({ ...newTrip(), ...overrides });
};

// Removes the fields that change on every update, so a trip before and after can be
// compared field by field.
const withoutGeneratedFields = (trip) => {
  const { _id, updatedAt, ...fields } = trip;
  return fields;
};

describe('POST /api/trips', () => {
  test('lets an admin create a trip and responds 201 with the saved trip', async () => {
    const admin = await signedInAs('admin');

    const response = await admin.post('/api/trips').send(newTrip());

    expect(response.status).toBe(201);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers.location).toBe('/api/trips/lakeside-limited');
    expect(response.body).toMatchObject(newTrip());
    expect(response.body._id).toEqual(expect.any(String));
  });

  test('saves the trip in the database with the values that were sent', async () => {
    const admin = await signedInAs('admin');

    await admin.post('/api/trips').send(newTrip());

    const saved = await tripsCollection().findOne({ id: 'lakeside-limited' });
    expect(saved).toMatchObject(newTrip());
    expect(await tripsCollection().countDocuments()).toBe(SEEDED_TRIP_COUNT + 1);
  });

  test('makes the new trip available to the public read routes', async () => {
    const admin = await signedInAs('admin');
    await admin.post('/api/trips').send(newTrip());

    const detail = await request(app).get('/api/trips/lakeside-limited');
    const list = await request(app).get('/api/trips?q=lakeside');

    expect(detail.status).toBe(200);
    expect(detail.body.name).toBe('Lakeside Limited');
    expect(list.body.pagination.totalItems).toBe(1);
    expect(list.body.data[0].id).toBe('lakeside-limited');
  });

  test('creates a trip with only the required fields and defaults the optional ones', async () => {
    const admin = await signedInAs('admin');
    const body = newTrip();
    delete body.highlights;
    delete body.operatingMonths;
    delete body.imageUrl;

    const response = await admin.post('/api/trips').send(body);

    expect(response.status).toBe(201);
    expect(response.body.highlights).toEqual([]);
    expect(response.body.operatingMonths).toEqual([]);
    expect(response.body.imageUrl).toBeUndefined();
  });

  test('trims spaces around text values before saving', async () => {
    const admin = await signedInAs('admin');

    const response = await admin
      .post('/api/trips')
      .send({ ...newTrip(), name: '  Padded Name  ' });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe('Padded Name');
    const saved = await tripsCollection().findOne({ id: 'lakeside-limited' });
    expect(saved.name).toBe('Padded Name');
  });

  test.each(REQUIRED_FIELDS)('returns 400 naming %s when it is missing, and saves nothing', async (field) => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();
    const body = newTrip();
    delete body[field];

    const response = await admin.post('/api/trips').send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: `${field} is required`, field });
    expect(await snapshotTrips()).toEqual(before);
  });

  test.each([
    ['id', 'Has Spaces'],
    ['name', '   '],
    ['name', 123],
    ['region', 'mars'],
    ['bestSeason', 'monsoon'],
    ['distance', 0],
    ['distance', -5],
    ['distance', '75'],
    ['highlights', 'not a list'],
    ['operatingMonths', [13]],
    ['operatingMonths', [3, 3]],
    ['imageUrl', 'javascript:alert(1)'],
    ['price', 10]
  ])('returns 400 naming the field for %s = %j, and saves nothing', async (field, value) => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin.post('/api/trips').send({ ...newTrip(), [field]: value });

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toEqual(expect.any(String));
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 400 when the body is a list or is missing, and saves nothing', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const list = await admin.post('/api/trips').send([newTrip()]);
    const missing = await admin.post('/api/trips');

    expect(list.status).toBe(400);
    expect(list.body.field).toBe('body');
    expect(missing.status).toBe(400);
    expect(missing.body.field).toBe('body');
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 409 for an id that already exists and leaves the existing trip untouched', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin
      .post('/api/trips')
      .send({ ...newTrip(), id: 'alpine-panorama', name: 'Imposter' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'A trip with this id already exists',
      field: 'id'
    });
    expect(await snapshotTrips()).toEqual(before);
    const existing = await tripsCollection().findOne({ id: 'alpine-panorama' });
    expect(existing.name).toBe('Alpine Panorama Express');
  });

  test('returns 401 when nobody is signed in, and saves nothing', async () => {
    const before = await snapshotTrips();

    const response = await request(app).post('/api/trips').send(newTrip());

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 403 for a customer, and saves nothing', async () => {
    const customer = await signedInAs('customer');
    const before = await snapshotTrips();

    const response = await customer.post('/api/trips').send(newTrip());

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Forbidden' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('checks who is signed in before it checks the body', async () => {
    const customer = await signedInAs('customer');

    const signedOut = await request(app).post('/api/trips').send({});
    const asCustomer = await customer.post('/api/trips').send({});

    expect(signedOut.status).toBe(401);
    expect(asCustomer.status).toBe(403);
  });
});

describe('PUT /api/trips/:id', () => {
  test('lets an admin change fields and responds 200 with the updated trip', async () => {
    const admin = await signedInAs('admin');

    const response = await admin
      .put('/api/trips/alpine-panorama')
      .send({ name: 'Alpine Panorama Deluxe', distance: 190 });

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toMatchObject({
      id: 'alpine-panorama',
      name: 'Alpine Panorama Deluxe',
      distance: 190,
      region: 'central'
    });
  });

  test('saves the change and leaves every other field and every other trip untouched', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();
    const target = before.find((trip) => trip.id === 'alpine-panorama');

    await admin
      .put('/api/trips/alpine-panorama')
      .send({ name: 'Alpine Panorama Deluxe', distance: 190 });

    const after = await snapshotTrips();
    const updated = after.find((trip) => trip.id === 'alpine-panorama');

    expect(withoutGeneratedFields(updated)).toEqual({
      ...withoutGeneratedFields(target),
      name: 'Alpine Panorama Deluxe',
      distance: 190
    });
    const others = (trips) => trips.filter((trip) => trip.id !== 'alpine-panorama');
    expect(others(after)).toEqual(others(before));
  });

  test('shows the change on the public detail route', async () => {
    const admin = await signedInAs('admin');
    await admin.put('/api/trips/coastal-breeze').send({ bestSeason: 'autumn' });

    const response = await request(app).get('/api/trips/coastal-breeze');

    expect(response.status).toBe(200);
    expect(response.body.bestSeason).toBe('autumn');
  });

  test('accepts the same id in the body, so a full trip can be sent back', async () => {
    const admin = await signedInAs('admin');
    const trip = await tripsCollection().findOne({ id: 'sakura-valley' });
    const { _id, ...fields } = trip;

    const response = await admin
      .put('/api/trips/sakura-valley')
      .send({ ...fields, name: 'Sakura Valley Deluxe' });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Sakura Valley Deluxe');
    expect(response.body.id).toBe('sakura-valley');
  });

  test('returns 400 when the body tries to change the id, and changes nothing', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin
      .put('/api/trips/alpine-panorama')
      .send({ id: 'renamed-trip', name: 'Renamed' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'id cannot be changed', field: 'id' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test.each([
    ['region', 'mars'],
    ['distance', -1],
    ['name', ''],
    ['operatingMonths', [0]],
    ['price', 10]
  ])('returns 400 naming the field for %s = %j, and changes nothing', async (field, value) => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin.put('/api/trips/alpine-panorama').send({ [field]: value });

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 400 when no fields are sent, and changes nothing', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin.put('/api/trips/alpine-panorama').send({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Send at least one field to update', field: 'body' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 404 for an unknown trip and does not create it', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin.put('/api/trips/not-a-real-trip').send({ name: 'Ghost' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Trip not found' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 404, not 400, for an unknown trip even when the body is invalid', async () => {
    const admin = await signedInAs('admin');

    const response = await admin.put('/api/trips/not-a-real-trip').send({ region: 'mars' });

    expect(response.status).toBe(404);
  });

  test('returns 401 when nobody is signed in, and changes nothing', async () => {
    const before = await snapshotTrips();

    const response = await request(app)
      .put('/api/trips/alpine-panorama')
      .send({ name: 'Hacked' });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 403 for a customer, and changes nothing', async () => {
    const customer = await signedInAs('customer');
    const before = await snapshotTrips();

    const response = await customer
      .put('/api/trips/alpine-panorama')
      .send({ name: 'Hacked' });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Forbidden' });
    expect(await snapshotTrips()).toEqual(before);
  });
});

describe('DELETE /api/trips/:id', () => {
  test('lets an admin delete a trip that nothing uses and responds 204 with no body', async () => {
    const admin = await signedInAs('admin');
    await insertTrip();

    const response = await admin.delete('/api/trips/lakeside-limited');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
  });

  test('removes only that trip from the database, and the public detail route returns 404', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();
    await insertTrip();

    await admin.delete('/api/trips/lakeside-limited');

    expect(await tripsCollection().findOne({ id: 'lakeside-limited' })).toBeNull();
    expect(await snapshotTrips()).toEqual(before);
    const detail = await request(app).get('/api/trips/lakeside-limited');
    expect(detail.status).toBe(404);
  });

  test('returns 404 when the same trip is deleted a second time', async () => {
    const admin = await signedInAs('admin');
    await insertTrip();

    await admin.delete('/api/trips/lakeside-limited');
    const second = await admin.delete('/api/trips/lakeside-limited');

    expect(second.status).toBe(404);
    expect(second.body).toEqual({ error: 'Trip not found' });
  });

  test('returns 404 for an unknown trip and deletes nothing', async () => {
    const admin = await signedInAs('admin');
    const before = await snapshotTrips();

    const response = await admin.delete('/api/trips/not-a-real-trip');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Trip not found' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 409 for a trip that still has schedules, and keeps the trip and its schedules', async () => {
    const admin = await signedInAs('admin');
    const db = getDb();
    const before = await snapshotTrips();
    const scheduleCount = await db
      .collection('schedules')
      .countDocuments({ tripId: 'romantic-gorge' });

    const response = await admin.delete('/api/trips/romantic-gorge');

    expect(scheduleCount).toBeGreaterThan(0);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: 'Trip cannot be deleted while schedules or bookings use it',
      schedules: scheduleCount,
      bookings: 0
    });
    expect(await snapshotTrips()).toEqual(before);
    expect(await db.collection('schedules').countDocuments({ tripId: 'romantic-gorge' })).toBe(
      scheduleCount
    );
  });

  test('returns 409 for a trip that has a booking but no schedules, and keeps it', async () => {
    const admin = await signedInAs('admin');
    const db = getDb();
    await insertTrip();
    await db.collection('bookings').insertOne({
      id: 'JRTESTBOOK1',
      scheduleId: 1,
      tripId: 'lakeside-limited',
      ticketClass: 'standard',
      selectedDay: 'monday',
      passengers: [
        { firstName: 'Test', lastName: 'Rider', email: 'rider@example.com', phone: '123456789' }
      ],
      createdAt: new Date(),
      updatedAt: new Date()
    });

    const response = await admin.delete('/api/trips/lakeside-limited');

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ schedules: 0, bookings: 1 });
    expect(await tripsCollection().findOne({ id: 'lakeside-limited' })).not.toBeNull();
    expect(await db.collection('bookings').countDocuments({ id: 'JRTESTBOOK1' })).toBe(1);
  });

  test('returns 401 when nobody is signed in, and deletes nothing', async () => {
    const before = await snapshotTrips();

    const response = await request(app).delete('/api/trips/alpine-panorama');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
    expect(await snapshotTrips()).toEqual(before);
  });

  test('returns 403 for a customer, and deletes nothing', async () => {
    const customer = await signedInAs('customer');
    await insertTrip();
    const before = await snapshotTrips();

    const response = await customer.delete('/api/trips/lakeside-limited');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Forbidden' });
    expect(await snapshotTrips()).toEqual(before);
  });
});
