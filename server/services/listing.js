import ExcelJS from "exceljs";
import { pool } from "../db/index.js";
export function filters(req) {
  const status = req.query.status || "all";
  const conditions = [
    "event_id=$1",
    "($2='' OR concat_ws(' ',email,phone,details->>'first',details->>'last',details->>'company') ILIKE '%'||$2||'%')",
  ];
  if (status === "cancelled") conditions.push("cancelled");
  if (status === "checked")
    conditions.push("checked_at IS NOT NULL AND NOT cancelled");
  if (status === "registered")
    conditions.push("NOT cancelled AND checked_at IS NULL");
  return {
    where: conditions.join(" AND "),
    params: [req.params.event, String(req.query.search || "").slice(0, 200)],
  };
}
const columns = [
  "Title",
  "First name",
  "Last name",
  "Email",
  "Mobile",
  "Job title",
  "Job function",
  "Company",
  "Country",
  "Status",
  "Registered (UTC)",
  "First check-in (UTC)",
  "Consent accepted (UTC)",
  "Terms revision",
];
function cells(r) {
  const d = r.details;
  return [
    d.title,
    d.first,
    d.last,
    r.email,
    r.phone,
    d.job,
    d.function,
    d.company,
    d.country,
    r.cancelled ? "Cancelled" : r.checked_at ? "Checked in" : "Registered",
    r.created.toISOString(),
    r.checked_at?.toISOString() || "",
    r.consent.at,
    r.consent.revision,
  ];
}
export async function exportData(req, res) {
  const { where, params } = filters(req);
  const csv = req.query.format === "csv";
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query(
      "DECLARE roster NO SCROLL CURSOR FOR SELECT * FROM registrations WHERE " +
        where +
        " ORDER BY created DESC,id",
      params,
    );
    res.attachment("attendees." + (csv ? "csv" : "xlsx"));
    const workbook = csv
      ? null
      : new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res });
    const sheet = workbook?.addWorksheet("Attendees");
    async function write(row) {
      if (sheet) {
        sheet.addRow(row).commit();
        return;
      }
      const escaped = row.map((value) => {
        let v = String(value ?? "");
        if (/^\s*[=+@-]|^[\t\r\n]/.test(v)) v = "'" + v;
        return '"' + v.replaceAll('"', '""') + '"';
      });
      if (!res.write(escaped.join(",") + "\r\n"))
        await new Promise((resolve, reject) => {
          const done = () => {
            res.off("close", closed);
            resolve();
          };
          const closed = () => {
            res.off("drain", done);
            reject(Error("Download closed"));
          };
          res.once("drain", done);
          res.once("close", closed);
        });
    }
    if (csv) res.write("\uFEFF");
    await write(columns);
    while (!res.destroyed) {
      const { rows } = await client.query("FETCH 500 FROM roster");
      if (!rows.length) break;
      for (const r of rows) await write(cells(r));
    }
    await client.query("COMMIT");
    if (sheet) {
      sheet.commit();
      await workbook.commit();
    } else res.end();
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
