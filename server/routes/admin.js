import express from "express";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { query, transaction } from "../db/index.js";
import { admin, staff } from "./auth.js";
import {
  attendee,
  emailOf,
  passwordHash,
  requireThat,
  string,
  validConfig,
} from "../services/common.js";
import { filters, exportData } from "../services/listing.js";
import { renderPass } from "../services/pdf.js";
import { validateImage } from "../services/images.js";
export const management = express.Router();
management.use(staff, admin);
management.get("/events", async (req, res) =>
  res.json((await query("SELECT * FROM events ORDER BY config->>'name'")).rows),
);
management.post("/events", async (req, res) => {
  const slug = string(req.body.slug, 100);
  requireThat(
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug),
    "Use a lowercase URL slug.",
  );
  const config = validConfig(req.body.config);
  requireThat(
    !config.art && !config.maps.length,
    "Save the event before uploading artwork.",
  );
  res
    .status(201)
    .json(
      (
        await query(
          "INSERT INTO events(id,slug,config) VALUES($1,$2,$3) RETURNING *",
          [randomUUID(), slug, config],
        )
      ).rows[0],
    );
});
management.put("/events/:event", async (req, res) => {
  const c = validConfig(req.body.config),
    ids = [c.art, c.header, c.footer, ...c.maps].filter(Boolean);
  if (ids.length) {
    const { rows } = await query(
      "SELECT id,kind FROM assets WHERE event_id=$1 AND id=ANY($2::uuid[])",
      [req.params.event, ids],
    );
    const getKind = (id) => {
      if (id === c.art) return "art";
      if (id === c.header) return "header";
      if (id === c.footer) return "footer";
      return "map";
    };
    requireThat(
      ids.every((id) =>
        rows.some((a) => a.id === id && a.kind === getKind(id)),
      ),
      "Select assets belonging to this event.",
    );
  }
  const {
    rows: [e],
  } = await query(
    "UPDATE events SET config=$2,revision=revision+1 WHERE id=$1 AND revision=$3 RETURNING *",
    [req.params.event, c, req.body.revision],
  );
  requireThat(e, "Settings changed. Refresh before saving.", 409);
  res.json(e);
});
management.post(
  "/events/:event/assets/:kind",
  express.raw({ type: "application/pdf", limit: "12mb" }),
  async (req, res) => {
    const kind = req.params.kind;
    requireThat(
      ["art", "map"].includes(kind) && Buffer.isBuffer(req.body),
      "Upload a PDF.",
    );
    let doc;
    try {
      doc = await PDFDocument.load(req.body);
    } catch {
      requireThat(false, "Upload a readable, unencrypted PDF.");
    }
    requireThat(
      doc.getPageCount() >= 1 &&
        doc.getPageCount() <= (kind === "art" ? 1 : 12),
      "Use one page for artwork or up to twelve pages per map.",
    );
    const id = randomUUID();
    await query("INSERT INTO assets VALUES($1,$2,$3,$4)", [
      id,
      req.params.event,
      kind,
      req.body,
    ]);
    res.json({ id });
  },
);
management.post(
  "/events/:event/branding/:kind",
  express.raw({ type: ["image/jpeg", "image/png", "image/jpg"], limit: "5mb" }),
  async (req, res) => {
    const kind = req.params.kind;
    requireThat(
      ["header", "footer"].includes(kind) && Buffer.isBuffer(req.body),
      "Upload a PNG or JPEG image.",
    );
    await validateImage(req.body, kind === "header" ? "Header image" : "Footer image");
    const id = randomUUID();
    await query("INSERT INTO assets VALUES($1,$2,$3,$4)", [
      id,
      req.params.event,
      kind,
      req.body,
    ]);
    res.json({ id });
  },
);
management.get("/events/:event/preview", async (req, res) => {
  const {
    rows: [e],
  } = await query("SELECT * FROM events WHERE id=$1", [req.params.event]);
  requireThat(e, "Event missing.", 404);
  res
    .type("pdf")
    .send(
      await renderPass(e, {
        qr: randomUUID(),
        details: {
          first: "Asha",
          last: "Sharma",
          company: "Example Industries",
          job: "Operations Manager",
        },
      }),
    );
});
management.get("/events/:event/attendees", async (req, res) => {
  const { where, params } = filters(req);
  const page = Math.max(0, Math.min(1000000, parseInt(req.query.page) || 0));
  const [list, totals, count] = await Promise.all([
    query(
      "SELECT id,download,details,email,phone,cancelled,checked_at,created FROM registrations WHERE " +
        where +
        " ORDER BY created DESC,id LIMIT 30 OFFSET $3",
      [...params, page * 30],
    ),
    query(
      "SELECT count(*) AS total,count(*) FILTER(WHERE checked_at IS NOT NULL AND NOT cancelled) AS checked,count(*) FILTER(WHERE cancelled) AS cancelled FROM registrations WHERE event_id=$1",
      [params[0]],
    ),
    query("SELECT count(*) FROM registrations WHERE " + where, params),
  ]);
  res.json({
    rows: list.rows,
    totals: totals.rows[0],
    count: Number(count.rows[0].count),
  });
});
management.get("/events/:event/export", exportData);
management.post("/events/:event/attendees/:id/:action", async (req, res) => {
  const { event, id, action } = req.params;
  await transaction(async (db) => {
    const {
      rows: [r],
    } = await db.query(
      "SELECT r.*,e.config FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.id=$1 AND r.event_id=$2 FOR UPDATE OF r",
      [id, event],
    );
    requireThat(r, "Registration missing.", 404);
    if (action === "edit") {
      const a = attendee(req.body, r.config, { editing: true });
      await db.query(
        "UPDATE registrations SET details=$2,email=$3,phone=$4,download=CASE WHEN email<>$3 THEN $5 ELSE download END WHERE id=$1",
        [id, a.details, a.email, a.phone, randomUUID()],
      );
    } else if (action === "cancel") {
      await db.query("UPDATE registrations SET cancelled=true WHERE id=$1", [
        id,
      ]);
    } else if (action === "reissue") {
      requireThat(!r.cancelled, "Registration is cancelled.");
      await db.query("INSERT INTO mail_jobs(registration_id) VALUES($1)", [id]);
    } else requireThat(false, "Unknown action.");
    await db.query(
      "INSERT INTO activity(registration_id,actor,action) VALUES($1,$2,$3)",
      [
        id,
        req.staff.id,
        {
          edit: "Registration edited",
          cancel: "Registration cancelled",
          reissue: "Pass email queued",
        }[action],
      ],
    );
  });
  res.sendStatus(204);
});
management.get("/validators", async (req, res) =>
  res.json(
    (
      await query(
        "SELECT s.id,s.email,s.active,ARRAY(SELECT event_id FROM assignments WHERE staff_id=s.id) AS events FROM staff s WHERE role='validator' ORDER BY email",
      )
    ).rows,
  ),
);
management.post("/validators", async (req, res) => {
  const b = req.body,
    id = b.id || randomUUID(),
    email = emailOf(b.email);
  const pw = b.password ? string(b.password, 256) : null;
  requireThat(
    (b.id && !pw) || pw?.length >= 12,
    "Set a password of at least 12 characters.",
  );
  const digest = pw ? await passwordHash(pw) : null;
  requireThat(
    Array.isArray(b.events) && typeof b.active === "boolean",
    "Invalid validator settings.",
  );
  await transaction(async (db) => {
    if (b.id) {
      const result = await db.query(
        "UPDATE staff SET email=$2,active=$3,password_hash=coalesce($4,password_hash) WHERE id=$1 AND role='validator'",
        [id, email, b.active, digest],
      );
      requireThat(result.rowCount, "Validator missing.", 404);
      await db.query("DELETE FROM sessions WHERE staff_id=$1", [id]);
    } else
      await db.query("INSERT INTO staff VALUES($1,$2,$3,'validator',$4)", [
        id,
        email,
        digest,
        b.active,
      ]);
    await db.query("DELETE FROM assignments WHERE staff_id=$1", [id]);
    for (const event of new Set(b.events))
      await db.query("INSERT INTO assignments VALUES($1,$2)", [id, event]);
  });
  res.json({ id });
});
