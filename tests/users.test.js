import request from "supertest";
import app from "../app.js";
import { describe, expect, test } from "vitest";
import {
  createTestUser,
  signIn,
} from "./helpers/auth.js";
import {
  createUser,
  findUserByEmail,
  verifyPassword,
} from "../src/models/users.js";

describe("user model", () => {
  test("creates a customer with a hashed password and finds them by email", async () => {
    const password = "correct-horse-battery-staple";

    const user = await createUser({
      name: "Test User",
      email: "TEST@example.com",
      password,
    });

    expect(user.passwordHash).not.toBe(password);
    expect(await verifyPassword(password, user.passwordHash)).toBe(true);

    const foundUser = await findUserByEmail("test@example.com");

    expect(foundUser.name).toBe("Test User");
    expect(foundUser.role.name).toBe("customer");
  });

  test("returns null when the email is not registered", async () => {
    await expect(
      findUserByEmail("missing@example.com"),
    ).resolves.toBeNull();
  });

  test("rejects an incorrect password", async () => {
    const user = await createUser({
      name: "Test User",
      email: "test@example.com",
      password: "correct-password",
    });

    await expect(
      verifyPassword("incorrect-password", user.passwordHash),
    ).resolves.toBe(false);
  });
});

describe("GET /api/users", () => {
  test("returns 401 when the visitor is not signed in", async () => {
    const response = await request(app).get("/api/users");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "Authentication required",
    });
  });

  test("allows a customer to retrieve only their own account", async () => {
    const customer = await createTestUser({
      role: "customer",
      displayName: "Test Customer",
      username: "test_customer",
      email: "customer@example.com",
    });

    await createTestUser({
      role: "customer",
      displayName: "Another Customer",
      username: "another_customer",
      email: "another@example.com",
    });

    const agent = request.agent(app);
    await signIn(agent, customer);

    const response = await agent.get("/api/users");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);

    const returnedUser = response.body.data[0];

    expect(returnedUser).toMatchObject({
      displayName: "Test Customer",
      username: "test_customer",
      email: "customer@example.com",
      role: {
        name: "customer",
      },
    });

    expect(returnedUser).not.toHaveProperty("passwordHash");
    expect(returnedUser).not.toHaveProperty("password");
    expect(returnedUser).not.toHaveProperty("session");
    expect(returnedUser).not.toHaveProperty("sessionToken");

    expect(response.body.pagination.totalItems).toBe(1);
  });

  test("allows an admin to retrieve all user accounts", async () => {
    const admin = await createTestUser({
      role: "admin",
      displayName: "Test Admin",
      username: "test_admin",
      email: "admin@example.com",
    });

    await createTestUser({
      role: "customer",
      displayName: "First Customer",
      username: "first_customer",
      email: "first@example.com",
    });

    await createTestUser({
      role: "customer",
      displayName: "Second Customer",
      username: "second_customer",
      email: "second@example.com",
    });

    const agent = request.agent(app);
    await signIn(agent, admin);

    const response = await agent.get("/api/users");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(3);
    expect(response.body.pagination.totalItems).toBe(3);

    const emails = response.body.data.map((user) => user.email);

    expect(emails).toContain("admin@example.com");
    expect(emails).toContain("first@example.com");
    expect(emails).toContain("second@example.com");

    response.body.data.forEach((user) => {
      expect(user).not.toHaveProperty("passwordHash");
      expect(user).not.toHaveProperty("password");
      expect(user).not.toHaveProperty("session");
      expect(user).not.toHaveProperty("sessionToken");
    });
  });
});
