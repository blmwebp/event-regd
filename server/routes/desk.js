import express from "express";
import { query, transaction } from "../db/index.js";
import { staff } from "./auth.js";
import { requireThat } from "../services/common.js";
import { renderPass } from "../services/pdf.js";
export const desk = express.Router();
desk.use(staff);
desk.get("/events", async (req, res) => {
  const { rows } = await query(
    "SELECT e.id,e.slug,e.config->>'name' AS name,e.config->>'zone' AS zone FROM events e WHERE $1='admin' OR EXISTS(SELECT 1 FROM assignments WHERE event_id=e.id AND staff_id=$2) ORDER BY name",
    [req.staff.role, req.staff.id],
  );
  res.json(rows);
});
desk.use("/events/:event", async (req, res, next) => {
  const {
    rows: [e],
  } = await query(
    "SELECT * FROM events WHERE id=$1 AND ($2='admin' OR EXISTS(SELECT 1 FROM assignments WHERE event_id=$1 AND staff_id=$3))",
    [req.params.event, req.staff.role, req.staff.id],
  );
  requireThat(e, "Event access denied.", 403);
  req.event = e;
  next();
});
desk.post("/events/:event/scan", async (req, res) => {
  const result = await transaction(async (db) => {
    const {
      rows: [r],
    } = await db.query(
      "SELECT id,details,checked_at,cancelled FROM registrations WHERE event_id=$1 AND qr=$2 FOR UPDATE",
      [req.event.id, req.body.qr],
    );
    requireThat(
      r && !r.cancelled,
      r?.cancelled ? "Pass cancelled." : "Unknown pass for this event.",
      404,
    );
    const repeat = Boolean(r.checked_at);
    if (!repeat)
      r.checked_at = (
        await db.query(
          "UPDATE registrations SET checked_at=now() WHERE id=$1 RETURNING checked_at",
          [r.id],
        )
      ).rows[0].checked_at;
    await db.query(
      "INSERT INTO activity(registration_id,actor,action) VALUES($1,$2,$3)",
      [r.id, req.staff.id, repeat ? "Repeat scan" : "Checked in"],
    );
    return { ...r, repeat };
  });
  res.json(result);
});
desk.get("/events/:event/:id/history", async (req, res) => {
  const { rows } = await query(
    "SELECT a.action,a.at,s.email AS actor FROM activity a JOIN registrations r ON r.id=a.registration_id LEFT JOIN staff s ON s.id=a.actor WHERE r.event_id=$1 AND r.id=$2 AND r.checked_at IS NOT NULL ORDER BY a.id DESC",
    [req.event.id, req.params.id],
  );
  res.json(rows);
});
desk.post("/events/:event/:id/print", async (req, res) => {
  const {
    rows: [r],
  } = await query(
    "SELECT * FROM registrations WHERE id=$1 AND event_id=$2 AND checked_at IS NOT NULL AND NOT cancelled",
    [req.params.id, req.event.id],
  );
  requireThat(r, "Badge unavailable.", 404);
  const bytes = await renderPass(req.event, r, true);
  await query(
    "INSERT INTO activity(registration_id,actor,action) VALUES($1,$2,'Badge print requested')",
    [r.id, req.staff.id],
  );
  res.type("pdf").send(bytes);
});
