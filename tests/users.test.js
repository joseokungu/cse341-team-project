import request from "supertest";
import app from "../app.js";
import { Role } from "../src/models/users.js";
import { describe, expect, test } from 'vitest';
import {
  createUser,
  findUserByEmail,
  verifyPassword
} from '../src/models/users.js';

describe('user model', () => {
  test('creates a customer with a hashed password and finds them by email', async () => {
    const password = 'correct-horse-battery-staple';
    const user = await createUser({
      name: 'Test User',
      email: 'TEST@example.com',
      password
    });

    expect(user.passwordHash).not.toBe(password);
    expect(await verifyPassword(password, user.passwordHash)).toBe(true);

    const foundUser = await findUserByEmail('test@example.com');
    expect(foundUser.name).toBe('Test User');
    expect(foundUser.role.name).toBe('customer');
  });

  test('returns null when the email is not registered', async () => {
    await expect(findUserByEmail('missing@example.com')).resolves.toBeNull();
  });

  test('rejects an incorrect password', async () => {
    const user = await createUser({
      name: 'Test User',
      email: 'test@example.com',
      password: 'correct-password'
    });

    await expect(verifyPassword('incorrect-password', user.passwordHash))
      .resolves.toBe(false);
  });
});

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

describe("GET /api/users", () => {
  test("returns 401 when the visitor is not signed in", async () => {
    const response = await request(app).get("/api/users");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "Authentication required",
    });
  });
  test("allows a customer to retrieve only their own account", async () => {
    const customer = await loginAs("customer");

    const response = await customer.get("/api/users");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].email).toBe("customer@example.com");
    expect(response.body.data[0]).not.toHaveProperty("passwordHash");

    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 10,
      totalItems: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });

    expect(response.body.query).toEqual({
      sort: "username",
      order: "asc",
    });
  });
  test("allows an admin to retrieve all user accounts", async () => {
    const admin = await loginAs("admin");

    await createUser({
      name: "Another Customer",
      email: "another@example.com",
      password: "test-password",
    });

    const response = await admin.get("/api/users");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);

    response.body.data.forEach((user) => {
      expect(user).not.toHaveProperty("passwordHash");
    });

    expect(response.body.pagination.totalItems).toBe(2);
  });

});
