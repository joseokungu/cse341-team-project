import { getBody, validateUserUpdate } from "../includes/auth-validation.js";
import { destroySession, toSessionUser } from "../middleware/auth.js";
import { getRoleByName } from "../models/roles.js";
import {
  countAdmins,
  deleteUserById,
  findOtherUser,
  findUserById,
  getUsersPage as findUsersPage,
  isValidUserId,
  updateUserById,
} from "../models/users.js";
import {
  buildPagination,
  buildSort,
  parsePagination,
  parseSearchText,
  parseEnumValue,
  escapeRegex,
} from "../includes/query-params.js";

// Fields a client may sort the users list by.
const USER_SORT_FIELDS = ["username", "displayName", "email", "createdAt"];
const DUPLICATE_KEY_ERROR = 11000;
const DUPLICATE_USER_MESSAGE = "That email or username is already in use.";

// Retrieve a page of users according to the authenticated user's permissions.
export async function getAllUsers(req, res) {
  const parsed = parsePagination(req.query, {
    allowedSortFields: USER_SORT_FIELDS,
    defaultSort: "username",
  });

  if (!parsed.ok) {
    return res.status(400).json(parsed.body);
  }

  const roleFilter = parseEnumValue(
    req.query.role,
    ["customer", "admin"],
    "role",
  );

  if (!roleFilter.ok) {
    return res.status(400).json(roleFilter.body);
  }

  const searchFilter = parseSearchText(req.query.q);

  if (!searchFilter.ok) {
    return res.status(400).json(searchFilter.body);
  }

  const { page, limit, skip, sort, order } = parsed.value;
  const roleName = roleFilter.value;
  const searchText = searchFilter.value;

  try {
    // Admins see all users; customers see only their own account.
    const conditions = [];

    // Preserve the existing access restrictions.
    if (req.user.role !== "admin") {
      conditions.push({ _id: req.user.id });
    }

    // Filter by the role's MongoDB ID, resolved from its name.
    if (roleName) {
      const selectedRole = await getRoleByName(roleName);

      if (!selectedRole) {
        return res.status(400).json({
          error: `Unknown role: ${roleName}`,
          field: "role",
        });
      }

      conditions.push({ role: selectedRole._id });
    }

    // Search display name, username, and email.
    if (searchText) {
      const escapedSearch = escapeRegex(searchText);

      conditions.push({
        $or: [
          { displayName: { $regex: escapedSearch, $options: "i" } },
          { username: { $regex: escapedSearch, $options: "i" } },
          { email: { $regex: escapedSearch, $options: "i" } },
        ],
      });
    }

    const filter = conditions.length > 0 ? { $and: conditions } : {};

    const { items, totalItems } = await findUsersPage({
      filter,
      sort: buildSort(sort, order, "_id"),
      skip,
      limit,
    });

    return res.status(200).json({
      data: items,
      pagination: buildPagination({ page, limit, totalItems }),
      query: {
        sort,
        order,
        ...(roleName ? { role: roleName } : {}),
        ...(searchText ? { q: searchText } : {}),
      },
    });
  } catch (error) {
    console.error("Error fetching users:", error);

    return res.status(500).json({
      error: "Failed to fetch users",
    });
  }
}

const canManageUser = (currentUser, id) => {
  return currentUser.role === "admin" || currentUser.id === id;
};

const forbidden = (res) => {
  return res.status(403).json({ error: "You can only change your own account." });
};

export async function updateUser(req, res) {
  try {
    const { id } = req.params;

    if (!canManageUser(req.user, id)) {
      return forbidden(res);
    }

    if (!isValidUserId(id)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    const { errors, changes, roleName } = validateUserUpdate(getBody(req), {
      allowRole: req.user.role === "admin",
    });

    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join(" ") });
    }

    if (roleName !== undefined) {
      const target = await findUserById(id);

      if (!target) {
        return res.status(404).json({ error: "User not found" });
      }

      if (target.role === "admin" && roleName !== "admin" && (await countAdmins()) <= 1) {
        return res.status(409).json({ error: "The last admin account cannot be demoted." });
      }

      const newRole = await getRoleByName(roleName);

      if (!newRole) {
        return res.status(400).json({ error: "Role must be customer or admin." });
      }

      changes.role = newRole._id;
    }

    if (await findOtherUser(changes, id)) {
      return res.status(409).json({ error: DUPLICATE_USER_MESSAGE });
    }

    const updated = await updateUserById(id, changes);

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    if (updated.id === req.user.id) {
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

    if (target.role === "admin" && (await countAdmins()) <= 1) {
      return res.status(409).json({ error: "The last admin account cannot be deleted." });
    }

    await deleteUserById(id);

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

export function userAdminPage(req, res) {
  return res.render("user-admin", {
    title: req.user.role === "admin" ? "User Administration" : "My Account",
  });
}

// Display the users administration page.
export function usersAdminPage(req, res) {
  return res.render("users", {
    title: "Users Administration",
  });
}