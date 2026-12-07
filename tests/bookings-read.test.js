import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { createTestUser, signIn } from "./helpers/auth.js";

// Create an authenticated agent using the shared authentication helpers.
async function loginAs(role, email) {
  const user = await createTestUser({ role, email });
  const agent = request.agent(app);
  await signIn(agent, user);
  return agent;
}

// Insert a booking using a valid seeded schedule and trip.
async function insertBooking(id, email) {
  const booking = {
    id,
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
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await getDb().collection("bookings").insertOne(booking);
  return booking;
}

// Verify booking fields without relying on MongoDB-generated IDs.
function expectBookingFields(actual, expected) {
  expect(actual).toMatchObject({
    id: expected.id,
    scheduleId: expected.scheduleId,
    tripId: expected.tripId,
    ticketClass: expected.ticketClass,
    selectedDay: expected.selectedDay,
    passengers: expected.passengers,
  });
}

describe("GET /api/bookings read permissions", () => {
  test("allows an administrator to retrieve bookings from multiple customers", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    const first = await insertBooking(
      "READ-001",
      "customer1@example.com"
    );

    const second = await insertBooking(
      "READ-002",
      "customer2@example.com"
    );

    const response = await admin.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/json"
    );
    expect(response.body.data).toHaveLength(2);
    expect(response.body.pagination.totalItems).toBe(2);

    expectBookingFields(
      response.body.data.find((booking) => booking.id === first.id),
      first
    );

    expectBookingFields(
      response.body.data.find((booking) => booking.id === second.id),
      second
    );
  });

  test("returns only bookings belonging to the signed-in customer", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    const ownBooking = await insertBooking(
      "READ-003",
      "customer1@example.com"
    );

    await insertBooking("READ-004", "customer2@example.com");

    const response = await customer.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination.totalItems).toBe(1);

    expectBookingFields(response.body.data[0], ownBooking);
  });

  test("returns an empty list when no bookings belong to the customer", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    await insertBooking("READ-005", "customer2@example.com");

    const response = await customer.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
    expect(response.body.pagination.totalPages).toBe(0);
  });
});

describe("GET /api/bookings/:id", () => {
  test("returns 401 when the visitor is not authenticated", async () => {
    await insertBooking("READ-006", "customer1@example.com");

    const response = await request(app).get(
      "/api/bookings/READ-006"
    );

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "Authentication required",
    });
  });

  test("allows an administrator to retrieve another customer's booking", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    const booking = await insertBooking(
      "READ-007",
      "customer1@example.com"
    );

    const response = await admin.get("/api/bookings/READ-007");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/json"
    );

    expectBookingFields(response.body, booking);
  });

  test("allows a customer to retrieve their own booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    const booking = await insertBooking(
      "READ-008",
      "customer1@example.com"
    );

    const response = await customer.get("/api/bookings/READ-008");

    expect(response.status).toBe(200);
    expectBookingFields(response.body, booking);
  });

  test("matches passenger email ownership case-insensitively", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    const booking = await insertBooking(
      "READ-009",
      "CUSTOMER1@EXAMPLE.COM"
    );

    const response = await customer.get("/api/bookings/READ-009");

    expect(response.status).toBe(200);
    expectBookingFields(response.body, booking);
  });

  test("returns 403 when a customer requests another customer's booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    await insertBooking("READ-010", "customer2@example.com");

    const response = await customer.get("/api/bookings/READ-010");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: "Forbidden",
    });
  });

  test("returns 404 when the requested booking does not exist", async () => {
    const admin = await loginAs("admin", "admin@example.com");

    const response = await admin.get(
      "/api/bookings/UNKNOWN123"
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "Booking not found",
    });
  });

  test("returns 404 when a customer requests a nonexistent booking", async () => {
    const customer = await loginAs(
      "customer",
      "customer1@example.com"
    );

    const response = await customer.get(
      "/api/bookings/UNKNOWN123"
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "Booking not found",
    });
  });
});