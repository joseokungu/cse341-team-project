import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { getDb } from "../src/db/connect.js";
import { Role, createUser } from "../src/models/users.js";

async function loginAs(roleName) {
  const email = `${roleName}@example.com`;
  const password = "test-password";
  const user = await createUser({
    name: "Test User",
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

async function insertTestBooking(id, passengerEmail = "customer@example.com") {
  const db = getDb();

  await db.collection("bookings").insertOne({
    id,
    scheduleId: 1,
    tripId: "TRIP001",
    ticketClass: "standard",
    selectedDay: "monday",
    passengers: [
      {
        firstName: "John",
        lastName: "Doe",
        email: passengerEmail,
        phone: "123456789",
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe("GET /api/bookings", () => {
  test("returns JSON 401 when the visitor is not signed in", async () => {
    const response = await request(app).get("/api/bookings");

    expect(response.status).toBe(401);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).toEqual({ error: "Authentication required" });
  });

  test("returns a successful JSON response for a customer", async () => {
    const customer = await loginAs("customer");
    const response = await customer.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).toBeInstanceOf(Array);
    expect(response.body).toHaveLength(0);
  });

  test("returns a successful JSON response for an admin", async () => {
    const admin = await loginAs("admin");
    const response = await admin.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body).toBeInstanceOf(Array);
    expect(response.body).toHaveLength(0);
  });

  test("returns all bookings from the database", async () => {
    const admin = await loginAs("admin");
    const db = getDb();

    await db.collection("bookings").insertOne({
      id: "JRTEST123",
      scheduleId: 1,
      tripId: "TRIP001",
      ticketClass: "standard",
      selectedDay: "monday",
      passengers: [
        {
          firstName: "John",
          lastName: "Doe",
          email: "john@example.com",
          phone: "123456789",
        },
      ],
    });

    const response = await admin.get("/api/bookings");

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].id).toBe("JRTEST123");
    expect(response.body[0].passengers[0].firstName).toBe("John");
  });
});


describe("PUT /api/bookings/:id", () => {
  test("returns 401 when the user is not signed in", async () => {
    const response = await request(app)
      .put("/api/bookings/UNKNOWN123")
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(401);
  });

  test("allows an admin to update a booking", async () => {
    const admin = await loginAs("admin");
    await insertTestBooking("JRPUTADMIN123");

    const response = await admin
      .put("/api/bookings/JRPUTADMIN123")
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(200);
    expect(response.body.ticketClass).toBe("premium");
  });

  test("allows a passenger to update their own booking", async () => {
    const customer = await loginAs("customer");
    await insertTestBooking("JRPUTCUSTOMER123");

    const response = await customer
      .put("/api/bookings/JRPUTCUSTOMER123")
      .send({ ticketClass: "first" });

    expect(response.status).toBe(200);
    expect(response.body.ticketClass).toBe("first");
  });

  test("returns 403 when a customer updates another passenger's booking", async () => {
    const customer = await loginAs("customer");
    await insertTestBooking("JRPUTFORBIDDEN123", "other@example.com");

    const response = await customer
      .put("/api/bookings/JRPUTFORBIDDEN123")
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(403);
  });

  test("returns 404 when the booking does not exist", async () => {
    const admin = await loginAs("admin");

    const response = await admin
      .put("/api/bookings/UNKNOWN123")
      .send({ ticketClass: "premium" });

    expect(response.status).toBe(404);
  });

  test("rejects attempts to modify protected fields", async () => {
    const admin = await loginAs("admin");
    await insertTestBooking("JRPUTPROTECTED123");

    const response = await admin
      .put("/api/bookings/JRPUTPROTECTED123")
      .send({ tripId: "TRIP999" });

    expect(response.status).toBe(400);
  });
});


describe("DELETE /api/bookings/:id", () => {
  test("returns 401 when the user is not signed in", async () => {
    const response = await request(app)
      .delete("/api/bookings/UNKNOWN123");

    expect(response.status).toBe(401);
  });

  test("allows an admin to delete any booking", async () => {
    const admin = await loginAs("admin");
    await insertTestBooking("JRDELETEADMIN123");

    const response = await admin
      .delete("/api/bookings/JRDELETEADMIN123");

    expect(response.status).toBe(204);

    const db = getDb();
    const deletedBooking = await db.collection("bookings").findOne({
      id: "JRDELETEADMIN123",
    });

    expect(deletedBooking).toBeNull();
  });

  test("allows a passenger to delete their own booking", async () => {
    const customer = await loginAs("customer");
    await insertTestBooking("JRDELETECUSTOMER123");

    const response = await customer
      .delete("/api/bookings/JRDELETECUSTOMER123");

    expect(response.status).toBe(204);
  });

  test("returns 403 when a customer deletes another passenger's booking", async () => {
    const customer = await loginAs("customer");
    await insertTestBooking("JRDELETEFORBIDDEN123", "other@example.com");

    const response = await customer
      .delete("/api/bookings/JRDELETEFORBIDDEN123");

    expect(response.status).toBe(403);
  });

  test("returns 404 when the booking does not exist", async () => {
    const admin = await loginAs("admin");

    const response = await admin
      .delete("/api/bookings/UNKNOWN123");

    expect(response.status).toBe(404);
  });
});


describe("POST /trips/book", () => {
  test("creates a booking and redirects to its confirmation page", async () => {
    const bookingData = {
      scheduleId: 1,
      tripId: "TRIP001",
      ticketClass: "standard",
      selectedDay: "monday",
      passengers: [
        {
          firstName: "John",
          lastName: "Doe",
          email: "john@example.com",
          phone: "123456789",
        },
      ],
    };

    const response = await request(app).post("/trips/book").send(bookingData);

    expect(response.status).toBe(302);
    expect(response.headers.location).toMatch(/^\/trips\/confirmation\/JR/);

    const db = getDb();
    const savedBooking = await db
      .collection("bookings")
      .findOne({ tripId: "TRIP001" });

    expect(savedBooking).not.toBeNull();
    expect(savedBooking.passengers[0].firstName).toBe("John");
  });
  test("rejects a booking without passengers", async () => {
    const bookingData = {
      scheduleId: 1,
      tripId: "TRIP001",
      ticketClass: "standard",
      selectedDay: "monday",
      passengers: [],
    };

    const response = await request(app).post("/trips/book").send(bookingData);

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid booking information");
  });
  test("displays the confirmation page for an existing booking", async () => {
    const bookingData = {
      scheduleId: 1,
      tripId: "TRIP001",
      ticketClass: "standard",
      selectedDay: "monday",
      passengers: [
        {
          firstName: "John",
          lastName: "Doe",
          email: "john@example.com",
          phone: "123456789",
        },
      ],
    };

    const db = getDb();

    await db.collection("bookings").insertOne({
      id: "JRCONFIRM123",
      ...bookingData,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const response = await request(app).get("/trips/confirmation/JRCONFIRM123");

    expect(response.status).toBe(200);
    expect(response.text).toContain("JRCONFIRM123");
    expect(response.text).toContain("John Doe");
    expect(response.text).toContain("john@example.com");
  });
  test("returns 404 when the booking does not exist", async () => {
    const response = await request(app).get("/trips/confirmation/UNKNOWN123");

    expect(response.status).toBe(404);
    expect(response.text).toContain("Booking not found");
  });
  test("displays the booking form for an existing schedule", async () => {
    const response = await request(app).get("/trips/booking/1");

    expect(response.status).toBe(200);
    expect(response.text).toContain("Book Trip");
    expect(response.text).toContain('value="1"');
    expect(response.text).toContain('value="alpine-panorama"');
    expect(response.text).toContain("08:30");
    expect(response.text).toContain("13:00");
    expect(response.text).toContain("Standard Class");
    expect(response.text).toContain("Premium Class");
    expect(response.text).toContain("First Class");
  });
  test("returns 404 when the schedule does not exist", async () => {
    const response = await request(app).get("/trips/booking/99999");

    expect(response.status).toBe(404);
    expect(response.text).toContain("Schedule not found");
  });
});

describe("GET /bookings-admin", () => {
  test("redirects visitors who are not signed in to login", async () => {
    const response = await request(app).get("/bookings-admin");

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("/login");
  });

  test("displays the bookings administration page to a signed-in customer", async () => {
    const customer = await loginAs("customer");
    const response = await customer.get("/bookings-admin");

    expect(response.status).toBe(200);
    expect(response.text).toContain("Bookings Administration");
    expect(response.text).toContain("bookings-table");
    expect(response.text).toContain("bookings-loading");
    expect(response.text).toContain("bookings-empty");
  });

  test("displays the bookings administration page to an admin", async () => {
    const admin = await loginAs("admin");
    const response = await admin.get("/bookings-admin");

    expect(response.status).toBe(200);
    expect(response.text).toContain("Bookings Administration");
    expect(response.text).toContain("bookings-table");
    expect(response.text).toContain("bookings-loading");
    expect(response.text).toContain("bookings-empty");
    expect(response.text).toContain("booking-row-template");
  });
});