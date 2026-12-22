import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { basename, join, resolve } from "node:path";
import { z } from "zod";
import { encryptBackupStream } from "../src/backup-crypto.js";

const backupEnvironment = z.object({
  DATABASE_URL: z.string().url(),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  BACKUP_R2_ACCOUNT_ID: z.string().min(1),
  BACKUP_R2_ACCESS_KEY_ID: z.string().min(1),
  BACKUP_R2_SECRET_ACCESS_KEY: z.string().min(1),
  BACKUP_R2_BUCKET_NAME: z.string().min(1),
  BACKUP_ENCRYPTION_KEY_ID: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
  BACKUP_ENCRYPTION_KEY_BASE64: z.string().min(1),
  BACKUP_DIR: z.string().optional(),
}).safeParse(process.env);

if (!backupEnvironment.success) {
  throw new Error(`Backup configuration is missing or invalid: ${backupEnvironment.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}

const config = backupEnvironment.data;
if (config.R2_ACCOUNT_ID === config.BACKUP_R2_ACCOUNT_ID) {
  throw new Error("Use a separate Cloudflare account for backup storage.");
}
const encryptionKey = Buffer.from(config.BACKUP_ENCRYPTION_KEY_BASE64, "base64");
if (encryptionKey.length !== 32) {
  throw new Error("BACKUP_ENCRYPTION_KEY_BASE64 must decode to exactly 32 bytes.");
}

function createR2Client(accountId: string, accessKeyId: string, secretAccessKey: string) {
  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function pgEnvironment(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use PostgreSQL.");
  }
  if (!parsed.hostname || !parsed.pathname.slice(1)) {
    throw new Error("DATABASE_URL must include a PostgreSQL host and database name.");
  }
  const environment = { ...process.env };
  environment.PGHOST = parsed.hostname;
  environment.PGPORT = parsed.port || "5432";
  environment.PGUSER = decodeURIComponent(parsed.username);
  environment.PGPASSWORD = decodeURIComponent(parsed.password);
  environment.PGDATABASE = decodeURIComponent(parsed.pathname.slice(1));
  environment.PGSSLMODE = parsed.searchParams.get("sslmode") ?? "require";
  return environment;
}

async function encryptDatabaseDump(outputPath: string) {
  const dump = spawn("pg_dump", ["--format=custom", "--no-owner", "--no-acl"], {
    env: pgEnvironment(config.DATABASE_URL),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const dumpExit = new Promise<number | null>((resolvePromise, reject) => {
    dump.once("error", () => resolvePromise(null));
    dump.once("close", (code) => resolvePromise(code));
  });
  let stderr = "";
  dump.stderr.setEncoding("utf8");
  dump.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-16_384);
  });

  try {
    await encryptBackupStream(dump.stdout, outputPath, encryptionKey);
    const code = await dumpExit;
    if (code !== 0) throw new Error(`pg_dump failed (${code}): ${stderr.trim()}`);
  } catch (error) {
    dump.kill();
    throw error;
  }
}

async function sha256File(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

const runId = new Date().toISOString().replace(/[:.]/g, "-");
const backupDirectory = resolve(config.BACKUP_DIR ?? join(process.cwd(), "backups"));
const dumpPath = join(backupDirectory, `postgres-${runId}.tcb`);
const databaseBackupKey = `${runId}/postgres.dump.tcb`;
const backupClient = createR2Client(
  config.BACKUP_R2_ACCOUNT_ID,
  config.BACKUP_R2_ACCESS_KEY_ID,
  config.BACKUP_R2_SECRET_ACCESS_KEY,
);
const sourceClient = createR2Client(
  config.R2_ACCOUNT_ID,
  config.R2_ACCESS_KEY_ID,
  config.R2_SECRET_ACCESS_KEY,
);

await mkdir(backupDirectory, { recursive: true, mode: 0o700 });

try {
  console.info(JSON.stringify({ event: "backup_started", runId }));
  await encryptDatabaseDump(dumpPath);
  const dumpStats = await stat(dumpPath);
  await backupClient.send(new PutObjectCommand({
    Bucket: config.BACKUP_R2_BUCKET_NAME,
    Key: `${runId}/${basename(databaseBackupKey)}`,
    Body: createReadStream(dumpPath),
    ContentLength: dumpStats.size,
    ContentType: "application/octet-stream",
  }));

  const media: Array<{
    key: string;
    backupKey: string;
    size: number;
    contentType: string;
    sha256: string;
  }> = [];
  let continuationToken: string | undefined;
  do {
    const page = await sourceClient.send(new ListObjectsV2Command({
      Bucket: config.R2_BUCKET_NAME,
      Prefix: "gallery/",
      ContinuationToken: continuationToken,
    }));

    for (const object of page.Contents ?? []) {
      if (!object.Key || !Number.isSafeInteger(object.Size) || (object.Size ?? 0) > 15 * 1024 * 1024) {
        throw new Error("R2 gallery contains an object with invalid metadata or an unsupported size.");
      }
      const readResult = await sourceClient.send(new GetObjectCommand({
        Bucket: config.R2_BUCKET_NAME,
        Key: object.Key,
      }));
      const bytes = await readResult.Body?.transformToByteArray();
      if (!bytes) throw new Error(`Could not read gallery object ${object.Key}.`);

      const backupKey = `${runId}/media/${object.Key}`;
      await backupClient.send(new PutObjectCommand({
        Bucket: config.BACKUP_R2_BUCKET_NAME,
        Key: backupKey,
        Body: bytes,
        ContentLength: bytes.byteLength,
        ContentType: readResult.ContentType ?? "application/octet-stream",
      }));
      media.push({
        key: object.Key,
        backupKey,
        size: bytes.byteLength,
        contentType: readResult.ContentType ?? "application/octet-stream",
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  const manifest = {
    formatVersion: 1,
    runId,
    completedAt: new Date().toISOString(),
    database: {
      key: `${runId}/${basename(databaseBackupKey)}`,
      encrypted: true,
      algorithm: "AES-256-GCM",
      keyId: config.BACKUP_ENCRYPTION_KEY_ID,
      sha256: await sha256File(dumpPath),
      size: dumpStats.size,
    },
    media,
  };
  await backupClient.send(new PutObjectCommand({
    Bucket: config.BACKUP_R2_BUCKET_NAME,
    Key: `${runId}/manifest.json`,
    Body: JSON.stringify(manifest, null, 2),
    ContentType: "application/json",
  }));

  console.info(JSON.stringify({
    event: "backup_completed",
    runId,
    databaseBytes: dumpStats.size,
    mediaObjects: media.length,
    manifestKey: `${runId}/manifest.json`,
  }));
} catch (error) {
  console.error(JSON.stringify({
    event: "backup_failed",
    runId,
    error: error instanceof Error ? error.message : "Unknown backup error.",
  }));
  process.exitCode = 1;
} finally {
  await unlink(dumpPath).catch((error: unknown) => {
    if (typeof error === "object" && error !== null && "code" in error && error.code !== "ENOENT") {
      console.error("Could not remove temporary encrypted backup file.", error);
    }
  });
  sourceClient.destroy();
  backupClient.destroy();
}
