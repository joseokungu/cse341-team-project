import request from "supertest";
import app from "../app.js";
import { describe, expect, test } from "vitest";
import { createUser, Role } from "../src/models/users.js";

async function loginAs(roleName) {
    const email = `${roleName}@example.com`;
    const password = "test-password";

    const user = await createUser({
        name: `${roleName} User`,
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

describe("GET /api/users search and filters", () => {
    test("filters users by customer role", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Alice Customer",
            email: "alice@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?role=customer");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].email).toBe("alice@example.com");
        expect(response.body.data[0].role.name).toBe("customer");
        expect(response.body.query.role).toBe("customer");
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("filters users by admin role", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Alice Customer",
            email: "alice@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?role=admin");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].email).toBe("admin@example.com");
        expect(response.body.data[0].role.name).toBe("admin");
        expect(response.body.query.role).toBe("admin");
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("searches users by display name", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Jean Mukendi",
            email: "jean@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?q=Jean");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].displayName).toBe("Jean Mukendi");
        expect(response.body.query.q).toBe("Jean");
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("searches users by username", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Jean Mukendi",
            email: "jean@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?q=jean");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].username).toBe("jean");
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("searches users by email", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Jean Mukendi",
            email: "jean.mukendi@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?q=mukendi");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].email).toBe("jean.mukendi@example.com");
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("combines role and keyword filters", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Jean Customer",
            email: "jean@example.com",
            password: "test-password",
        });

        await createUser({
            name: "Paul Admin",
            email: "paul.admin@example.com",
            password: "test-password",
        });

        const adminRole = await Role.findOne({ name: "admin" });
        const secondAdmin = await createUser({
            name: "Marie Admin",
            email: "marie@example.com",
            password: "test-password",
        });
        secondAdmin.role = adminRole._id;
        await secondAdmin.save();

        const response = await admin.get("/api/users?role=customer&q=Jean");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].email).toBe("jean@example.com");
        expect(response.body.query).toMatchObject({
            role: "customer",
            q: "Jean",
        });
        expect(response.body.pagination.totalItems).toBe(1);
    });
    test("paginates filtered users and counts only matching results", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Alice Customer",
            email: "alice@example.com",
            password: "test-password",
        });

        await createUser({
            name: "Alice Smith",
            email: "alice.smith@example.com",
            password: "test-password",
        });

        await createUser({
            name: "Bob Customer",
            email: "bob@example.com",
            password: "test-password",
        });

        const response = await admin.get("/api/users?q=Alice&limit=1&page=1");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.pagination).toMatchObject({
            page: 1,
            limit: 1,
            totalItems: 2,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false,
        });
    });
    test("returns an empty result when no users match", async () => {
        const admin = await loginAs("admin");

        const response = await admin.get("/api/users?q=nonexistentuser");

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
        expect(response.body.pagination.totalPages).toBe(0);
    });
    test("prevents customers from searching for other users", async () => {
        const customer = await loginAs("customer");

        await createUser({
            name: "Secret Admin",
            email: "secret@example.com",
            password: "test-password",
        });

        const response = await customer.get("/api/users?q=Secret");

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(0);
        expect(response.body.pagination.totalItems).toBe(0);
        expect(response.body.data).not.toContain(
            expect.objectContaining({ email: "secret@example.com" }),
        );
    });
    test("rejects an unknown role filter", async () => {
        const admin = await loginAs("admin");

        const response = await admin.get("/api/users?role=manager");

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty("error");
        expect(response.body.field).toBe("role");
    });
    test("rejects an empty keyword search", async () => {
        const admin = await loginAs("admin");

        const response = await admin.get("/api/users?q=");

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty("error");
        expect(response.body.field).toBe("q");
    });
    test("rejects a keyword search longer than 100 characters", async () => {
        const admin = await loginAs("admin");
        const longSearch = "a".repeat(101);

        const response = await admin.get(
            `/api/users?q=${longSearch}`,
        );

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty("error");
        expect(response.body.field).toBe("q");
    });
    test("rejects repeated role parameters", async () => {
        const admin = await loginAs("admin");

        const response = await admin.get(
            "/api/users?role=admin&role=customer",
        );

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty("error");
        expect(response.body.field).toBe("role");
    });
    test("rejects repeated keyword parameters", async () => {
        const admin = await loginAs("admin");

        const response = await admin.get(
            "/api/users?q=Jean&q=Marie",
        );

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty("error");
        expect(response.body.field).toBe("q");
    });
    test("does not search users by password hash", async () => {
        const admin = await loginAs("admin");

        await createUser({
            name: "Jean Customer",
            email: "jean@example.com",
            password: "unique-secret-password",
        });

        const response = await admin.get(
            "/api/users?q=unique-secret-password",
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(0);
        expect(response.body.pagination.totalItems).toBe(0);
    });
});
