import { connectToDb, closeDb } from "./src/db/connect.js";
import { User, Role } from "./src/models/users.js";

try {
  await connectToDb();

  const email = "admin@gmail.com";

  const adminRole = await Role.findOne({ name: "admin" });
  if (!adminRole) {
    throw new Error("Le rôle admin est introuvable.");
  }

  const account = await User.findOne({ email });
  if (!account) {
    throw new Error("Le compte admin@gmail.com est introuvable.");
  }

  account.role = adminRole._id;
  await account.save();

  const verified = await User.findOne({ email })
    .populate("role")
    .select("email username role");

  console.log("Compte mis à jour avec succès :");
  console.log({
    email: verified.email,
    username: verified.username,
    role: verified.role.name,
  });
} catch (error) {
  console.error("Erreur :", error.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
