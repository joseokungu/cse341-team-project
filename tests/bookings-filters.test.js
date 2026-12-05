
import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { Role, createUser } from "../src/models/users.js";

async function loginAs(roleName) {
  const email = `${roleName}@example.com`;
  const password = "test-password";

  const user = await createUser({
    name: "Filtering Test User",
    email,
    password,
  });

  if (roleName === "admin") {
    const adminRole = await Role.findOne({ name: "admin" });
    user.role = adminRole._id;
    await user.save();
  }

  const agent = request.agent(app);
  await agent.post("/login").type("form").send({ email, password });

  return agent;
}

async function seedBookings() {
  const db = getDb();

  const records = [
    ["FLT-001", "standard", "2026-03-01T00:00:00.000Z", "customer"],
    ["FLT-002", "first", "2026-03-01T12:00:00.000Z", "customer"],
    ["FLT-003", "first", "2026-03-01T23:59:59.999Z", "other"],
    ["FLT-004", "premium", "2026-03-02T00:00:00.000Z", "customer"],
    ["FLT-005", "first", "2026-03-02T15:00:00.000Z", "customer"],
    ["FLT-006", "first", "2026-03-03T00:00:00.000Z", "other"],
    ["FLT-007", "standard", "2026-03-03T12:00:00.000Z", "other"],
    ["FLT-008", "premium", "2026-02-28T23:59:59.999Z", "customer"],
  ];

  const bookings = records.map(([id, ticketClass, date, owner]) => ({
    id,
    scheduleId: 1,
    tripId: "TRIP001",
    ticketClass,
    selectedDay: "monday",
    passengers: [
      {
        firstName: "Test",
        lastName: "Passenger",
        email: `${owner}@example.com`,
        phone: "123456789",
      },
    ],
    createdAt: new Date(date),
    updatedAt: new Date(date),
  }));

  await db.collection("bookings").insertMany(bookings);
}

describe("GET /api/bookings filters", () => {
  test("returns 401 for unauthenticated visitors", async () => {
    const response = await request(app).get(
      "/api/bookings?ticketClass=first"
    );

    expect(response.status).toBe(401);
  });

  test.each([
    ["standard", 2],
    ["premium", 2],
    ["first", 4],
  ])("filters bookings by ticket class %s", async (ticketClass, count) => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      `/api/bookings?ticketClass=${ticketClass}`
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(count);
    expect(response.body.pagination.totalItems).toBe(count);
    expect(response.body.query.ticketClass).toBe(ticketClass);

    expect(
      response.body.data.every(
        (booking) => booking.ticketClass === ticketClass
      )
    ).toBe(true);
  });

  test("includes midnight on the starting date", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?createdAfter=2026-03-01"
    );

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(7);

    const ids = response.body.data.map((booking) => booking.id);

    expect(ids).toContain("FLT-001");
    expect(ids).not.toContain("FLT-008");
    expect(response.body.query.createdAfter).toBe("2026-03-01");
  });

  test("includes the entire ending date in UTC", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?createdBefore=2026-03-01"
    );

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(4);

    const ids = response.body.data.map((booking) => booking.id);

    expect(ids).toContain("FLT-003");
    expect(ids).not.toContain("FLT-004");
    expect(response.body.query.createdBefore).toBe("2026-03-01");
  });

  test("supports an inclusive single-day date range", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?createdAfter=2026-03-01&createdBefore=2026-03-01"
    );

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(3);

    expect(response.body.data.map((booking) => booking.id)).toEqual([
      "FLT-003",
      "FLT-002",
      "FLT-001",
    ]);
  });

  test("combines ticket class, date range, sorting, and pagination", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const query =
      "ticketClass=first&createdAfter=2026-03-01" +
      "&createdBefore=2026-03-02&sort=createdAt&order=asc&limit=2";

    const first = await admin.get(`/api/bookings?${query}&page=1`);
    const second = await admin.get(`/api/bookings?${query}&page=2`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    expect(first.body.data.map((booking) => booking.id)).toEqual([
      "FLT-002",
      "FLT-003",
    ]);

    expect(second.body.data.map((booking) => booking.id)).toEqual([
      "FLT-005",
    ]);

    expect(first.body.pagination).toEqual({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    expect(second.body.pagination.totalItems).toBe(3);
    expect(second.body.pagination.hasNextPage).toBe(false);
    expect(second.body.pagination.hasPreviousPage).toBe(true);

    expect(first.body.query).toEqual({
      sort: "createdAt",
      order: "asc",
      ticketClass: "first",
      createdAfter: "2026-03-01",
      createdBefore: "2026-03-02",
    });
  });

  test("returns empty results when no bookings match", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?ticketClass=first&createdAfter=2026-04-01"
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      totalItems: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  test("returns an empty page while preserving filtered totals", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?ticketClass=first&page=99&limit=2"
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(4);
    expect(response.body.pagination.totalPages).toBe(2);
  });

  test("only filters bookings belonging to the customer", async () => {
    const customer = await loginAs("customer");
    await seedBookings();

    const response = await customer.get(
      "/api/bookings?ticketClass=first" +
      "&createdAfter=2026-03-01&createdBefore=2026-03-02"
    );

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(2);

    expect(response.body.data.map((booking) => booking.id)).toEqual([
      "FLT-005",
      "FLT-002",
    ]);

    expect(
      response.body.data.every((booking) =>
        booking.passengers.some(
          (passenger) => passenger.email === "customer@example.com"
        )
      )
    ).toBe(true);
  });

  test("does not expose another customer's matching bookings", async () => {
    const customer = await loginAs("customer");
    await seedBookings();

    const response = await customer.get(
      "/api/bookings?ticketClass=first&createdAfter=2026-03-03"
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(0);
  });

  test.each([
    ["ticketClass=unknown", "ticketClass"],
    ["ticketClass=", "ticketClass"],
    ["ticketClass=first&ticketClass=premium", "ticketClass"],
    ["createdAfter=03-01-2026", "createdAfter"],
    ["createdBefore=2026/03/01", "createdBefore"],
    ["createdAfter=2026-02-31", "createdAfter"],
    ["createdBefore=2026-02-30", "createdBefore"],
    ["createdAfter=2026-13-01", "createdAfter"],
    ["createdAfter=", "createdAfter"],
    ["createdBefore=", "createdBefore"],
    [
      "createdAfter=2026-03-03&createdBefore=2026-03-01",
      "createdAfter",
    ],
    [
      "createdAfter=2026-03-01&createdAfter=2026-03-02",
      "createdAfter",
    ],
    [
      "createdBefore=2026-03-01&createdBefore=2026-03-02",
      "createdBefore",
    ],
  ])("rejects invalid filter %s", async (query, field) => {
    const admin = await loginAs("admin");

    const response = await admin.get(`/api/bookings?${query}`);

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect(response.body.field).toBe(field);
  });
});
