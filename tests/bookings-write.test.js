import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { createTestUser, signIn } from "./helpers/auth.js";

async function loginAs(role, email) {
  const user = await createTestUser({ role, email });
  const agent = request.agent(app);
  await signIn(agent, user);
  return agent;
}

// Generate valid booking data using seeded trip and schedule IDs.
function bookingData(email = "customer@example.com") {
  return {
    scheduleId: 1,
    tripId: "alpine-panorama",
    ticketClass: "standard",
    selectedDay: "monday",
    passengers: [
      {
        firstName: "Test",
        lastName: "Passenger",
        email,
        phone: "5550100000",
      },
    ],
  };
}

function bookingsCollection() {
  return getDb().collection("bookings");
}

async function findBooking(id) {
  return bookingsCollection().findOne({ id });
}

async function insertBooking(
  id = "WRITE-001",
  email = "customer@example.com"
) {
  await bookingsCollection().insertOne({
    id,
    ...bookingData(email),
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  return findBooking(id);
}

// Verify that rejected requests leave the entire collection unchanged.
async function snapshotBookings() {
  return bookingsCollection().find({}).sort({ id: 1 }).toArray();
}

async function expectUnchanged(before) {
  expect(await snapshotBookings()).toEqual(before);
}

describe("POST /trips/book database persistence", () => {
  test("creates a booking and persists all submitted fields", async () => {
    const data = bookingData();

    const response = await request(app)
      .post("/trips/book")
      .send(data);

    expect(response.status).toBe(302);
    expect(response.headers.location).toMatch(
      /^\/trips\/confirmation\/JR/
    );

    const id = response.headers.location.split("/").pop();
    const saved = await findBooking(id);

    expect(saved).not.toBeNull();
    expect(saved).toMatchObject({
      id,
      ...data,
    });

    expect(await bookingsCollection().countDocuments()).toBe(1);
  });

  test("creates a booking for an authenticated customer", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    const data = bookingData();

    const response = await customer
      .post("/trips/book")
      .send(data);

    expect(response.status).toBe(302);
    expect(response.headers.location).toMatch(
      /^\/trips\/confirmation\/JR/
    );

    const id = response.headers.location.split("/").pop();

    expect(await findBooking(id)).toMatchObject(data);
    expect(await bookingsCollection().countDocuments()).toBe(1);
  });

  test.each([
    ["invalid ticket class", { ticketClass: "invalid" }],
    ["empty passengers", { passengers: [] }],
    [
      "more than eight passengers",
      {
        passengers: Array.from(
          { length: 9 },
          () => bookingData().passengers[0]
        ),
      },
    ],
  ])("rejects %s without creating a booking", async (_, fields) => {
    await insertBooking();
    const before = await snapshotBookings();

    const response = await request(app)
      .post("/trips/book")
      .send({
        ...bookingData(),
        ...fields,
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "Invalid booking information",
    });

    await expectUnchanged(before);
  });
});

describe("PUT /api/bookings/:id database persistence", () => {
  test("allows an admin to update another customer's booking", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    const original = await insertBooking();

    const updates = {
      ticketClass: "premium",
      selectedDay: "tuesday",
    };

    const response = await admin
      .put(`/api/bookings/${original.id}`)
      .send(updates);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: original.id,
      ...updates,
    });

    const saved = await findBooking(original.id);

    expect(saved).toMatchObject({
      id: original.id,
      scheduleId: original.scheduleId,
      tripId: original.tripId,
      passengers: original.passengers,
      createdAt: original.createdAt,
      ...updates,
    });

    expect(await bookingsCollection().countDocuments()).toBe(1);
  });

  test("allows a customer to update their own booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    const original = await insertBooking();

    const updates = {
      ticketClass: "first",
      passengers: [
        {
          ...original.passengers[0],
          phone: "5550200000",
        },
      ],
    };

    const response = await customer
      .put(`/api/bookings/${original.id}`)
      .send(updates);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject(updates);

    expect(await findBooking(original.id)).toMatchObject({
      id: original.id,
      scheduleId: original.scheduleId,
      tripId: original.tripId,
      selectedDay: original.selectedDay,
      ...updates,
    });
  });

  test("rejects unauthenticated updates without changing the database", async () => {
    const booking = await insertBooking();
    const before = await snapshotBookings();

    const response = await request(app)
      .put(`/api/bookings/${booking.id}`)
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "Authentication required",
    });

    await expectUnchanged(before);
  });

  test("rejects updates to another customer's booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    const booking = await insertBooking(
      "WRITE-002",
      "other@example.com"
    );

    const before = await snapshotBookings();

    const response = await customer
      .put(`/api/bookings/${booking.id}`)
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: "Forbidden",
    });

    await expectUnchanged(before);
  });

  test("returns 404 for an unknown booking without modifying records", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    await insertBooking();
    const before = await snapshotBookings();

    const response = await admin
      .put("/api/bookings/UNKNOWN123")
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "Booking not found",
    });

    await expectUnchanged(before);
  });

  test.each([
    ["protected trip ID", { tripId: "other-trip" }],
    ["protected schedule ID", { scheduleId: 2 }],
    ["protected confirmation ID", { id: "CHANGED123" }],
    ["empty update", {}],
    ["array update", []],
    ["invalid ticket class", { ticketClass: "invalid" }],
    ["numeric ticket class", { ticketClass: 123 }],
    ["invalid selected day", { selectedDay: "invalid" }],
    ["numeric selected day", { selectedDay: 123 }],
    ["non-array passengers", { passengers: "invalid" }],
    ["empty passengers", { passengers: [] }],
    [
      "too many passengers",
      {
        passengers: Array.from(
          { length: 9 },
          () => bookingData().passengers[0]
        ),
      },
    ],
    ["null passenger", { passengers: [null] }],
    [
      "missing passenger fields",
      { passengers: [{ firstName: "Test" }] },
    ],
    [
      "invalid passenger field type",
      {
        passengers: [
          {
            ...bookingData().passengers[0],
            phone: 12345,
          },
        ],
      },
    ],
  ])("rejects %s without changing the database", async (_, fields) => {
    const admin = await loginAs("admin", "admin@example.com");
    const booking = await insertBooking();
    const before = await snapshotBookings();

    const response = await admin
      .put(`/api/bookings/${booking.id}`)
      .send(fields);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "Invalid booking information",
    });

    await expectUnchanged(before);
  });
});

describe("DELETE /api/bookings/:id database persistence", () => {
  test("allows an admin to delete a booking without affecting other records", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    const booking = await insertBooking("WRITE-003");
    const remaining = await insertBooking(
      "WRITE-004",
      "other@example.com"
    );

    const response = await admin.delete(
      `/api/bookings/${booking.id}`
    );

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(await findBooking(booking.id)).toBeNull();
    expect(await findBooking(remaining.id)).toEqual(remaining);
    expect(await bookingsCollection().countDocuments()).toBe(1);
  });

  test("allows a customer to delete their own booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    const booking = await insertBooking("WRITE-005");

    const remaining = await insertBooking(
      "WRITE-006",
      "other@example.com"
    );

    const response = await customer.delete(
      `/api/bookings/${booking.id}`
    );

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(await findBooking(booking.id)).toBeNull();
    expect(await findBooking(remaining.id)).toEqual(remaining);
  });

  test("rejects unauthenticated deletion without removing records", async () => {
    const booking = await insertBooking();
    const before = await snapshotBookings();

    const response = await request(app).delete(
      `/api/bookings/${booking.id}`
    );

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "Authentication required",
    });

    await expectUnchanged(before);
  });

  test("rejects deletion of another customer's booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    const booking = await insertBooking(
      "WRITE-007",
      "other@example.com"
    );

    const before = await snapshotBookings();

    const response = await customer.delete(
      `/api/bookings/${booking.id}`
    );

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: "Forbidden",
    });

    await expectUnchanged(before);
  });

  test("returns 404 for an unknown booking without removing records", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    await insertBooking();
    const before = await snapshotBookings();

    const response = await admin.delete(
      "/api/bookings/UNKNOWN123"
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "Booking not found",
    });

    await expectUnchanged(before);
  });
});