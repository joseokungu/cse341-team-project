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
import {
  countAdmins,
  deleteUserById,
  findOtherUser,
  findUserById,
  getAllUsers as findAllUsers,
  isValidUserId,
  updateUserById,
} from "../models/users.js";

const DUPLICATE_KEY_ERROR = 11000;
const DUPLICATE_USER_MESSAGE = "That email or username is already in use.";

const canManageUser = (currentUser, id) => {
  return currentUser.role === "admin" || currentUser.id === id;
};

const forbidden = (res) => {
  return res.status(403).json({ error: "You can only change your own account." });
};

// ---------- API controller functions (JSON) ----------

// Admins get every user. Everyone else gets a list holding only their own account,
// so the page can use the same code for both.
export async function getAllUsers(req, res) {
  try {
    if (req.user.role === "admin") {
      return res.status(200).json(await findAllUsers());
    }

    const own = await findUserById(req.user.id);

    return res.status(200).json(own ? [own] : []);
  } catch (error) {
    console.error("Error fetching users:", error);

    return res.status(500).json({ error: "Failed to fetch users" });
  }
}

export async function updateUser(req, res) {
  try {
    const { id } = req.params;

    if (!canManageUser(req.user, id)) {
      return forbidden(res);
    }

    if (!isValidUserId(id)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    const { errors, changes } = validateUserUpdate(getBody(req));

    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join(" ") });
    }

    if (await findOtherUser(changes, id)) {
      return res.status(409).json({ error: DUPLICATE_USER_MESSAGE });
    }

    const updated = await updateUserById(id, changes);

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    // Keep the signed-in user's own session up to date with what they just saved.
    if (updated.id === req.user.id) {
      req.session.user = toSessionUser(updated);
    }

    return res.status(200).json(updated);
  } catch (error) {
    // Two requests can both pass the duplicate check. The unique indexes catch it.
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
