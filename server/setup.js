import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pool, query } from "./db/index.js";
import { emailOf, passwordHash, requireThat } from "./services/common.js";
try {
  const email = emailOf(process.env.ADMIN_EMAIL);
  requireThat(
    process.env.ADMIN_PASSWORD?.length >= 12,
    "Set ADMIN_PASSWORD to at least 12 characters.",
  );
  await query(
    await readFile(new URL("./db/schema.sql", import.meta.url), "utf8"),
  );
  await query(
    await readFile(new URL("./db/migration.sql", import.meta.url), "utf8"),
  );
  await query(
    "INSERT INTO staff(id,email,password_hash,role) VALUES($1,$2,$3,'admin') ON CONFLICT(email) DO NOTHING",
    [randomUUID(), email, await passwordHash(process.env.ADMIN_PASSWORD)],
  );
  console.log("Database and admin account ready.");
} finally {
  await pool.end();
}
