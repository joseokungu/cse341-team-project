
import { getUsersPage as findUsersPage } from "../models/users.js";
import {
  buildPagination,
  buildSort,
  parsePagination,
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

  const { page, limit, skip, sort, order } = parsed.value;

  try {
    // Admins see all users; customers see only their own account.
    const filter =
      req.user.role === "admin"
        ? {}
        : { _id: req.user.id };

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