import { describe, expect, test } from 'vitest';
import request from 'supertest';
import { ObjectId } from 'mongodb';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import { createTestUser, signIn } from './helpers/auth.js';
import {
  createUser,
  findUserByEmail,
  verifyPassword,
} from "../src/models/users.js";

// Each test starts from a freshly reset database (see tests/setup.js). A Supertest
// agent keeps the session cookie, so `agent` stays signed in between requests.

const users = () => getDb().collection('users');
const idOf = (user) => String(user._id);

// Creates a user with the given role and returns an agent that is signed in as them.
const signedInAs = async (role, overrides = {}) => {
  const user = await createTestUser({ role, ...overrides });
  const agent = request.agent(app);
  await signIn(agent, user);

  return { user, agent };
};

describe('protected pages', () => {
  test('GET /user-admin redirects a visitor who is not signed in to /login', async () => {
    const response = await request(app).get('/user-admin');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  test('GET /user-admin shows a customer the page for their own account', async () => {
    const { agent } = await signedInAs('customer');
    const response = await agent.get('/user-admin');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('My Account');
    expect(response.text).toContain('id="user-admin"');
    expect(response.text).toContain('data-current-role="customer"');
  });

  test('GET /user-admin shows an admin the full administration page', async () => {
    const { agent } = await signedInAs('admin');
    const response = await agent.get('/user-admin');

    expect(response.status).toBe(200);
    expect(response.text).toContain('User Administration');
    expect(response.text).toContain('data-current-role="admin"');
  });

  test('the page does not render the users on the server', async () => {
    await createTestUser({ displayName: 'Hidden Person' });
    const { agent } = await signedInAs('admin');
    const response = await agent.get('/user-admin');

    expect(response.text).not.toContain('Hidden Person');
  });

  test('GET /admin-dashboard redirects a visitor who is not signed in to /login', async () => {
    const response = await request(app).get('/admin-dashboard');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  test('GET /admin-dashboard is forbidden for a customer', async () => {
    const { agent } = await signedInAs('customer');
    const response = await agent.get('/admin-dashboard');

    expect(response.status).toBe(403);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('Access Denied');
  });

  test('GET /admin-dashboard links an admin to the user admin page', async () => {
    const { agent } = await signedInAs('admin');
    const response = await agent.get('/admin-dashboard');

    expect(response.status).toBe(200);
    expect(response.text).toContain('Admin Dashboard');
    expect(response.text).toContain('href="/user-admin"');
  });

  test('a session whose user was deleted is sent to /login', async () => {
    const { user, agent } = await signedInAs('customer');
    await users().deleteOne({ _id: user._id });

    const response = await agent.get('/user-admin');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  test('keeps the signed-in session in step with the saved changes', async () => {
    const { user, agent } = await signedInAs('admin');

    await agent.put(`/api/users/${idOf(user)}`).send({ displayName: 'Renamed Admin' });

    const response = await agent.get('/admin-dashboard');
    expect(response.status).toBe(200);
    expect(response.text).toContain('Renamed Admin');
  });
});

describe('user model', () => {
  test('creates a customer with a hashed password and finds them by email', async () => {
    const password = 'correct-horse-battery-staple';
    const user = await createUser({
      name: 'Test User',
      email: 'TEST@example.com',
      password,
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
      password: 'correct-password',
    });

    await expect(verifyPassword('incorrect-password', user.passwordHash)).resolves.toBe(false);
  });
});

describe("GET /api/users", () => {
  test("returns 401 when the visitor is not signed in", async () => {
    const response = await request(app).get("/api/users");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
  });

  test('returns every user to an admin', async () => {
    await createTestUser({ displayName: 'Customer One' });
    await createTestUser({ displayName: 'Customer Two' });
    const { agent } = await signedInAs('admin', { displayName: 'The Admin' });

    const response = await agent.get('/api/users');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body.data).toHaveLength(3);
    expect(response.body.data.map((user) => user.displayName).sort()).toEqual([
      'Customer One',
      'Customer Two',
      'The Admin'
    ]);
  });

  test('allows an admin to retrieve all user accounts', async () => {
    await createTestUser({
      role: 'customer',
      displayName: 'Test Customer',
      username: 'test_customer',
      email: 'customer@example.com',
    });

    const { agent } = await signedInAs('admin', {
      displayName: 'Test Admin',
      username: 'test_admin',
      email: 'admin@example.com',
    });

    const response = await agent.get('/api/users');

    expect(response.status).toBe(200);
    expect(response.body.pagination.totalItems).toBe(2);

    const customer = response.body.data.find((u) => u.username === 'test_customer');
    expect(customer).toMatchObject({
      displayName: 'Test Customer',
      username: 'test_customer',
      email: 'customer@example.com',
      role: {
        name: 'customer',
      },
    });
    expect(customer).not.toHaveProperty('passwordHash');
    expect(customer).not.toHaveProperty('password');
    expect(customer).not.toHaveProperty('session');
    expect(customer).not.toHaveProperty('sessionToken');
  });

  test('returns only their own account to a customer', async () => {
    await createTestUser({ displayName: 'Somebody Else' });
    const { user, agent } = await signedInAs('customer', { displayName: 'Me' });

    const response = await agent.get('/api/users');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({
      _id: idOf(user),
      displayName: 'Me',
      email: user.email,
      role: { name: 'customer' }
    });
  });

  test('never exposes password hashes and returns role names', async () => {
    await createTestUser();
    const { agent } = await signedInAs('admin');

    const response = await agent.get('/api/users');

    for (const user of response.body.data) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(['customer', 'admin']).toContain(user.role.name);
    }
  });

     test('an admin who is demoted loses access on the next request', async () => {
    await createTestUser({ displayName: 'Somebody Else' });
    const { user, agent } = await signedInAs('admin');
    const customerRole = await getDb().collection('roles').findOne({ name: 'customer' });

    await users().updateOne(
      { _id: user._id },
      { $set: { role: customerRole ?? { name: 'customer' } } }
    );

    const response = await agent.get('/api/users');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
  });
});

describe('DELETE /api/users/:id', () => {
  test('allows a customer to delete their own account and ends their session', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent.delete(`/api/users/${idOf(user)}`);

    expect(response.status).toBe(204);
    expect(await users().countDocuments({ _id: user._id })).toBe(0);
    expect((await agent.get('/api/users')).status).toBe(401);
  });

  test('forbids a customer from deleting another account', async () => {
    const target = await createTestUser();
    const { agent } = await signedInAs('customer');

    const response = await agent.delete(`/api/users/${idOf(target)}`);

    expect(response.status).toBe(403);
    expect(await users().countDocuments({ _id: target._id })).toBe(1);
  });
});

