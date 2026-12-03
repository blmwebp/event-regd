import { timingSafeEqual } from "node:crypto";
import { query } from "../../server/db/index.js";
import { deliverOne } from "../../server/services/mail.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return res.sendStatus(405);
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: "Cron is not configured." });

  const provided = req.headers.authorization || "";
  const expected = `Bearer ${secret}`;
  const authorized =
    Buffer.byteLength(provided) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!authorized) return res.sendStatus(401);

  await query("DELETE FROM challenges WHERE expires<now()");
  await query("DELETE FROM sessions WHERE expires<now()");
  const processed = (await deliverOne()) ? 1 : 0;
  return res.json({ processed });
}
