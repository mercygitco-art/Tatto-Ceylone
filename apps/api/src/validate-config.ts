type ConfigResult =
  | { ok: true }
  | { ok: false; missing: string[] };

export function validateProductionConfig(env: NodeJS.ProcessEnv = process.env): ConfigResult {
  if (env.NODE_ENV !== "production") return { ok: true };

  const required = [
    ["WEB_ORIGIN", env.WEB_ORIGIN],
    ["PUBLIC_API_URL", env.PUBLIC_API_URL],
    ["DATABASE_URL", env.DATABASE_URL],
    ["R2_ACCOUNT_ID", env.R2_ACCOUNT_ID],
    ["R2_ACCESS_KEY_ID", env.R2_ACCESS_KEY_ID],
    ["R2_SECRET_ACCESS_KEY", env.R2_SECRET_ACCESS_KEY],
    ["R2_BUCKET_NAME", env.R2_BUCKET_NAME],
    ["ACCESS_TEAM_DOMAIN", env.ACCESS_TEAM_DOMAIN],
    ["ACCESS_AUD", env.ACCESS_AUD],
    ["ADMIN_EMAIL", env.ADMIN_EMAIL],
  ] as const;

  const missing: string[] = required
    .filter(([, value]) => !value?.trim())
    .map(([name]) => name);

  if (env.LOCAL_ADMIN_AUTH === "true") {
    missing.push("LOCAL_ADMIN_AUTH (must be disabled in production)");
  }

  if (env.LOCAL_GALLERY_STORAGE === "true") {
    missing.push("LOCAL_GALLERY_STORAGE (must be disabled in production)");
  }

  return missing.length === 0
    ? { ok: true }
    : { ok: false, missing: [...new Set(missing)] };
}
