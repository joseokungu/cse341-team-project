
import request from "supertest";
import { describe, expect, test } from "vitest";
import { getDb } from "../src/db/connect.js";
import app from "../app.js";
import { createTestUser, signIn } from "./helpers/auth.js";

describe("PUT /api/users/:id", () => {
    test("allows an admin to update another user's account", async () => {
        const admin = await createTestUser({ role: "admin" });
        const customer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, admin);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                displayName: "Updated Customer",
                username: "updated_customer",
                email: "updated@example.com",
            });

        expect(response.status).toBe(200);

        expect(response.body).toMatchObject({
            displayName: "Updated Customer",
            username: "updated_customer",
            email: "updated@example.com",
        });

        expect(response.body).not.toHaveProperty("passwordHash");
        expect(response.body).not.toHaveProperty("password");

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.displayName).toBe("Updated Customer");
        expect(savedUser.username).toBe("updated_customer");
        expect(savedUser.email).toBe("updated@example.com");
    });
    test("allows a customer to update their own account", async () => {
        const customer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                displayName: "My Updated Name",
                email: "myupdated@example.com",
            });

        expect(response.status).toBe(200);

        expect(response.body.displayName).toBe("My Updated Name");
        expect(response.body.email).toBe("myupdated@example.com");
        expect(response.body).not.toHaveProperty("passwordHash");

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.displayName).toBe("My Updated Name");
        expect(savedUser.email).toBe("myupdated@example.com");
    });
    test("prevents a customer from updating another user's account", async () => {
        const customer = await createTestUser({ role: "customer" });
        const anotherCustomer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${anotherCustomer._id}`)
            .send({
                displayName: "Unauthorized Change",
                email: "unauthorized@example.com",
            });

        expect(response.status).toBe(403);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: anotherCustomer._id });

        expect(savedUser.displayName).toBe(anotherCustomer.displayName);
        expect(savedUser.email).toBe(anotherCustomer.email);
    });
    test("rejects unauthenticated users from updating an account", async () => {
        const customer = await createTestUser({ role: "customer" });

        const response = await request(app)
            .put(`/api/users/${customer._id}`)
            .send({
                displayName: "Unauthorized Change",
                email: "unauthenticated@example.com",
            });

        expect(response.status).toBe(401);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.displayName).toBe(customer.displayName);
        expect(savedUser.email).toBe(customer.email);
    });
    test("prevents a customer from changing their role", async () => {
        const customer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                role: "admin",
            });

        expect(response.status).toBe(400);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        const customerRole = await getDb()
            .collection("roles")
            .findOne({ _id: savedUser.role });

        expect(customerRole.name).toBe("customer");
    });
    test("rejects invalid update data without changing the database", async () => {
        const customer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                email: "invalid-email",
            });

        expect(response.status).toBe(400);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.email).toBe(customer.email);
        expect(savedUser.displayName).toBe(customer.displayName);
    });
    test("rejects duplicate email without changing the database", async () => {
        const customer = await createTestUser({ role: "customer" });
        const anotherCustomer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                email: anotherCustomer.email,
            });

        expect(response.status).toBe(409);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.email).toBe(customer.email);
    });
    test("hashes an updated password and does not expose it", async () => {
        const customer = await createTestUser({ role: "customer" });
        const newPassword = "new-secure-password";

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent
            .put(`/api/users/${customer._id}`)
            .send({
                password: newPassword,
            });

        expect(response.status).toBe(200);
        expect(response.body).not.toHaveProperty("password");
        expect(response.body).not.toHaveProperty("passwordHash");

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser.passwordHash).not.toBe(newPassword);

        const bcrypt = await import("bcryptjs");
        expect(await bcrypt.compare(newPassword, savedUser.passwordHash)).toBe(true);
    });
});

describe("DELETE /api/users/:id", () => {
    test("allows an admin to delete a user", async () => {
        const admin = await createTestUser({ role: "admin" });
        const customer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, admin);

        const response = await agent.delete(`/api/users/${customer._id}`);

        expect(response.status).toBe(204);

        const deletedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(deletedUser).toBeNull();
    });
    test("prevents a customer from deleting another user's account", async () => {
        const customer = await createTestUser({ role: "customer" });
        const anotherCustomer = await createTestUser({ role: "customer" });

        const agent = request.agent(app);
        await signIn(agent, customer);

        const response = await agent.delete(
            `/api/users/${anotherCustomer._id}`
        );

        expect(response.status).toBe(403);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: anotherCustomer._id });

        expect(savedUser).not.toBeNull();
        expect(savedUser.email).toBe(anotherCustomer.email);
    });
    test("rejects unauthenticated users from deleting an account", async () => {
        const customer = await createTestUser({ role: "customer" });

        const response = await request(app)
            .delete(`/api/users/${customer._id}`);

        expect(response.status).toBe(401);

        const savedUser = await getDb()
            .collection("users")
            .findOne({ _id: customer._id });

        expect(savedUser).not.toBeNull();
        expect(savedUser.email).toBe(customer.email);
    });
    test("returns 404 when an admin tries to delete a nonexistent user", async () => {
        const admin = await createTestUser({ role: "admin" });

        const agent = request.agent(app);
        await signIn(agent, admin);

        const nonexistentId = "507f1f77bcf86cd799439011";

        const response = await agent.delete(
            `/api/users/${nonexistentId}`
        );

        expect(response.status).toBe(404);
    });
    test("rejects an invalid user ID when deleting", async () => {
        const admin = await createTestUser({ role: "admin" });

        const agent = request.agent(app);
        await signIn(agent, admin);

        const response = await agent.delete("/api/users/invalid-id");

        expect(response.status).toBe(400);
    });
});