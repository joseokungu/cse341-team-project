import mongoose from "mongoose";
import { connectToDb, closeDb } from "./src/db/connect.js";
import { User, Role } from "./src/models/users.js";

try {
  await connectToDb();

  const account = await User.findOne({ email: "admin@gmail.com" })
    .populate("role")
    .select("displayName username email role");

  const roles = await Role.find({}, "name").lean();

  console.log("Rôles disponibles :", roles.map((r) => r.name));
  console.log("Compte administrateur :", account
    ? {
        email: account.email,
        username: account.username,
        role: account.role?.name,
      }
    : "Compte introuvable");

} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
