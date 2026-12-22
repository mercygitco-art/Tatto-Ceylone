import { z } from "zod";

type ConfigResult =
  | { ok: true }
  | { ok: false; missing: string[] };

function isHttpsOriginList(value: string) {
  return value.split(",").every((origin) => {
    try {
      const parsed = new URL(origin.trim());
      return parsed.protocol === "https:" &&
        parsed.origin === origin.trim() &&
        !parsed.username &&
        !parsed.password;
    } catch {
      return false;
    }
  });
}

const productionConfigSchema = z.object({
  WEB_ORIGIN: z.string().trim().min(1).refine(isHttpsOriginList),
  PUBLIC_API_URL: z.string().url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  }),
  DATABASE_URL: z.string().url().refine((value) => {
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) &&
      ["require", "verify-ca", "verify-full"].includes(url.searchParams.get("sslmode") ?? "");
  }),
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/i),
  R2_ACCESS_KEY_ID: z.string().trim().min(1),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1),
  R2_BUCKET_NAME: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  ACCESS_TEAM_DOMAIN: z.string().regex(/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/),
  ACCESS_AUD: z.string().trim().min(1).refine((value) => value.split(",").every((audience) => audience.trim().length > 0)),
  ADMIN_EMAIL: z.string().trim().email(),
  LOCAL_ADMIN_AUTH: z.enum(["true", "false"]).optional().refine((value) => value !== "true"),
  LOCAL_GALLERY_STORAGE: z.enum(["true", "false"]).optional().refine((value) => value !== "true"),
  TRUST_PROXY_HOPS: z.string().regex(/^\d+$/).refine((value) => (
    Number(value) >= 0 && Number(value) <= 5
  )),
  HOST: z.enum(["0.0.0.0", "127.0.0.1"]).optional(),
});

export function validateProductionConfig(env: NodeJS.ProcessEnv = process.env): ConfigResult {
  if (env.NODE_ENV !== "production") return { ok: true };

  const result = productionConfigSchema.safeParse(env);
  if (result.success) return { ok: true };

  const invalid = result.error.issues.map((issue) => String(issue.path[0]));
  return {
    ok: false,
    missing: [...new Set(invalid)],
  };
}
