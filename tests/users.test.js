import { describe, expect, test } from 'vitest';
import request from 'supertest';
import { ObjectId } from 'mongodb';
import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import { createTestUser, signIn } from './helpers/auth.js';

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
});

describe('GET /api/users', () => {
  test('returns 401 when not signed in', async () => {
    const response = await request(app).get('/api/users');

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

    await users().updateOne({ _id: user._id }, { $set: { role: customerRole._id } });

    const response = await agent.get('/api/users');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].role.name).toBe('customer');
  });

  test('a user who is deleted loses access even with a valid session cookie', async () => {
    const { user, agent } = await signedInAs('customer');
    await users().deleteOne({ _id: user._id });

    const response = await agent.get('/api/users');

    expect(response.status).toBe(401);
  });
});

describe('PUT /api/users/:id', () => {
  test('returns 401 when not signed in', async () => {
    const target = await createTestUser();

    const response = await request(app)
      .put(`/api/users/${idOf(target)}`)
      .send({ displayName: 'Nope' });

    expect(response.status).toBe(401);
    expect((await users().findOne({ _id: target._id })).displayName).toBe(target.displayName);
  });

  test('lets a user update their own account', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({
      displayName: 'New Name',
      username: 'new_name',
      email: 'new.name@example.com'
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: idOf(user),
      displayName: 'New Name',
      username: 'new_name',
      email: 'new.name@example.com',
      role: 'customer'
    });

    const saved = await users().findOne({ _id: user._id });
    expect(saved).toMatchObject({
      displayName: 'New Name',
      username: 'new_name',
      email: 'new.name@example.com'
    });

    const list = await agent.get('/api/users');
    expect(list.body.data[0].displayName).toBe('New Name');
  });

  test('keeps the signed-in session in step with the saved changes', async () => {
    const { user, agent } = await signedInAs('admin');

    await agent.put(`/api/users/${idOf(user)}`).send({ displayName: 'Renamed Admin' });

    const response = await agent.get('/admin-dashboard');
    expect(response.text).toContain('Renamed Admin');
  });

  test('only changes the fields that were sent', async () => {
    const { user, agent } = await signedInAs('customer', {
      displayName: 'Keep Me',
      username: 'keep_me',
      email: 'keep@example.com'
    });

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ displayName: 'Changed' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      displayName: 'Changed',
      username: 'keep_me',
      email: 'keep@example.com'
    });
  });

  test('trims text and lowercases the username and email', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({
      displayName: '  Spaced Out  ',
      username: 'MixedCase_1',
      email: ' Mixed.Case@Example.COM '
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      displayName: 'Spaced Out',
      username: 'mixedcase_1',
      email: 'mixed.case@example.com'
    });
  });

  test('forbids a customer from updating someone else and changes nothing', async () => {
    const target = await createTestUser({ displayName: 'Target' });
    const { agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(target)}`).send({ displayName: 'Hacked' });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'You can only change your own account.' });
    expect((await users().findOne({ _id: target._id })).displayName).toBe('Target');
  });

  test('gives a customer the same 403 for a user id that does not exist', async () => {
    const { agent } = await signedInAs('customer');

    const response = await agent
      .put(`/api/users/${new ObjectId()}`)
      .send({ displayName: 'Ghost' });

    expect(response.status).toBe(403);
  });

  test('lets an admin update any user', async () => {
    const target = await createTestUser({ displayName: 'Target' });
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(target)}`).send({ displayName: 'Edited By Admin' });

    expect(response.status).toBe(200);
    expect(response.body.displayName).toBe('Edited By Admin');
    expect((await users().findOne({ _id: target._id })).displayName).toBe('Edited By Admin');
  });

  test('returns 404 when an admin updates a user that does not exist', async () => {
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${new ObjectId()}`).send({ displayName: 'Ghost' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'User not found' });
  });

  test('returns 400 for an id that is not a valid id', async () => {
    const { agent } = await signedInAs('admin');

    const response = await agent.put('/api/users/not-an-id').send({ displayName: 'Nope' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Invalid user id' });
  });

  test('ignores a role in the body, so a customer cannot make themselves an admin', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent
      .put(`/api/users/${idOf(user)}`)
      .send({ displayName: 'Sneaky', role: 'admin' });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('customer');

    const adminRole = await getDb().collection('roles').findOne({ name: 'admin' });
    const saved = await users().findOne({ _id: user._id });
    expect(String(saved.role)).not.toBe(String(adminRole._id));
  });

  test('rejects a customer who sends only a role, and changes nothing', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ role: 'admin' });

    expect(response.status).toBe(400);

    const customerRole = await getDb().collection('roles').findOne({ name: 'customer' });
    expect(String((await users().findOne({ _id: user._id })).role)).toBe(String(customerRole._id));
  });

  test('lets an admin change another user\'s role', async () => {
    const target = await createTestUser({ role: 'customer' });
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(target)}`).send({ role: 'admin' });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('admin');
  });

  test('lets an admin change a role together with other fields', async () => {
    const target = await createTestUser({ role: 'customer', displayName: 'Before' });
    const { agent } = await signedInAs('admin');

    const response = await agent
      .put(`/api/users/${idOf(target)}`)
      .send({ displayName: 'After', role: 'admin' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ displayName: 'After', role: 'admin' });
  });

  test('lets an admin demote another admin', async () => {
    const other = await createTestUser({ role: 'admin' });
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(other)}`).send({ role: 'customer' });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('customer');
  });

  test('rejects a role that is not customer or admin with 400', async () => {
    const target = await createTestUser({ role: 'customer' });
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(target)}`).send({ role: 'superuser' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Role must be customer or admin.' });
  });

  test('returns 404 when an admin changes the role of a user that does not exist', async () => {
    const { agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${new ObjectId()}`).send({ role: 'admin' });

    expect(response.status).toBe(404);
  });

  test('refuses to demote the last admin', async () => {
    const { user, agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ role: 'customer' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'The last admin account cannot be demoted.' });
  });

  test('lets an admin demote themselves when another admin exists, and updates their session', async () => {
    await createTestUser({ role: 'admin' });
    const { user, agent } = await signedInAs('admin');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ role: 'customer' });

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('customer');

    const list = await agent.get('/api/users');
    expect(list.body.data).toHaveLength(1);
    expect(String(list.body.data[0]._id)).toBe(idOf(user));
  });

  test('ignores a password in the body', async () => {
    const { user, agent } = await signedInAs('customer');
    const before = (await users().findOne({ _id: user._id })).passwordHash;

    await agent.put(`/api/users/${idOf(user)}`).send({ displayName: 'Same Password', passwordHash: 'x' });

    expect((await users().findOne({ _id: user._id })).passwordHash).toBe(before);
  });

  test.each([
    ['an empty body', {}],
    ['only unknown fields', { favoriteColor: 'green' }],
    ['an empty display name', { displayName: '   ' }],
    ['a display name over 100 characters', { displayName: 'x'.repeat(101) }],
    ['a username that is too short', { username: 'ab' }],
    ['a username with spaces', { username: 'has space' }],
    ['an invalid email', { email: 'not-an-email' }],
    ['an object sent instead of a string', { email: { $ne: '' } }]
  ])('rejects %s with 400 and saves nothing', async (label, body) => {
    const { user, agent } = await signedInAs('customer');
    const before = await users().findOne({ _id: user._id });

    const response = await agent.put(`/api/users/${idOf(user)}`).send(body);

    expect(response.status).toBe(400);
    expect(typeof response.body.error).toBe('string');
    expect(await users().findOne({ _id: user._id })).toEqual(before);
  });

  test('rejects an email that another user already has with 409', async () => {
    await createTestUser({ email: 'taken@example.com' });
    const { user, agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ email: 'TAKEN@example.com' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'That email or username is already in use.' });
    expect((await users().findOne({ _id: user._id })).email).toBe(user.email);
  });

  test('rejects a username that another user already has with 409', async () => {
    await createTestUser({ username: 'taken_name' });
    const { user, agent } = await signedInAs('customer');

    const response = await agent.put(`/api/users/${idOf(user)}`).send({ username: 'taken_name' });

    expect(response.status).toBe(409);
  });

  test('allows saving a user\'s own current email and username again', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent
      .put(`/api/users/${idOf(user)}`)
      .send({ email: user.email, username: user.username, displayName: 'Same Again' });

    expect(response.status).toBe(200);
  });
});

describe('DELETE /api/users/:id', () => {
  test('returns 401 when not signed in', async () => {
    const target = await createTestUser();

    const response = await request(app).delete(`/api/users/${idOf(target)}`);

    expect(response.status).toBe(401);
    expect(await users().countDocuments({ _id: target._id })).toBe(1);
  });

  test('lets a user delete their own account and signs them out', async () => {
    const { user, agent } = await signedInAs('customer');

    const response = await agent.delete(`/api/users/${idOf(user)}`);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(await users().countDocuments({ _id: user._id })).toBe(0);

    const after = await agent.get('/api/users');
    expect(after.status).toBe(401);
  });

  test('forbids a customer from deleting someone else and deletes nothing', async () => {
    const target = await createTestUser();
    const { agent } = await signedInAs('customer');

    const response = await agent.delete(`/api/users/${idOf(target)}`);

    expect(response.status).toBe(403);
    expect(await users().countDocuments({ _id: target._id })).toBe(1);
  });

  test('lets an admin delete any user, and the list no longer includes them', async () => {
    const target = await createTestUser({ displayName: 'Doomed' });
    const { agent } = await signedInAs('admin');

    const response = await agent.delete(`/api/users/${idOf(target)}`);

    expect(response.status).toBe(204);
    expect(await users().countDocuments({ _id: target._id })).toBe(0);

    const list = await agent.get('/api/users');
    expect(list.body.data.map((user) => user.displayName)).not.toContain('Doomed');
  });

  test('an admin who deletes someone stays signed in', async () => {
    const target = await createTestUser();
    const { agent } = await signedInAs('admin');

    await agent.delete(`/api/users/${idOf(target)}`);

    expect((await agent.get('/api/users')).status).toBe(200);
  });

  test('a deleted user\'s existing session stops working', async () => {
    const { user: victim, agent: victimAgent } = await signedInAs('customer');
    const { agent: adminAgent } = await signedInAs('admin');

    expect((await victimAgent.get('/api/users')).status).toBe(200);

    await adminAgent.delete(`/api/users/${idOf(victim)}`);

    expect((await victimAgent.get('/api/users')).status).toBe(401);
  });

  test('returns 404 when an admin deletes a user that does not exist', async () => {
    const { agent } = await signedInAs('admin');

    const response = await agent.delete(`/api/users/${new ObjectId()}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'User not found' });
  });

  test('returns 400 for an id that is not a valid id', async () => {
    const { agent } = await signedInAs('admin');

    const response = await agent.delete('/api/users/not-an-id');

    expect(response.status).toBe(400);
  });

  test('refuses to delete the last admin', async () => {
    const { user, agent } = await signedInAs('admin');

    const response = await agent.delete(`/api/users/${idOf(user)}`);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'The last admin account cannot be deleted.' });
    expect(await users().countDocuments({ _id: user._id })).toBe(1);
  });

  test('lets an admin delete their own account when another admin exists', async () => {
    await createTestUser({ role: 'admin' });
    const { user, agent } = await signedInAs('admin');

    const response = await agent.delete(`/api/users/${idOf(user)}`);

    expect(response.status).toBe(204);
    expect(await users().countDocuments({ _id: user._id })).toBe(0);
    expect((await agent.get('/api/users')).status).toBe(401);
  });
});
