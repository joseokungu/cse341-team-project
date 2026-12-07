// src/controllers/users.js
//
// API controller functions (getAllUsers, updateUser, deleteUser) return JSON.
// EJS controller functions (userAdminPage, adminDashboardPage) render pages.
//
// Who may do what (req.user is set by the guards in src/middleware/auth.js):
//   - an admin can list, update and delete any user;
//   - any other user can only list, update and delete their own account.
// The permission check always runs before the database is queried, so a customer
// gets the same 403 for another user's id whether or not that user exists.
import { getBody, validateUserUpdate } from "../includes/auth-validation.js";
import { destroySession, toSessionUser } from "../middleware/auth.js";
// 1. Update imports at the top of src/controllers/users.js:
import {
  countAdmins,
  deleteUserById,
  findOtherUser,
  findUserById,
  getAllUsers as findAllUsers,
  getUserById as findRawUserById,
  isValidUserId,
  updateUserById,
} from "../models/users.js";


const DUPLICATE_KEY_ERROR = 11000;
const DUPLICATE_USER_MESSAGE = "That email or username is already in use.";

const forbidden = (res) => {
  return res.status(403).json({ error: "You can only change your own account." });
};

// ---------- API controller functions (JSON) ----------

// Admins get every user. Everyone else gets a list holding only their own account,
// so the page can use the same code for both.
const ALLOWED_SORT_FIELDS = new Set(["username", "displayName", "email", "createdAt"]);
const ALLOWED_ORDERS = new Set(["asc", "desc"]);
const ALLOWED_ROLES = new Set(["customer", "admin"]);

const getUserRoleName = (user) =>
  typeof user?.role === "object" ? user.role?.name : user?.role;

const getUserIdString = (user) =>
  String(user?._id ?? user?.id ?? "");

const canManageUser = (currentUser, id) => {
  return getUserRoleName(currentUser) === "admin" || getUserIdString(currentUser) === String(id);
};

function parsePositiveInt(raw, defaultValue, max = Infinity) {
  if (raw === undefined) return { value: defaultValue };
  if (Array.isArray(raw) || typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
    return { error: "Invalid integer parameter" };
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1 || num > max) {
    return { error: "Parameter out of range" };
  }
  return { value: num };
}

export async function getAllUsers(req, res) {
  try {
    const { page: rawPage, limit: rawLimit, sort: rawSort, order: rawOrder, role: rawRole, q: rawQ } = req.query;

    const pageRes = parsePositiveInt(rawPage, 1);
    if (pageRes.error) {
      return res.status(400).json({ error: "Invalid page parameter", field: "page" });
    }

    const limitRes = parsePositiveInt(rawLimit, 10, 50);
    if (limitRes.error) {
      return res.status(400).json({ error: "Invalid limit parameter", field: "limit" });
    }

    if (Array.isArray(rawSort) || (rawSort !== undefined && !ALLOWED_SORT_FIELDS.has(rawSort))) {
      return res.status(400).json({ error: "Invalid sort parameter", field: "sort" });
    }
    const sort = rawSort ?? "username";

    if (Array.isArray(rawOrder) || (rawOrder !== undefined && !ALLOWED_ORDERS.has(rawOrder))) {
      return res.status(400).json({ error: "Invalid order parameter", field: "order" });
    }
    const order = rawOrder ?? "asc";

    if (Array.isArray(rawRole) || (rawRole !== undefined && !ALLOWED_ROLES.has(rawRole))) {
      return res.status(400).json({ error: "Invalid role parameter", field: "role" });
    }

    let q;
    if (rawQ !== undefined) {
      if (Array.isArray(rawQ) || typeof rawQ !== "string") {
        return res.status(400).json({ error: "Invalid search query", field: "q" });
      }
      const trimmed = rawQ.trim();
      if (trimmed.length === 0 || trimmed.length > 100) {
        return res.status(400).json({ error: "Search query must be between 1 and 100 characters", field: "q" });
      }
      q = trimmed;
    }

    const isAdmin = getUserRoleName(req.user) === "admin";
    let users;

    if (isAdmin) {
      const rawUsers = await findAllUsers();
      users = Array.isArray(rawUsers) ? [...rawUsers] : [...(rawUsers?.data ?? [])];
    } else {
      const own = await findRawUserById(getUserIdString(req.user));
      users = own ? [own] : [];
    }

    if (rawRole) {
      users = users.filter((u) => getUserRoleName(u) === rawRole);
    }

    if (q) {
      const needle = q.toLowerCase();
      users = users.filter((u) =>
        [u.displayName, u.username, u.email].some(
          (field) => typeof field === "string" && field.toLowerCase().includes(needle)
        )
      );
    }

    const dir = order === "desc" ? -1 : 1;
    users.sort((a, b) => {
      const valA = a[sort] ?? "";
      const valB = b[sort] ?? "";
      if (valA < valB) return -1 * dir;
      if (valA > valB) return 1 * dir;
      return 0;
    });

    const page = pageRes.value;
    const limit = limitRes.value;
    const totalItems = users.length;
    const totalPages = Math.ceil(totalItems / limit);
    const start = (page - 1) * limit;
    const data = users.slice(start, start + limit);

    const queryMeta = { sort, order };
    if (rawRole) queryMeta.role = rawRole;
    if (q) queryMeta.q = q;

    return res.status(200).json({
      data,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
      query: queryMeta,
    });
  } catch (error) {
    console.error("Error fetching users:", error);
    return res.status(500).json({ error: "Failed to fetch users" });
  }
}

export async function getUserById(req, res) {
  try {
    const { id } = req.params;

    if (!isValidUserId(id)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }

    if (!canManageUser(req.user, id)) {
      return res.status(403).json({ error: "Forbidden" });
    }

  
    const found = await findRawUserById(id);

    if (!found) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json(found);

  } catch (error) {
    console.error("Error fetching user:", error);
    return res.status(500).json({ error: "Failed to fetch user" });
  }
}


// 4. Replace updateUser with role support, 400/404/409 checks, and session sync:
export async function updateUser(req, res) {
  try {
    const { id } = req.params;

    if (!canManageUser(req.user, id)) {
      return forbidden(res);
    }

    if (!isValidUserId(id)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    const body = getBody(req);
    const hasRole = Object.prototype.hasOwnProperty.call(body, "role");
    const hasProfileFields = ["displayName", "username", "email"].some((field) =>
      Object.prototype.hasOwnProperty.call(body, field)
    );

    if (hasRole) {
      if (getUserRoleName(req.user) !== "admin") {
        return forbidden(res);
      }
      if (!ALLOWED_ROLES.has(body.role)) {
        return res.status(400).json({ error: "Role must be customer or admin." });
      }
    }

    let changes = {};
    if (hasProfileFields || !hasRole) {
      const { errors, changes: validated } = validateUserUpdate(body);
      if (errors.length > 0) {
        return res.status(400).json({ error: errors.join(" ") });
      }
      changes = validated;
    }

    if (hasRole) {
      changes.role = body.role;
    }

    const target = await findUserById(id);
    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    if (
      hasRole &&
      body.role !== "admin" &&
      getUserRoleName(target) === "admin" &&
      (await countAdmins()) <= 1
    ) {
      return res.status(409).json({ error: "The last admin account cannot be demoted." });
    }

    if (await findOtherUser(changes, id)) {
      return res.status(409).json({ error: DUPLICATE_USER_MESSAGE });
    }

    const updated = await updateUserById(id, changes);

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    if (getUserIdString(updated) === getUserIdString(req.user)) {
      req.session.user = toSessionUser(updated);
    }

    return res.status(200).json(updated);
  } catch (error) {
    if (error.code === DUPLICATE_KEY_ERROR) {
      return res.status(409).json({ error: DUPLICATE_USER_MESSAGE });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({ error: "Please check the details you entered." });
    }

    console.error("Error updating user:", error);
    return res.status(500).json({ error: "Failed to update user" });
  }
}


export async function deleteUser(req, res) {
  try {
    const { id } = req.params;

    if (!canManageUser(req.user, id)) {
      return forbidden(res);
    }

    if (!isValidUserId(id)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    const target = await findUserById(id);

    if (!target) {
      return res.status(404).json({ error: "User not found" });
    }

    // Without this, the last admin could lock everyone out of the admin pages.
    if (target.role === "admin" && (await countAdmins()) <= 1) {
      return res.status(409).json({ error: "The last admin account cannot be deleted." });
    }

    await deleteUserById(id);

    // Someone who deletes their own account is signed out.
    if (id === req.user.id) {
      await destroySession(req);
      res.clearCookie("connect.sid");
    }

    return res.status(204).send();
  } catch (error) {
    console.error("Error deleting user:", error);

    return res.status(500).json({ error: "Failed to delete user" });
  }
}

// ---------- EJS controller functions (HTML pages) ----------

// The user admin page. It does not load any users itself: public/js/main.js fetches
// them from /api/users in the browser. The route is protected by requireLogin.
export function userAdminPage(req, res) {
  return res.render("user-admin", {
    title: req.user.role === "admin" ? "User Administration" : "My Account",
  });
}

// The admin dashboard. The route is protected by requireLogin and requireAdmin.
export function adminDashboardPage(req, res) {
  return res.render("admin-dashboard", { title: "Admin Dashboard" });
}
