import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { get as httpGet } from "node:http";
import net from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import { SMTPServer } from "smtp-server";
import { PDFDocument } from "pdf-lib";
import ExcelJS from "exceljs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function freePort() {
  const s = net.createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}
test(
  "registration, duplicate recovery, delivery, attendance and admin operations",
  { timeout: 100000 },
  async (t) => {
    const cleanups = [];
    t.after(async () => {
      for (const clean of cleanups.reverse()) await clean();
    });
    const dir = await mkdtemp(join(tmpdir(), "event-desk-")),
      port = await freePort(),
      http = await freePort();
    const db = new EmbeddedPostgres({
      databaseDir: join(dir, "db"),
      user: "postgres",
      password: "test-only",
      port,
      persistent: false,
      autoRehydrateSymlinks: true,
      postgresFlags: ["-c", "unix_socket_directories="],
      onLog: () => {},
      onError: console.error,
    });
    await db.initialise();
    await db.start();
    cleanups.push(async () => {
      await db.stop();
      await rm(dir, { recursive: true, force: true });
    });
    const messages = [];
    const smtp = new SMTPServer({
      authOptional: true,
      disabledCommands: ["STARTTLS"],
      onData(stream, session, done) {
        let body = "";
        stream.on("data", (x) => (body += x));
        stream.on("end", () => {
          messages.push(body);
          done();
        });
      },
    });
    await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
    cleanups.push(() => new Promise((r) => smtp.close(r)));
    const base = "http://127.0.0.1:" + http;
    const env = {
      ...process.env,
      DATABASE_URL:
        "postgres://postgres:test-only@127.0.0.1:" + port + "/postgres",
      PORT: http,
      HOST: "127.0.0.1",
      PUBLIC_URL: "https://event.example.test",
      TRUST_PROXY_HOPS: "1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: smtp.server.address().port,
      SMTP_USER: "",
      SMTP_SECURE: "false",
      MAIL_FROM: "desk@example.test",
      APP_SECRET: randomUUID(),
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_PASSWORD: randomUUID(),
    };
    execFileSync(process.execPath, ["server/setup.js"], { env });
    const app = spawn(process.execPath, ["server/index.js"], {
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    await Promise.race([
      once(app.stdout, "data"),
      once(app, "exit").then(() => {
        throw Error("App exited during startup");
      }),
    ]);
    cleanups.push(async () => {
      if (app.exitCode === null) {
        const done = once(app, "exit");
        app.kill();
        await done;
      }
    });
    async function request(
      path,
      { method = "GET", body, cookie, expected = 200 } = {},
    ) {
      const r = await fetch(base + "/api" + path, {
        method,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
          "X-Forwarded-Proto": "https",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(
        r.status,
        expected,
        r.status === expected ? "" : await r.clone().text(),
      );
      return r;
    }
    const page = await new Promise((resolve, reject) => {
      const request = httpGet(base, { agent: false }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode, body }),
        );
      });
      request.on("error", reject);
    });
    assert.equal(page.status, 200);
    assert.match(page.body, /id="root"/);
    async function login(email, password) {
      const response = await request("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      const setCookie = response.headers.get("set-cookie");
      assert.match(setCookie, /;\s*secure(?:;|$)/i);
      return setCookie.split(";")[0];
    }
    const admin = await login(env.ADMIN_EMAIL, env.ADMIN_PASSWORD);
    const config = {
      name: "Industry Expo",
      dates: "21 November",
      venue: "Hall A",
      zone: "Asia/Kolkata",
      terms: "Present your pass at entry.",
      status: "open",
      choices: { title: ["Dr"], job: ["Manager"], function: ["Sales"] },
      optional: [],
      badge: { w: 4, h: 3 },
      layout: { x: 6, y: 30, qrX: 15, qrY: 61 },
      art: null,
      maps: [],
    };
    async function create(slug) {
      return (
        await request("/admin/events", {
          method: "POST",
          cookie: admin,
          body: { slug, config },
          expected: 201,
        })
      ).json();
    }
    const first = await create("event-a"),
      second = await create("event-b");
    const data = {
      title: "Dr",
      first: "Asha",
      last: "Sharma",
      email: "asha@example.test",
      phone: "+919876543210",
      country: "IN",
      company: "Company A",
      function: "Sales",
      job: "Manager",
      accepted: true,
      revision: 1,
    };
    async function verify(slug, email) {
      const path = "/events/" + slug;
      const { id } = await (
        await request(path + "/code", { method: "POST", body: { email } })
      ).json();
      const code = messages.at(-1).match(/code is (\d{6})/)[1];
      const { proof } = await (
        await request(path + "/verify", { method: "POST", body: { id, code } })
      ).json();
      return { challenge: id, proof };
    }
    const reg = (slug, body, expected) =>
      request("/events/" + slug + "/register", {
        method: "POST",
        body,
        expected,
      });
    await reg("event-a", data, 400);
    const proof = await verify("event-a", data.email);
    await reg(
      "event-a",
      { ...data, ...proof, email: "wrong@example.test" },
      403,
    );
    const payload = { ...data, ...proof };
    const created = await (await reg("event-a", payload, 201)).json();
    assert.ok(!created.duplicate);
    const duplicate = await (await reg("event-a", payload, 200)).json();
    assert.equal(duplicate.download, created.download);
    const otherProof = await verify("event-a", "other@example.test");
    await reg(
      "event-a",
      { ...payload, ...otherProof, email: "other@example.test" },
      409,
    );
    const proofB = await verify("event-b", data.email);
    const other = await (
      await reg("event-b", { ...data, ...proofB, company: "Company B" }, 201)
    ).json();
    assert.notEqual(other.download, created.download);
    for (let i = 0; i < 2; i++) {
      const pdf = await PDFDocument.load(
        await (await request("/pass/" + created.download)).arrayBuffer(),
      );
      assert.equal(pdf.getPageCount(), 1);
    }
    const sql = db.getPgClient();
    await sql.connect();
    const r = (
      await sql.query("SELECT * FROM registrations WHERE download=$1", [
        created.download,
      ])
    ).rows[0];
    assert.equal(r.details.company, "Company A");
    await sql.end();
    const validator = {
      email: "gate@example.test",
      password: randomUUID(),
      active: true,
      events: [first.id],
    };
    await request("/admin/validators", {
      method: "POST",
      cookie: admin,
      body: validator,
    });
    const cookie = await login(validator.email, validator.password);
    await request("/admin/events", { cookie, expected: 403 });
    const desk = "/desk/events/" + first.id;
    const scan = () =>
      request(desk + "/scan", {
        method: "POST",
        cookie,
        body: { qr: r.qr },
      }).then((v) => v.json());
    const scans = await Promise.all([scan(), scan()]);
    assert.deepEqual(scans.map((x) => x.repeat).sort(), [false, true]);
    assert.equal(scans[0].checked_at, scans[1].checked_at);
    await request("/desk/events/" + second.id + "/scan", {
      method: "POST",
      cookie,
      body: { qr: r.qr },
      expected: 403,
    });
    const badge = await PDFDocument.load(
      await (
        await request(desk + "/" + r.id + "/print", { method: "POST", cookie })
      ).arrayBuffer(),
    );
    assert.deepEqual(badge.getPages()[0].getSize(), {
      width: 288,
      height: 216,
    });
    const history = await (
      await request(desk + "/" + r.id + "/history", { cookie })
    ).json();
    assert.equal(history.length, 4);
    const root = "/admin/events/" + first.id;
    const csv = await (
      await request(root + "/export?format=csv", { cookie: admin })
    ).text();
    assert.match(csv, /Company A/);
    assert.doesNotMatch(csv, /Company B/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      await (
        await request(root + "/export?format=xlsx", { cookie: admin })
      ).arrayBuffer(),
    );
    assert.equal(workbook.worksheets[0].rowCount, 2);
    await request(root + "/attendees/" + r.id + "/edit", {
      expected: 204,
      method: "POST",
      cookie: admin,
      body: { ...data, company: "Corrected name" },
    });
    await request(root + "/attendees/" + r.id + "/reissue", {
      expected: 204,
      method: "POST",
      cookie: admin,
    });
    for (
      let n = 0;
      n < 60 && !messages.some((m) => m.includes("filename=event-pass.pdf"));
      n++
    )
      await wait(100);
    assert.ok(
      messages.some((m) => m.includes("filename=event-pass.pdf")),
      "pass email with PDF attachment",
    );
    const artwork = await PDFDocument.create();
    const artPage = artwork.addPage([842, 595]);
    artPage.drawText("Event artwork", { x: 20, y: 540 });
    const bytes = await artwork.save();
    async function upload(kind) {
      const response = await fetch(base + "/api" + root + "/assets/" + kind, {
        method: "POST",
        headers: { cookie: admin, "Content-Type": "application/pdf" },
        body: bytes,
      });
      assert.equal(response.status, 200);
      return (await response.json()).id;
    }
    const art = await upload("art"),
      map = await upload("map");
    await request(root, {
      cookie: admin,
      method: "PUT",
      body: { config: { ...config, art, maps: [map] }, revision: 1 },
    });
    const preview = await PDFDocument.load(
      await (await request(root + "/preview", { cookie: admin })).arrayBuffer(),
    );
    assert.equal(preview.getPageCount(), 2);
    await request(root + "/attendees/" + r.id + "/cancel", {
      expected: 204,
      method: "POST",
      cookie: admin,
    });
    await request("/pass/" + created.download, { expected: 404 });
    await request(desk + "/scan", {
      method: "POST",
      cookie,
      body: { qr: r.qr },
      expected: 404,
    });
  },
);
