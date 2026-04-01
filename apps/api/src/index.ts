import { buildApp } from "./app.js";

const HOST = process.env["API_HOST"] ?? "0.0.0.0";
const PORT = parseInt(process.env["API_PORT"] ?? "3001", 10);

async function start(): Promise<void> {
  const app = await buildApp();

  try {
    await app.listen({ host: HOST, port: PORT });
    app.log.info(`Server listening on http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Graceful shutdown
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

start();
