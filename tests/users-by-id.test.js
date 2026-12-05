import request from 'supertest';
import app from '../app.js';
import { describe, expect, test } from 'vitest';
import { ObjectId } from 'mongodb';
import { createTestUser, signIn } from './helpers/auth.js';

describe('GET /api/users/:id', () => {
  test('returns 401 when the user is not authenticated', async () => {
    const user = await createTestUser();
    const response = await request(app).get(`/api/users/${user._id}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: 'Authentication required'
    });
  });

  test('allows a customer to retrieve their own account', async () => {
    const user = await createTestUser();
    const agent = request.agent(app);
    await signIn(agent, user);

    const response = await agent.get(`/api/users/${user._id}`);

    expect(response.status).toBe(200);
    expect(response.body._id).toBe(user._id.toString());
    expect(response.body.displayName).toBe(user.displayName);
    expect(response.body.username).toBe(user.username);
    expect(response.body.email).toBe(user.email);
    expect(response.body.role).toMatchObject({
      name: 'customer',
      description: 'A signed-in customer'
    });
    expect(response.body.createdAt).toBeDefined();
    expect(response.body).not.toHaveProperty('password');
    expect(response.body).not.toHaveProperty('passwordHash');
  });

  test('forbids a customer from retrieving another customer account', async () => {
    const customer = await createTestUser();
    const anotherCustomer = await createTestUser();

    const agent = request.agent(app);
    await signIn(agent, customer);

    const response = await agent.get(
      `/api/users/${anotherCustomer._id}`
    );

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: 'Forbidden'
    });
  });

  test('allows an admin to retrieve another user account', async () => {
    const admin = await createTestUser({ role: 'admin' });
    const customer = await createTestUser();

    const agent = request.agent(app);
    await signIn(agent, admin);

    const response = await agent.get(
      `/api/users/${customer._id}`
    );

    expect(response.status).toBe(200);
    expect(response.body._id).toBe(customer._id.toString());
    expect(response.body.email).toBe(customer.email);
    expect(response.body.role).toMatchObject({
      name: 'customer',
      description: 'A signed-in customer'
    });
    expect(response.body).not.toHaveProperty('password');
    expect(response.body).not.toHaveProperty('passwordHash');
  });

  test('returns 404 when an admin requests a nonexistent user', async () => {
    const admin = await createTestUser({ role: 'admin' });
    const nonexistentId = new ObjectId();

    const agent = request.agent(app);
    await signIn(agent, admin);

    const response = await agent.get(
      `/api/users/${nonexistentId}`
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: 'User not found'
    });
  });

  test('returns 400 when the user ID is invalid', async () => {
    const admin = await createTestUser({ role: 'admin' });

    const agent = request.agent(app);
    await signIn(agent, admin);

    const response = await agent.get('/api/users/not-a-valid-id');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: 'Invalid user ID'
    });
  });
});
