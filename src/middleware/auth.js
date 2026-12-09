// Route protection for pages and the JSON API.
//
// The session holds the signed-in user (including the role), but a session can
// outlive the account: an admin could delete a user, or demote an admin, while that
// person's cookie is still valid. So these guards look the user up in the database
// on every protected request. That makes a deleted account lose access immediately,
// and a role change take effect on the next request.
import { findUserById } from "../models/users.js";

export const destroySession = (req) => {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
};

// The user in the shape the session stores.
export const toSessionUser = (user) => {
  return {
    id: user.id,
    name: user.displayName,
    username: user.username,
    email: user.email,
    role: user.role,
  };
};

// Returns the current user from the database, or null when nobody is signed in or
// the account no longer exists (in which case the stale session is ended).
async function loadCurrentUser(req, res) {
  const sessionUser = req.session?.user;

  if (!sessionUser) {
    if (!req.session?.userId) {
      return null;
    }

    const legacyUser = { id: req.session.userId, role: req.session.role };
    req.user = legacyUser;
    res.locals.user = legacyUser;

    return legacyUser;
  }

  const current = await findUserById(sessionUser.id);

  if (!current) {
    await destroySession(req);
    res.clearCookie("connect.sid");
    req.user = null;
    res.locals.user = null;

    return null;
  }

  // Keep the session and the templates in step with the database.
  const fresh = toSessionUser(current);
  req.session.user = fresh;
  req.user = fresh;
  res.locals.user = fresh;

  return fresh;
}

// For pages: visitors who are not signed in are sent to the login page.
export async function requireLogin(req, res, next) {
  try {
    if (!(await loadCurrentUser(req, res))) {
      return res.redirect("/login");
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

// For pages, after requireLogin: only admins may continue.
export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    const error = new Error("You need an administrator account to view this page.");
    error.status = 403;

    return next(error);
  }

  return next();
}

// For the JSON API: a missing or ended session gets a 401 response, not a redirect.
export async function requireLoginApi(req, res, next) {
  try {
    if (!(await loadCurrentUser(req, res))) {
      return res.status(401).json({ error: "Authentication required" });
    }

    return next();
  } catch (error) {
    console.error("Error checking the signed-in user:", error);

    return res.status(500).json({ error: "Failed to check authentication" });
  }
}

export function requireApiLogin() {
  return requireLoginApi;
}

export function requirePageLogin() {
  return async (req, res, next) => {
    try {
      if (!(await loadCurrentUser(req, res))) {
        return res.redirect("/login");
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireApiRole(roleName) {
  return async (req, res, next) => {
    await requireLoginApi(req, res, (error) => {
      if (error) {
        return next(error);
      }

      if (req.user.role !== roleName) {
        return res.status(403).json({ error: "Forbidden" });
      }

      return next();
    });
  };
}

export function requirePageRole(roleName) {
  return async (req, res, next) => {
    try {
      if (!(await loadCurrentUser(req, res))) {
        return res.redirect("/login");
      }

      if (req.user.role !== roleName) {
        return res.status(403).render("errors/403", { title: "Forbidden" });
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}
