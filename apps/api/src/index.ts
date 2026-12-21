import "dotenv/config";
import { app } from "./app.js";

const port = Number(process.env.PORT ?? 4000);
const host = process.env.NODE_ENV === "development" ? "localhost" : "0.0.0.0";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

app.listen(port, host, () => {
  console.info(`Tattoo Ceylon API listening on http://localhost:${port}`);
});
