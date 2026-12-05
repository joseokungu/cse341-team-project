// Data access for users. Controllers call these functions and never touch
// passwords or the database directly.
//
// bcryptjs is used instead of bcrypt because it is plain JavaScript: it installs on
// every machine and on Render without compiling anything.
import bcrypt from "bcryptjs";
import user from "./schemas/users.js";
import role from "./schemas/roles.js";
import { getRoleByName } from "./roles.js";

export const User = user;
export const Role = role;

const HASH_COST = 10;

// A throwaway hash. When a login uses an email that does not exist, the password is
// still compared against this, so the response takes about as long as a real login
// and does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", HASH_COST);

// Create a user with the "customer" role. The role can never be chosen by the caller.
// Returns the user in the shape the session stores, without the password hash.
export async function createUser({ displayName, username, name, email, password }) {
  const customerRole = await getRoleByName("customer");

  if (!customerRole) {
    throw new Error('The "customer" role does not exist. Seed the standard roles first.');
  }

  const resolvedDisplayName = displayName ?? name;
  const resolvedUsername =
    username ??
    email
      .split("@")[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_")
      .padEnd(3, "_")
      .slice(0, 30);
  const passwordHash = await bcrypt.hash(password, HASH_COST);

  const created = await user.create({
    displayName: resolvedDisplayName,
    username: resolvedUsername,
    email,
    passwordHash,
    role: customerRole._id,
  });

  return created.populate("role");
}

// Find the user with this email, including the password hash and the role (login only).
export async function findUserByEmail(email) {
  return user.findOne({ email }).select("+passwordHash").populate("role");
}

// Find a user that already uses this email or username (used to reject duplicates).
export async function findExistingUser(email, username) {
  return user.findOne({ $or: [{ email }, { username }] }).lean();
}

// Compare a plain password with a stored hash. Pass `undefined` as the hash when the
// user was not found, to get the same timing as a real check.
export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash ?? DUMMY_HASH);
}

// Retrieve users matching the supplied filter.
// Password hashes are explicitly excluded from returned records.
export async function getAllUsers(filter = {}) {
  return user
    .find(filter)
    .select("-passwordHash")
    .populate("role", "name description")
    .sort({ username: 1, _id: 1 })
    .lean();
}

// Retrieve one page of users and count all users matching the same filter.
export async function getUsersPage({ filter = {}, sort, skip, limit }) {
  const [items, totalItems] = await Promise.all([
    user
      .find(filter)
      .select("-passwordHash")
      .populate("role", "name description")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    user.countDocuments(filter),
  ]);

  return { items, totalItems };
}

// Retrieve one user by ID without exposing password data.
export async function getUserById(id) {
  return user
    .findById(id)
    .select("-passwordHash")
    .populate("role", "name description")
    .lean();
}

// Update a user by ID. Passwords are hashed before they are stored.
export async function updateUserById(id, fields) {
  const updates = { ...fields };

  if (updates.password !== undefined) {
    updates.passwordHash = await bcrypt.hash(updates.password, HASH_COST);
    delete updates.password;
  }

  return user
    .findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    })
    .select("-passwordHash")
    .populate("role", "name description")
    .lean();
}

// Delete a user by ID.
export async function deleteUserById(id) {
  return user.findByIdAndDelete(id).select("-passwordHash").lean();
}
