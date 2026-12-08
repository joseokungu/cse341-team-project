import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { createTestUser, signIn } from "./helpers/auth.js";

// Reuse the shared authentication helpers.
async function loginAs(role, email) {
  const user = await createTestUser({ role, email });
  const agent = request.agent(app);
  await signIn(agent, user);
  return agent;
}

// Create predictable booking fixtures with different classes,
// creation dates, and passenger ownership.
async function seedBookings() {
  const records = [
    ["QRY-001", "first", "2026-02-28T23:59:59.999Z", "customer"],
    ["QRY-002", "first", "2026-03-01T00:00:00.000Z", "customer"],
    ["QRY-003", "first", "2026-03-01T08:00:00.000Z", "other"],
    ["QRY-004", "first", "2026-03-01T12:00:00.000Z", "customer"],
    ["QRY-005", "premium", "2026-03-01T15:00:00.000Z", "customer"],
    ["QRY-006", "first", "2026-03-02T00:00:00.000Z", "customer"],
    ["QRY-007", "first", "2026-03-02T08:00:00.000Z", "other"],
    ["QRY-008", "first", "2026-03-02T12:00:00.000Z", "customer"],
    ["QRY-009", "standard", "2026-03-02T15:00:00.000Z", "customer"],
    ["QRY-010", "first", "2026-03-03T00:00:00.000Z", "customer"],
    ["QRY-011", "first", "2026-03-03T12:00:00.000Z", "other"],
    ["QRY-012", "first", "2026-03-03T23:59:59.999Z", "customer"],
    ["QRY-013", "first", "2026-03-04T00:00:00.000Z", "customer"],
    ["QRY-014", "premium", "2026-03-04T12:00:00.000Z", "other"],
    ["QRY-015", "standard", "2026-03-05T12:00:00.000Z", "other"],
  ];

  const bookings = records.map(
    ([id, ticketClass, date, owner]) => ({
      id,
      scheduleId: 1,
      tripId: "alpine-panorama",
      ticketClass,
      selectedDay: "monday",
      passengers: [
        {
          firstName: "Test",
          lastName: "Passenger",
          email: `${owner}@example.com`,
          phone: "5550100000",
        },
      ],
      createdAt: new Date(date),
      updatedAt: new Date(date),
    })
  );

  await getDb().collection("bookings").insertMany(bookings);

  return bookings;
}

// Verify exact booking IDs and all pagination metadata.
function expectPage(
  response,
  expectedIds,
  page,
  limit,
  totalItems
) {
  const totalPages = Math.ceil(totalItems / limit);

  expect(response.status).toBe(200);

  expect(response.headers["content-type"]).toContain(
    "application/json"
  );

  expect(response.body.data.map((booking) => booking.id))
    .toEqual(expectedIds);

  expect(response.body.pagination).toEqual({
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && totalPages > 0,
  });
}

const combinedQuery =
  "ticketClass=first" +
  "&createdAfter=2026-03-01" +
  "&createdBefore=2026-03-03" +
  "&sort=createdAt&order=asc";

const expectedQuery = {
  ticketClass: "first",
  createdAfter: "2026-03-01",
  createdBefore: "2026-03-03",
  sort: "createdAt",
  order: "asc",
};

describe("GET /api/bookings multi-page pagination", () => {
  test("returns exact records and metadata across four pages", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    const bookings = await seedBookings();

    const expectedPages = [
      ["QRY-001", "QRY-002", "QRY-003", "QRY-004"],
      ["QRY-005", "QRY-006", "QRY-007", "QRY-008"],
      ["QRY-009", "QRY-010", "QRY-011", "QRY-012"],
      ["QRY-013", "QRY-014", "QRY-015"],
    ];

    const allIds = [];

    for (let page = 1; page <= expectedPages.length; page++) {
      const response = await admin.get(
        `/api/bookings?sort=id&order=asc&limit=4&page=${page}`
      );

      expectPage(
        response,
        expectedPages[page - 1],
        page,
        4,
        15
      );

      expect(response.body.query).toEqual({
        sort: "id",
        order: "asc",
      });

      allIds.push(
        ...response.body.data.map((booking) => booking.id)
      );
    }

    expect(allIds).toHaveLength(15);
    expect(new Set(allIds).size).toBe(15);
    expect(allIds).toEqual(
      bookings.map((booking) => booking.id)
    );
  });

  test("returns one booking per page with correct middle-page metadata", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?sort=id&order=asc&limit=1&page=8"
    );

    expectPage(response, ["QRY-008"], 8, 1, 15);
  });

  test("accepts the maximum supported page limit", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    const bookings = await seedBookings();

    const response = await admin.get(
      "/api/bookings?sort=id&order=asc&limit=50"
    );

    expectPage(
      response,
      bookings.map((booking) => booking.id),
      1,
      50,
      15
    );
  });
});

describe("GET /api/bookings combined filters and pagination", () => {
  test("returns all matching bookings exactly once across three pages", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const expectedPages = [
      ["QRY-002", "QRY-003", "QRY-004"],
      ["QRY-006", "QRY-007", "QRY-008"],
      ["QRY-010", "QRY-011", "QRY-012"],
    ];

    const allIds = [];

    for (let page = 1; page <= expectedPages.length; page++) {
      const response = await admin.get(
        `/api/bookings?${combinedQuery}&limit=3&page=${page}`
      );

      expectPage(
        response,
        expectedPages[page - 1],
        page,
        3,
        9
      );

      expect(response.body.query).toEqual(expectedQuery);

      expect(
        response.body.data.every(
          (booking) => booking.ticketClass === "first"
        )
      ).toBe(true);

      allIds.push(
        ...response.body.data.map((booking) => booking.id)
      );
    }

    expect(allIds).toEqual(expectedPages.flat());
    expect(new Set(allIds).size).toBe(9);

    // Include both date boundaries.
    expect(allIds).toContain("QRY-002");
    expect(allIds).toContain("QRY-012");

    // Exclude bookings immediately outside the date range.
    expect(allIds).not.toContain("QRY-001");
    expect(allIds).not.toContain("QRY-013");
  });

  test("preserves filtered totals when requesting a page beyond the last page", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const response = await admin.get(
      `/api/bookings?${combinedQuery}&limit=3&page=4`
    );

    expectPage(response, [], 4, 3, 9);
    expect(response.body.query).toEqual(expectedQuery);
  });

  test("returns complete metadata when combined filters match nothing", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?ticketClass=premium" +
      "&createdAfter=2026-03-02" +
      "&createdBefore=2026-03-03" +
      "&sort=createdAt&order=asc&limit=3"
    );

    expectPage(response, [], 1, 3, 0);

    expect(response.body.query).toEqual({
      ticketClass: "premium",
      createdAfter: "2026-03-02",
      createdBefore: "2026-03-03",
      sort: "createdAt",
      order: "asc",
    });
  });

  test("normalizes uppercase ticket classes before filtering", async () => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const response = await admin.get(
      "/api/bookings?ticketClass=PREMIUM&sort=id&order=asc"
    );

    expectPage(
      response,
      ["QRY-005", "QRY-014"],
      1,
      10,
      2
    );

    expect(response.body.query).toEqual({
      ticketClass: "premium",
      sort: "id",
      order: "asc",
    });
  });
});

describe("GET /api/bookings customer-scoped query combinations", () => {
  test("returns only the customer's matching bookings across three pages", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    await seedBookings();

    const expectedPages = [
      ["QRY-002", "QRY-004"],
      ["QRY-006", "QRY-008"],
      ["QRY-010", "QRY-012"],
    ];

    const allIds = [];

    for (let page = 1; page <= expectedPages.length; page++) {
      const response = await customer.get(
        `/api/bookings?${combinedQuery}&limit=2&page=${page}`
      );

      expectPage(
        response,
        expectedPages[page - 1],
        page,
        2,
        6
      );

      expect(response.body.query).toEqual(expectedQuery);

      expect(
        response.body.data.every((booking) =>
          booking.passengers.some(
            (passenger) =>
              passenger.email === "customer@example.com"
          )
        )
      ).toBe(true);

      allIds.push(
        ...response.body.data.map((booking) => booking.id)
      );
    }

    expect(allIds).toEqual(expectedPages.flat());
    expect(new Set(allIds).size).toBe(6);

    expect(allIds).not.toContain("QRY-003");
    expect(allIds).not.toContain("QRY-007");
    expect(allIds).not.toContain("QRY-011");
  });

  test("does not expose another customer's matching records or totals", async () => {
    const customer = await loginAs(
      "customer",
      "customer@example.com"
    );

    await seedBookings();

    const response = await customer.get(
      "/api/bookings?ticketClass=premium" +
      "&createdAfter=2026-03-04" +
      "&createdBefore=2026-03-04" +
      "&limit=2"
    );

    expectPage(response, [], 1, 2, 0);

    expect(response.body.query).toEqual({
      ticketClass: "premium",
      createdAfter: "2026-03-04",
      createdBefore: "2026-03-04",
      sort: "createdAt",
      order: "desc",
    });
  });

  test("requires authentication even when multiple filters are supplied", async () => {
    await seedBookings();

    const response = await request(app).get(
      `/api/bookings?${combinedQuery}&limit=2&page=2`
    );

    expect(response.status).toBe(401);

    expect(response.body).toEqual({
      error: "Authentication required",
    });
  });
});

describe("GET /api/bookings combined query validation", () => {
  test.each([
    [
      "invalid page with valid filters",
      `${combinedQuery}&page=0`,
      "page",
    ],
    [
      "invalid ticket class with valid pagination",
      "ticketClass=invalid&page=2&limit=3",
      "ticketClass",
    ],
  ])("rejects %s", async (_, query, field) => {
    const admin = await loginAs("admin", "admin@example.com");
    await seedBookings();

    const response = await admin.get(
      `/api/bookings?${query}`
    );

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
    expect(response.body.field).toBe(field);
    expect(response.body).not.toHaveProperty("data");
    expect(response.body).not.toHaveProperty("pagination");
  });
});