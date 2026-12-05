import {
  getUsersPage as findUsersPage,
  getUserById as findUserById,
  updateUserById,
  deleteUserById,
} from "../models/users.js";

import mongoose from "mongoose";
import { getRoleByName } from "../models/roles.js";
import { validateUserUpdate } from "../includes/user-validation.js";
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

// Display the users administration page.
export function usersAdminPage(req, res) {
  return res.render("users", {
    title: "Users Administration",
  });
}

// Retrieve one user by ID according to the authenticated user's permissions.
export async function getUserById(req, res) {
  const { id } = req.params;

  // Reject malformed MongoDB ObjectIds before querying the database.
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      error: "Invalid user ID",
    });
  }

  // Customers can only retrieve their own account.
  // Check this before querying to avoid revealing whether another ID exists.
  if (req.user.role !== "admin" && req.user.id !== id) {
    return res.status(403).json({
      error: "Forbidden",
    });
  }

  try {
    const foundUser = await findUserById(id);

    if (!foundUser) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    return res.status(200).json(foundUser);
  } catch (error) {
    console.error("Error fetching user:", error);

    return res.status(500).json({
      error: "Failed to fetch user",
    });
  }
}

const DUPLICATE_KEY_ERROR = 11000;

// Update a user according to the authenticated user's permissions.
export async function updateUser(req, res) {
  const { id } = req.params;
  const isAdmin = req.user.role === "admin";

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      error: "Invalid user ID",
    });
  }

  // Customers can only update their own account.
  if (
    !isAdmin &&
    !new mongoose.Types.ObjectId(req.user.id).equals(id)
  ) {
    return res.status(403).json({
      error: "Forbidden",
    });
  }

  const { errors, values } = validateUserUpdate(req.body, isAdmin);

  if (errors.length > 0) {
    return res.status(400).json({
      error: "Invalid user data",
      details: errors,
    });
  }

  try {
    // Resolve the role name to its MongoDB reference.
    if (values.role) {
      const selectedRole = await getRoleByName(values.role);

      if (!selectedRole) {
        return res.status(400).json({
          error: `Unknown role: ${values.role}`,
          field: "role",
        });
      }

      values.role = selectedRole._id;
    }

    const updatedUser = await updateUserById(id, values);

    if (!updatedUser) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    // Keep the current session synchronized after updating its own account.
    if (
      new mongoose.Types.ObjectId(req.user.id).equals(id) &&
      req.session?.user
    ) {
      req.session.user.name = updatedUser.displayName;
      req.session.user.username = updatedUser.username;
      req.session.user.email = updatedUser.email;
      req.session.user.role = updatedUser.role?.name ?? "customer";
    }

    return res.status(200).json(updatedUser);
  } catch (error) {
    if (error.code === DUPLICATE_KEY_ERROR) {
      return res.status(409).json({
        error: "An account with that email or username already exists.",
      });
    }

    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        error: "Invalid user data",
      });
    }

    console.error("Error updating user:", error);

    return res.status(500).json({
      error: "Failed to update user",
    });
  }
}

// Delete a user. Only administrators are allowed.
export async function deleteUser(req, res) {
  const { id } = req.params;

  if (req.user.role !== "admin") {
    return res.status(403).json({
      error: "Forbidden",
    });
  }

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({
      error: "Invalid user ID",
    });
  }

  try {
    const deletedUser = await deleteUserById(id);

    if (!deletedUser) {
      return res.status(404).json({
        error: "User not found",
      });
    }

    return res.status(204).send();
  } catch (error) {
    console.error("Error deleting user:", error);

    return res.status(500).json({
      error: "Failed to delete user",
    });
  }
}
