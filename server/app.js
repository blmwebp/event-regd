import express from "express";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auth } from "./routes/auth.js";
import { desk } from "./routes/desk.js";
import { management } from "./routes/admin.js";
import { publicRoutes } from "./routes/public.js";

const dist = fileURLToPath(new URL("../client/dist/", import.meta.url));

export function createApp({ serveFrontend = false } = {}) {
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
  else if (process.env.VERCEL)
    app.set("trust proxy", 1);
  const allowedOrigins = new Set(
    [
      process.env.PUBLIC_URL,
      process.env.DEV_ORIGIN,
      process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
    ].filter(Boolean),
  );
  app.use("/api", (req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    });
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.headers.origin &&
      !allowedOrigins.has(req.headers.origin)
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

  if (serveFrontend) {
    app.use(
      "/assets",
      express.static(resolve(dist, "assets"), {
        immutable: true,
        maxAge: "1y",
      }),
    );
    app.use(express.static(dist));
    app.get("/{*path}", (req, res) =>
      res.sendFile(resolve(dist, "index.html")),
    );
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status =
      err.code === "23505"
        ? 409
        : err.code === "22P02" || err.code === "23503"
          ? 400
          : err.status || 500;
    if (status >= 500) console.error(err.message);
    res.status(status).json({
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
  return app;
}
