
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

const asText = (value) => {
  return typeof value === "string" ? value : "";
};

const ALLOWED_FIELDS = [
  "displayName",
  "username",
  "email",
  "password",
  "role",
];

// Validate a partial user update.
export function validateUserUpdate(body, isAdmin = false) {
  const errors = [];
  const values = {};

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      errors: ["Request body must be an object."],
      values,
    };
  }

  const submittedFields = Object.keys(body);

  if (submittedFields.length === 0) {
    errors.push("At least one field must be provided.");
  }

  for (const field of submittedFields) {
    if (!ALLOWED_FIELDS.includes(field)) {
      errors.push(`Field "${field}" is not allowed.`);
    }
  }

  if (!isAdmin && Object.hasOwn(body, "role")) {
    errors.push("Only administrators can change a user's role.");
  }

  if (Object.hasOwn(body, "displayName")) {
    const displayName = asText(body.displayName).trim();

    if (displayName.length < 1 || displayName.length > 100) {
      errors.push("Display name must be 1 to 100 characters.");
    } else {
      values.displayName = displayName;
    }
  }

  if (Object.hasOwn(body, "username")) {
    const username = asText(body.username).trim().toLowerCase();

    if (!USERNAME_PATTERN.test(username)) {
      errors.push(
        "Username must be 3 to 30 characters: lowercase letters, digits, and underscores."
      );
    } else {
      values.username = username;
    }
  }

  if (Object.hasOwn(body, "email")) {
    const email = asText(body.email).trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      errors.push("Enter a valid email address.");
    } else {
      values.email = email;
    }
  }

  if (Object.hasOwn(body, "password")) {
    const password = asText(body.password);

    if (password.length < MIN_PASSWORD_LENGTH) {
      errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    } else if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
      errors.push(`Password must be at most ${MAX_PASSWORD_BYTES} bytes.`);
    } else {
      values.password = password;
    }
  }

  if (Object.hasOwn(body, "role")) {
    const role = asText(body.role).trim().toLowerCase();

    if (!["customer", "admin"].includes(role)) {
      errors.push('Role must be either "customer" or "admin".');
    } else if (isAdmin) {
      values.role = role;
    }
  }

  return { errors, values };
}
