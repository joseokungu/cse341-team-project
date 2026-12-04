// Data access for users. Controllers call these functions and never touch
// passwords or the database directly.
//
// bcryptjs is used instead of bcrypt because it is plain JavaScript: it installs on
// every machine and on Render without compiling anything.
import bcrypt from "bcryptjs";
import user from "./schemas/users.js";
import { getRoleByName } from "./roles.js";

const HASH_COST = 10;

// A throwaway hash. When a login uses an email that does not exist, the password is
// still compared against this, so the response takes about as long as a real login
// and does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", HASH_COST);

// Create a user with the "customer" role. The role can never be chosen by the caller.
// Returns the user in the shape the session stores, without the password hash.
export async function createUser({ displayName, username, email, password }) {
  const customerRole = await getRoleByName("customer");

  if (!customerRole) {
    throw new Error('The "customer" role does not exist. Seed the standard roles first.');
  }

  const passwordHash = await bcrypt.hash(password, HASH_COST);

  const created = await user.create({
    displayName,
    username,
    email,
    passwordHash,
    role: customerRole._id,
  });

  return {
    id: String(created._id),
    name: created.displayName,
    username: created.username,
    email: created.email,
    role: customerRole.name,
  };
}

// Find the user with this email, including the password hash and the role (login only).
export async function findUserByEmail(email) {
  return user.findOne({ email }).select("+passwordHash").populate("role").lean();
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

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

export function isValidUserId(id) {
  return typeof id === "string" && OBJECT_ID_PATTERN.test(id);
}

function toPublicUser(document) {
  return {
    id: String(document._id),
    displayName: document.displayName,
    username: document.username,
    email: document.email,
    role: document.role?.name ?? "customer",
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

export async function findUserById(id) {
  if (!isValidUserId(id)) {
    return null;
  }

  const found = await user.findById(id).populate("role").lean();

  return found ? toPublicUser(found) : null;
}

export async function getAllUsers() {
  const users = await user.find({}).populate("role").sort({ createdAt: 1, _id: 1 }).lean();

  return users.map(toPublicUser);
}

export async function findOtherUser({ email, username }, excludedId) {
  const matches = [];

  if (email !== undefined) {
    matches.push({ email });
  }
  if (username !== undefined) {
    matches.push({ username });
  }

  if (matches.length === 0) {
    return null;
  }

  return user.findOne({ $or: matches, _id: { $ne: excludedId } }).lean();
}

export async function updateUserById(id, changes) {
  const updated = await user
    .findByIdAndUpdate(
      id,
      { $set: changes },
      { returnDocument: "after", runValidators: true }
    )
    .populate("role")
    .lean();

  return updated ? toPublicUser(updated) : null;
}

export async function deleteUserById(id) {
  const deleted = await user.findByIdAndDelete(id).populate("role").lean();

  return deleted ? toPublicUser(deleted) : null;
}

export async function countAdmins() {
  const adminRole = await getRoleByName("admin");

  return adminRole ? user.countDocuments({ role: adminRole._id }) : 0;
}