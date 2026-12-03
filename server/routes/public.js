import express from "express";
import {
  randomInt,
  randomUUID,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { query, transaction } from "../db/index.js";
import {
  attendee,
  emailOf,
  hash,
  requireThat,
  token,
} from "../services/common.js";
import { renderPass } from "../services/pdf.js";
import { sendCode } from "../services/mail.js";
import { asset } from "../services/pdf.js";
export const publicRoutes = express.Router();
const otpHash = (id, code) =>
  createHmac("sha256", process.env.APP_SECRET)
    .update(id + ":" + code)
    .digest("hex");
publicRoutes.get("/pass/:download", async (req, res) => {
  const {
    rows: [r],
  } = await query(
    "SELECT r.*,e.config FROM registrations r JOIN events e ON e.id=r.event_id WHERE download=$1 AND NOT cancelled",
    [req.params.download],
  );
  requireThat(r, "Pass unavailable.", 404);
  res
    .attachment("event-pass.pdf")
    .send(await renderPass({ id: r.event_id, config: r.config }, r));
});
publicRoutes.use("/events/:slug", async (req, res, next) => {
  const {
    rows: [e],
  } = await query("SELECT * FROM events WHERE slug=$1", [req.params.slug]);
  requireThat(
    e && e.config.status === "open",
    "Registration is closed or unavailable.",
    404,
  );
  req.event = e;
  next();
});
publicRoutes.get("/events/:slug", (req, res) => res.json(req.event));
publicRoutes.get("/events/:slug/branding/:kind", async (req, res) => {
  const kind = req.params.kind;
  requireThat(
    ["header", "footer"].includes(kind),
    "Invalid branding kind.",
    400,
  );
  const { rows } = await query(
    "SELECT bytes FROM assets WHERE event_id=$1 AND kind=$2 ORDER BY id DESC LIMIT 1",
    [req.event.id, kind],
  );
  if (!rows.length) return res.sendStatus(404);
  const asset = rows[0];
  // Detect image type from bytes
  const isPng = asset.bytes[0] === 0x89 && asset.bytes[1] === 0x50;
  const isJpeg = asset.bytes[0] === 0xff && asset.bytes[1] === 0xd8;
  if (isPng) res.type("image/png");
  else if (isJpeg) res.type("image/jpeg");
  else res.type("image/png");
  res.send(asset.bytes);
});
publicRoutes.post(
  "/events/:slug/code",
  rateLimit({ limit: 600, windowMs: 600000 }),
  async (req, res) => {
    const email = emailOf(req.body.email),
      id = randomUUID(),
      code = String(randomInt(100000, 1000000));
    await transaction(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
      const recent = await db.query(
        "SELECT 1 FROM challenges WHERE email=$1 AND event_id=$2 AND created>now()-interval '1 minute'",
        [email, req.event.id],
      );
      requireThat(
        !recent.rowCount,
        "Please wait a minute before requesting another code.",
        429,
      );
      await db.query(
        "INSERT INTO challenges(id,event_id,email,digest,expires) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",
        [id, req.event.id, email, otpHash(id, code)],
      );
    });
    try {
      await sendCode(email, code, req.event.config.name);
    } catch {
      await query("DELETE FROM challenges WHERE id=$1", [id]);
      throw Object.assign(Error("Email delivery failed. Please try again."), {
        status: 503,
      });
    }
    res.json({ id });
  },
);
publicRoutes.post(
  "/events/:slug/verify",
  rateLimit({ limit: 1800, windowMs: 600000 }),
  async (req, res) => {
    const { id, code } = req.body;
    requireThat(/^\d{6}$/.test(code), "Enter the six-digit code.");
    const proof = await transaction(async (db) => {
      const {
        rows: [c],
      } = await db.query(
        "SELECT * FROM challenges WHERE id=$1 AND event_id=$2 AND expires>now() AND attempts<6 AND verified IS NULL FOR UPDATE",
        [id, req.event.id],
      );
      if (!c) return null;
      await db.query("UPDATE challenges SET attempts=attempts+1 WHERE id=$1", [
        id,
      ]);
      if (
        !timingSafeEqual(Buffer.from(c.digest), Buffer.from(otpHash(id, code)))
      )
        return null;
      const raw = token();
      await db.query(
        "UPDATE challenges SET verified=$2,expires=now()+interval '30 minutes' WHERE id=$1",
        [id, hash(raw)],
      );
      return raw;
    });
    requireThat(proof, "Code is incorrect or expired.");
    res.json({ proof });
  },
);
publicRoutes.post("/events/:slug/register", async (req, res) => {
  const b = req.body;
  requireThat(
    typeof b.proof === "string" && b.proof.length === 64,
    "Verify your email first.",
  );
  const outcome = await transaction(async (db) => {
    const {
      rows: [e],
    } = await db.query("SELECT * FROM events WHERE id=$1 FOR SHARE", [
      req.event.id,
    ]);
    requireThat(
      e.config.status === "open" && e.revision === b.revision,
      "Event settings changed. Reload the form.",
      409,
    );
    const a = attendee(b, e.config);
    requireThat(b.accepted === true, "Accept the event terms.");
    const proof = await db.query(
      "SELECT id FROM challenges WHERE id=$1 AND verified=$2 AND email=$3 AND event_id=$4 AND expires>now() FOR UPDATE",
      [b.challenge, hash(b.proof), a.email, e.id],
    );
    requireThat(proof.rowCount, "Verify this email before submitting.", 403);
    const {
      rows: [created],
    } = await db.query(
      `INSERT INTO registrations(id,event_id,email,phone,details,consent,qr,download)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING *`,
      [
        randomUUID(),
        e.id,
        a.email,
        a.phone,
        a.details,
        { terms: e.config.terms, revision: e.revision, at: new Date() },
        randomUUID(),
        randomUUID(),
      ],
    );
    if (created) {
      await db.query("INSERT INTO mail_jobs(registration_id) VALUES($1)", [
        created.id,
      ]);
      await db.query(
        "INSERT INTO activity(registration_id,action) VALUES($1,'Registered')",
        [created.id],
      );
      return { duplicate: false, download: created.download };
    }
    const { rows } = await db.query(
      "SELECT * FROM registrations WHERE event_id=$1 AND (email=$2 OR phone=$3)",
      [e.id, a.email, a.phone],
    );
    const r = rows[0];
    requireThat(
      rows.length === 1 && r.email === a.email,
      "This mobile number is already registered. Contact the event desk.",
      409,
    );
    requireThat(
      !r.cancelled,
      "Registration cancelled. Contact the event desk.",
      409,
    );
    return { duplicate: true, download: r.download };
  });
  res.status(outcome.duplicate ? 200 : 201).json(outcome);
});
