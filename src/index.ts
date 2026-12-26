import app from "./app.ts";
import express from "express";
import { resolve } from "node:path";
import emailQueue from "./queue/email.que.ts";
import pool from "./pool/pooler.ts";

const port = process.env.PORT || 4000;
const serveClient = process.env.SERVE_CLIENT === "true";
const worker = process.env.RUN_EMAIL_WORKER === "true"
  ? (await import("./workers/email.worker.ts")).default
  : undefined;

const serverApp = express();
serverApp.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));

if (serveClient) {
  const clientDirectory = resolve("client/dist");
  serverApp.use("/api", app);
  serverApp.use(express.static(clientDirectory));
  serverApp.use((req, res, next) => {
    if (req.method !== "GET" || !req.accepts("html") || req.path.startsWith("/api")) {
      return next();
    }
    return res.sendFile(resolve(clientDirectory, "index.html"));
  });
} else {
  serverApp.use(app);
}

const server = serverApp.listen(Number(port), "0.0.0.0", () => {
  console.log(`The app is running on port ${port}`);
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => process.exit(1), 25_000);
  deadline.unref();
  try {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
    await worker?.close();
    await emailQueue.close();
    await pool.end();
    clearTimeout(deadline);
  } catch (error) {
    console.error("Shutdown failed", error);
    process.exitCode = 1;
  }
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
