import "dotenv/config";
import { app } from "./app.js";
import { validateProductionConfig } from "./validate-config.js";

const port = Number(process.env.PORT ?? 4000);
const host = process.env.NODE_ENV === "development" ? "localhost" : "0.0.0.0";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const config = validateProductionConfig();
if (!config.ok) {
  throw new Error(`Production configuration is invalid or incomplete: ${config.missing.join(", ")}`);
}

app.listen(port, host, () => {
  console.info(`Tattoo Ceylon API listening on http://localhost:${port}`);
});
