import express from "express";
import { rateLimit } from "express-rate-limit";
import { query } from "../db/index.js";
import {
  emailOf,
  passwordMatches,
  token,
  hash,
  requireThat,
  string,
} from "../services/common.js";
export const auth = express.Router();
const cookie = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.PUBLIC_URL?.startsWith("https://"),
  path: "/",
};
function session(req) {
  return /(?:^|; )desk=([a-f0-9]{64})(?:;|$)/.exec(
    req.headers.cookie || "",
  )?.[1];
}
auth.post(
  "/login",
  rateLimit({ windowMs: 900000, limit: 30 }),
  async (req, res) => {
    const {
      rows: [user],
    } = await query("SELECT * FROM staff WHERE active AND email=$1", [
      emailOf(req.body.email),
    ]);
    const password = string(req.body.password, 256);
    requireThat(
      user && (await passwordMatches(password, user.password_hash)),
      "Invalid login.",
      401,
    );
    const raw = token();
    await query(
      "INSERT INTO sessions VALUES($1,$2,now()+interval '12 hours')",
      [hash(raw), user.id],
    );
    res
      .cookie("desk", raw, { ...cookie, maxAge: 43200000 })
      .json({ role: user.role });
  },
);
auth.post("/logout", async (req, res) => {
  if (session(req))
    await query("DELETE FROM sessions WHERE token=$1", [hash(session(req))]);
  res.clearCookie("desk", cookie).sendStatus(204);
});
export async function staff(req, res, next) {
  const raw = session(req);
  requireThat(raw, "Sign in to continue.", 401);
  const {
    rows: [user],
  } = await query(
    "SELECT s.id,s.email,s.role FROM sessions t JOIN staff s ON s.id=t.staff_id WHERE t.token=$1 AND t.expires>now() AND s.active",
    [hash(raw)],
  );
  requireThat(user, "Session expired.", 401);
  req.staff = user;
  next();
}
export function admin(req, res, next) {
  requireThat(req.staff.role === "admin", "Admin access required.", 403);
  next();
}
auth.get("/me", staff, (req, res) => res.json(req.staff));
