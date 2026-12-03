import express from "express";
import { resolve } from "node:path";
import { auth } from "./routes/auth.js";
import { desk } from "./routes/desk.js";
import { management } from "./routes/admin.js";
import { publicRoutes } from "./routes/public.js";
import { runWorker } from "./services/mail.js";
import { pool, query } from "./db/index.js";
if (
  !process.env.DATABASE_URL ||
  !process.env.PUBLIC_URL ||
  process.env.APP_SECRET?.length < 32
)
  throw Error(
    "Configure DATABASE_URL, PUBLIC_URL and a 32+ character APP_SECRET.",
  );
const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
app.use("/api", (req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== process.env.PUBLIC_URL &&
    req.headers.origin !== process.env.DEV_ORIGIN
  )
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: "160kb" }));
app.use("/api/auth", auth);
app.use("/api/admin", management);
app.use("/api/desk", desk);
app.use("/api", publicRoutes);
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Unknown endpoint." }),
);
app.use(
  "/assets",
  express.static(resolve("client/dist/assets"), {
    immutable: true,
    maxAge: "1y",
  }),
);
app.use(express.static(resolve("client/dist")));
app.get("/{*path}", (req, res) =>
  res.sendFile(resolve("client/dist/index.html")),
);
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status =
    err.code === "23505"
      ? 409
      : err.code === "22P02" || err.code === "23503"
        ? 400
        : err.status || 500;
  if (status >= 500) console.error(err.message);
  res
    .status(status)
    .json({
      error:
        err.code === "23505"
          ? "This value already exists."
          : err.code === "22P02"
            ? "Invalid identifier."
            : status === 500
              ? "Unable to complete request."
              : err.message,
    });
});
await query("SELECT 1 FROM events LIMIT 1");
const controller = new AbortController();
const worker = runWorker(controller.signal);
const cleanup = setInterval(
  () =>
    query("DELETE FROM challenges WHERE expires<now()")
      .then(() => query("DELETE FROM sessions WHERE expires<now()"))
      .catch(console.error),
  3600000,
);
cleanup.unref();
const port = Number(process.env.PORT || 4100);
const listening = () => console.log("Event Desk listening");
const server = process.env.HOST
  ? app.listen(port, process.env.HOST, listening)
  : app.listen(port, listening);
process.on("SIGTERM", () => {
  controller.abort();
  clearInterval(cleanup);
  server.close(async () => {
    await worker;
    await pool.end();
  });
});
