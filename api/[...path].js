import { createApp } from "../server/app.js";

const app = createApp();

export default function handler(req, res) {
  const url = req.url || "/";
  if (!url.startsWith("/api/") && url !== "/api")
    req.url = `/api${url.startsWith("/") ? "" : "/"}${url}`;
  return app(req, res);
}
