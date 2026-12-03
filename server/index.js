import { createApp } from "./app.js";
import { runWorker } from "./services/mail.js";
import { pool, query } from "./db/index.js";
const app = createApp({ serveFrontend: true });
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
const server = app.listen(Number(process.env.PORT || 4100), () =>
  console.log("Event Desk listening"),
);
process.on("SIGTERM", () => {
  controller.abort();
  clearInterval(cleanup);
  server.close(async () => {
    await worker;
    await pool.end();
  });
});
