import { createPublicKey, verify as verifySignature } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

type AccessHeader = {
  alg?: unknown;
  kid?: unknown;
};

type AccessClaims = {
  aud?: unknown;
  email?: unknown;
  exp?: unknown;
  iss?: unknown;
  nbf?: unknown;
};

type AccessJwk = {
  kid?: string;
  kty?: string;
  [key: string]: unknown;
};

const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

let cachedKeys: AccessJwk[] = [];
let cachedKeysAt = 0;

function decodeJsonPart<T>(value: string): T {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
}

async function getAccessKeys(teamDomain: string, refresh = false) {
  if (!refresh && cachedKeys.length > 0 && Date.now() - cachedKeysAt < 5 * 60 * 1000) {
    return cachedKeys;
  }

  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Access certificate request failed (${response.status}).`);

  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null || !("keys" in body) || !Array.isArray(body.keys)) {
    throw new Error("Cloudflare Access returned an invalid certificate response.");
  }

  const keys = body.keys.filter((key): key is AccessJwk => (
    typeof key === "object" &&
    key !== null &&
    "kid" in key &&
    typeof key.kid === "string" &&
    "kty" in key &&
    key.kty === "RSA"
  ));
  if (keys.length === 0) throw new Error("Cloudflare Access returned no RSA signing keys.");

  cachedKeys = keys;
  cachedKeysAt = Date.now();
  return keys;
}

export async function requireAdmin(request: Request, response: Response, next: NextFunction) {
  const teamDomain = (process.env.ACCESS_TEAM_DOMAIN ?? "")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  const allowedEmail = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const audiences = (process.env.ACCESS_AUD ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const origin = request.header("origin");
  const remoteAddress = request.socket.remoteAddress ?? "";
  const isLoopback = remoteAddress === "::1" ||
    remoteAddress === "127.0.0.1" ||
    remoteAddress.startsWith("::ffff:127.");
  const localAdminEnabled = process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_ADMIN_AUTH === "true";
  if (localAdminEnabled && isLoopback && origin && allowedOrigins.includes(origin)) {
    response.locals.adminEmail = allowedEmail || "Local development";
    next();
    return;
  }

  if (!teamDomain || !allowedEmail || audiences.length === 0) {
    response.status(503).json({ error: "Admin authentication is not configured." });
    return;
  }

  const token = request.header("cf-access-jwt-assertion");
  if (!token) {
    response.status(401).json({ error: "Sign in with the authorized Cloudflare Access account." });
    return;
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    response.status(401).json({ error: "Invalid Cloudflare Access token." });
    return;
  }

  let header: AccessHeader;
  let claims: AccessClaims;
  try {
    header = decodeJsonPart<AccessHeader>(parts[0]);
    claims = decodeJsonPart<AccessClaims>(parts[1]);
  } catch {
    response.status(401).json({ error: "Invalid Cloudflare Access token." });
    return;
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    response.status(401).json({ error: "Invalid Cloudflare Access token." });
    return;
  }

  let keys: AccessJwk[];
  try {
    keys = await getAccessKeys(teamDomain);
  } catch (error) {
    console.error("Could not load Cloudflare Access signing keys.", error);
    response.status(503).json({ error: "Could not verify Cloudflare Access. Please try again." });
    return;
  }

  let key = keys.find((candidate) => candidate.kid === header.kid);
  if (!key) {
    try {
      keys = await getAccessKeys(teamDomain, true);
      key = keys.find((candidate) => candidate.kid === header.kid);
    } catch (error) {
      console.error("Could not refresh Cloudflare Access signing keys.", error);
      response.status(503).json({ error: "Could not verify Cloudflare Access. Please try again." });
      return;
    }
  }
  if (!key) {
    response.status(401).json({ error: "Invalid Cloudflare Access signing key." });
    return;
  }

  let validSignature = false;
  try {
    const publicKey = createPublicKey({ key, format: "jwk" });
    validSignature = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      Buffer.from(parts[2], "base64url"),
    );
  } catch (error) {
    console.error("Cloudflare Access token signature verification failed.", error);
  }

  const now = Math.floor(Date.now() / 1000);
  const tokenAudiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const validClaims =
    claims.iss === `https://${teamDomain}` &&
    tokenAudiences.some((audience) => typeof audience === "string" && audiences.includes(audience)) &&
    typeof claims.exp === "number" &&
    claims.exp > now &&
    (typeof claims.nbf !== "number" || claims.nbf <= now) &&
    typeof claims.email === "string" &&
    claims.email.toLowerCase() === allowedEmail;

  if (!validSignature || !validClaims) {
    response.status(403).json({ error: "This account is not authorized to manage the gallery." });
    return;
  }

  response.locals.adminEmail = claims.email;
  next();
}
