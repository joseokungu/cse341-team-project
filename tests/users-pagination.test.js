
import { describe, expect, test } from "vitest";
import request from "supertest";
import app from "../app.js";
import { Role } from "../src/models/users.js";
import { createUser } from "../src/models/users.js";

async function loginAsAdmin() {
  const email = "admin@example.com";
  const password = "test-password";

  const user = await createUser({
    displayName: "Test Admin",
    username: "test_admin",
    email,
    password,
  });

  const adminRole = await Role.findOne({ name: "admin" });
  user.role = adminRole._id;
  await user.save();

  const agent = request.agent(app);
  await agent.post("/login").type("form").send({ email, password });

  return agent;
}

async function addUsers(count) {
  for (let index = 1; index <= count; index += 1) {
    const number = String(index).padStart(2, "0");

    await createUser({
      displayName: `Test User ${number}`,
      username: `test_user_${number}`,
      email: `testuser${number}@example.com`,
      password: "test-password",
    });
  }
}

describe("GET /api/users pagination", () => {
  test("returns the first page with pagination metadata", async () => {
    const admin = await loginAsAdmin();
    await addUsers(12);

    const response = await admin.get("/api/users?limit=5&page=1");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(5);
    expect(response.body.pagination).toEqual({
      page: 1,
      limit: 5,
      totalItems: 13,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });

  test("returns the partial last page", async () => {
    const admin = await loginAsAdmin();
    await addUsers(12);

    const response = await admin.get("/api/users?limit=5&page=3");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(3);
    expect(response.body.pagination).toMatchObject({
      page: 3,
      totalItems: 13,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  test("defaults to 10 users per page", async () => {
    const admin = await loginAsAdmin();
    await addUsers(12);

    const response = await admin.get("/api/users");

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(10);
    expect(response.body.pagination).toMatchObject({
      page: 1,
      limit: 10,
      totalItems: 13,
      totalPages: 2,
    });
  });

  test("pages never overlap and contain every user once", async () => {
    const admin = await loginAsAdmin();
    await addUsers(12);

    const first = await admin.get("/api/users?limit=5&page=1");
    const second = await admin.get("/api/users?limit=5&page=2");
    const third = await admin.get("/api/users?limit=5&page=3");

    const ids = [
      ...first.body.data,
      ...second.body.data,
      ...third.body.data,
    ].map((user) => user._id);

    expect(ids).toHaveLength(13);
    expect(new Set(ids).size).toBe(13);
  });

  test("sorts by displayName ascending", async () => {
    const admin = await loginAsAdmin();
    await addUsers(5);

    const response = await admin.get(
      "/api/users?sort=displayName&order=asc"
    );

    const names = response.body.data.map((user) => user.displayName);

    expect(names).toEqual([...names].sort());
    expect(response.body.query).toEqual({
      sort: "displayName",
      order: "asc",
    });
  });

  test("sorts by email descending", async () => {
    const admin = await loginAsAdmin();
    await addUsers(5);

    const response = await admin.get(
      "/api/users?sort=email&order=desc"
    );

    const emails = response.body.data.map((user) => user.email);

    expect(emails).toEqual(
      [...emails].sort((a, b) => b.localeCompare(a))
    );
    expect(response.body.query).toEqual({
      sort: "email",
      order: "desc",
    });
  });

  test("returns an empty page when the requested page is past the end", async () => {
    const admin = await loginAsAdmin();

    const response = await admin.get("/api/users?page=99");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination.totalItems).toBe(1);
    expect(response.body.pagination.totalPages).toBe(1);
  });

  test.each([
    ["page=0", "page"],
    ["page=-1", "page"],
    ["page=abc", "page"],
    ["page=1.5", "page"],
    ["page=1&page=2", "page"],
    ["limit=0", "limit"],
    ["limit=51", "limit"],
    ["limit=ten", "limit"],
    ["sort=passwordHash", "sort"],
    ["sort=constructor", "sort"],
    ["order=banana", "order"],
  ])("returns 400 for invalid query parameter %s", async (queryString, field) => {
    const admin = await loginAsAdmin();

    const response = await admin.get(`/api/users?${queryString}`);

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toBeTypeOf("string");
  });
});
