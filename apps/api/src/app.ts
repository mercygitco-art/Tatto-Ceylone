import cors from "cors";
import express from "express";
import galleryRoutes from "./gallery-routes.js";
import { getGalleryStore } from "./gallery-store.js";

const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const app = express();

app.disable("x-powered-by");
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", async (_request, response) => {
  try {
    await getGalleryStore().list(1);
    response.json({ status: "ok", service: "tattoo-ceylon-api" });
  } catch (error) {
    console.error("API health check could not read gallery storage.", error);
    response.status(503).json({ status: "unavailable", service: "tattoo-ceylon-api" });
  }
});

app.use("/api", galleryRoutes);

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error("API request failed.", error);
  response.status(500).json({ error: "The request could not be completed." });
});
