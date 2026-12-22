import "dotenv/config";
import { app, closeAppResources } from "./app.js";
import { validateProductionConfig } from "./validate-config.js";

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? (process.env.NODE_ENV === "development" ? "localhost" : "0.0.0.0");

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const config = validateProductionConfig();
if (!config.ok) {
  throw new Error(`Production configuration is invalid or incomplete: ${config.missing.join(", ")}`);
}

const server = app.listen(port, host, () => {
  console.info(`Tattoo Ceylon API listening on http://localhost:${port}`);
});

let shuttingDown = false;
function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ event: "shutdown_started", signal }));

  const forceExit = setTimeout(() => {
    console.error("API shutdown timed out.");
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(async (serverError) => {
    try {
      await closeAppResources();
      if (serverError) throw serverError;
      clearTimeout(forceExit);
      console.info(JSON.stringify({ event: "shutdown_completed", signal }));
    } catch (error) {
      clearTimeout(forceExit);
      console.error("API shutdown failed.", error);
      process.exitCode = 1;
    }
  });
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
