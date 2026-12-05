
import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { Role, createUser } from "../src/models/users.js";

async function loginAs(roleName) {
  const email = `${roleName}@example.com`;
  const password = "test-password";

  const user = await createUser({
    name: "Pagination Test User",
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

async function seedBookings(count = 12, sameDate = false) {
  const db = getDb();

  const bookings = Array.from({ length: count }, (_, index) => ({
    id: `PAG-${String(index + 1).padStart(3, "0")}`,
    scheduleId: 1,
    tripId: "TRIP001",
    ticketClass: ["standard", "premium", "first"][index % 3],
    selectedDay: "monday",
    passengers: [
      {
        firstName: "Test",
        lastName: `Passenger ${index + 1}`,
        email:
          index % 2 === 0
            ? "customer@example.com"
            : "other@example.com",
        phone: "123456789",
      },
    ],
    createdAt: new Date(
      Date.UTC(2026, 0, sameDate ? 1 : index + 1)
    ),
    updatedAt: new Date(),
  }));

  await db.collection("bookings").insertMany(bookings);

  return bookings;
}

describe("GET /api/bookings pagination", () => {
  test("returns 401 for unauthenticated visitors", async () => {
    const response = await request(app).get("/api/bookings");

    expect(response.status).toBe(401);
  });

  test("returns 10 bookings on the first page by default", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(10);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      totalItems: 12,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    expect(response.body.query).toMatchObject({
      sort: "createdAt",
      order: "desc",
    });

    expect(response.body.data[0].id).toBe("PAG-012");
    expect(response.body.data[9].id).toBe("PAG-003");
  });

  test("returns the remaining two bookings on page two", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get("/api/bookings?page=2");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);

    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 10,
      totalItems: 12,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    expect(response.body.data.map((booking) => booking.id)).toEqual([
      "PAG-002",
      "PAG-001",
    ]);
  });

  test("returns all bookings exactly once across both pages", async () => {
    const admin = await loginAs("admin");
    const bookings = await seedBookings();

    const first = await admin.get("/api/bookings?page=1");
    const second = await admin.get("/api/bookings?page=2");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const ids = [
      ...first.body.data,
      ...second.body.data,
    ].map((booking) => booking.id);

    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
    expect(ids.sort()).toEqual(
      bookings.map((booking) => booking.id).sort()
    );
  });

  test("uses stable sorting when booking dates are identical", async () => {
    const admin = await loginAs("admin");
    const bookings = await seedBookings(12, true);

    const first = await admin.get("/api/bookings?page=1");
    const second = await admin.get("/api/bookings?page=2");
    const repeated = await admin.get("/api/bookings?page=1");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(repeated.status).toBe(200);

    const firstIds = first.body.data.map((booking) => booking.id);
    const secondIds = second.body.data.map((booking) => booking.id);

    expect(repeated.body.data.map((booking) => booking.id)).toEqual(
      firstIds
    );

    const allIds = [...firstIds, ...secondIds];

    expect(allIds).toHaveLength(12);
    expect(new Set(allIds).size).toBe(12);
    expect(allIds.sort()).toEqual(
      bookings.map((booking) => booking.id).sort()
    );
  });

  test("supports a custom page limit", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get("/api/bookings?page=2&limit=5");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(5);

    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 5,
      totalItems: 12,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  test("supports ascending booking date sorting", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?sort=createdAt&order=asc"
    );

    expect(response.status).toBe(200);
    expect(response.body.data[0].id).toBe("PAG-001");
    expect(response.body.data[9].id).toBe("PAG-010");
  });

  test("supports sorting by booking ID", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?sort=id&order=asc&limit=3"
    );

    expect(response.status).toBe(200);

    expect(response.body.data.map((booking) => booking.id)).toEqual([
      "PAG-001",
      "PAG-002",
      "PAG-003",
    ]);
  });

  test("only returns the customer's own bookings and totals", async () => {
    const customer = await loginAs("customer");
    await seedBookings();

    const response = await customer.get("/api/bookings?limit=4");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(4);

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 4,
      totalItems: 6,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    expect(
      response.body.data.every((booking) =>
        booking.passengers.some(
          (passenger) => passenger.email === "customer@example.com"
        )
      )
    ).toBe(true);

    const second = await customer.get(
      "/api/bookings?page=2&limit=4"
    );

    expect(second.status).toBe(200);
    expect(second.body.data).toHaveLength(2);
    expect(second.body.pagination.totalItems).toBe(6);

    expect(
      second.body.data.every((booking) =>
        booking.passengers.some(
          (passenger) => passenger.email === "customer@example.com"
        )
      )
    ).toBe(true);
  });

  test("returns an empty array when the page is past the last page", async () => {
    const admin = await loginAs("admin");
    await seedBookings();

    const response = await admin.get("/api/bookings?page=99");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.page).toBe(99);
    expect(response.body.pagination.totalItems).toBe(12);
    expect(response.body.pagination.totalPages).toBe(2);
    expect(response.body.pagination.hasNextPage).toBe(false);
  });

  test("returns correct pagination metadata for an empty collection", async () => {
    const admin = await loginAs("admin");

    const response = await admin.get("/api/bookings");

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

  test.each([
    ["page=0", "page"],
    ["page=-1", "page"],
    ["page=1.5", "page"],
    ["page=abc", "page"],
    ["page=1&page=2", "page"],
    ["limit=0", "limit"],
    ["limit=-1", "limit"],
    ["limit=51", "limit"],
    ["limit=2.5", "limit"],
    ["limit=abc", "limit"],
    ["limit=5&limit=10", "limit"],
    ["sort=passwordHash", "sort"],
    ["sort=unknown", "sort"],
    ["sort=id&sort=createdAt", "sort"],
    ["order=invalid", "order"],
    ["order=asc&order=desc", "order"],
  ])("rejects invalid query %s", async (query, field) => {
    const admin = await loginAs("admin");

    const response = await admin.get(`/api/bookings?${query}`);

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect(response.body.field).toBe(field);
  });
});
