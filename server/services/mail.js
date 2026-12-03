import nodemailer from "nodemailer";
import { query, transaction } from "../db/index.js";
import { renderPass } from "./pdf.js";
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === "true",
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
    : undefined,
  connectionTimeout: 8000,
  socketTimeout: 20000,
});
export const sendCode = (email, code, name) =>
  transport.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: "Verify your email for " + name,
    text: "Your verification code is " + code + ". It expires in 10 minutes.",
  });
export async function deliverOne() {
  // A short lease lets another worker retry after a process crash.
  const job = await transaction(
    async (db) =>
      (
        await db.query(`UPDATE mail_jobs SET available=now()+ interval '5 minutes',attempts=attempts+1
 WHERE id=(SELECT id FROM mail_jobs WHERE available<=now() AND attempts<8 ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)
      ).rows[0],
  );
  if (!job) return false;
  try {
    const {
      rows: [r],
    } = await query(
      "SELECT r.*,e.config FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.id=$1",
      [job.registration_id],
    );
    if (r && !r.cancelled) {
      const file = await renderPass({ id: r.event_id, config: r.config }, r);
      await transport.sendMail({
        from: process.env.MAIL_FROM,
        to: r.email,
        subject: "Your pass for " + r.config.name,
        text:
          "Your event pass is attached. Download another copy anytime: " +
          process.env.PUBLIC_URL +
          "/api/pass/" +
          r.download,
        attachments: [{ filename: "event-pass.pdf", content: file }],
      });
    }
    await query("DELETE FROM mail_jobs WHERE id=$1", [job.id]);
  } catch (error) {
    await query(
      "UPDATE mail_jobs SET available=now()+make_interval(secs=>$2),last_error=$3 WHERE id=$1",
      [
        job.id,
        Math.min(3600, 15 * 2 ** job.attempts),
        String(error.code || "Delivery failed"),
      ],
    );
  }
  return true;
}
export async function runWorker(signal) {
  while (!signal.aborted) {
    try {
      if (await deliverOne()) continue;
    } catch (e) {
      console.error("Mail worker", e.message);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
