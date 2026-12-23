import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";

export type GalleryRecord = {
  id: string;
  object_key: string;
  caption: string;
  alt_text: string;
  created_at: string;
};

interface GalleryStore {
  list(limit: number): Promise<GalleryRecord[]>;
  hasObject(objectKey: string): Promise<boolean>;
  getById(id: string): Promise<GalleryRecord | null>;
  delete(id: string): Promise<GalleryRecord | null>;
  insert(item: Pick<GalleryRecord, "id" | "object_key" | "caption" | "alt_text">): Promise<void>;
  close(): Promise<void>;
}

function createPostgresPool(connectionString: string) {
  const ca = process.env.DATABASE_SSL_CA_CERT;
  if (!ca) return new Pool({ connectionString });

  const databaseUrl = new URL(connectionString);
  databaseUrl.searchParams.delete("sslmode");
  return new Pool({
    connectionString: databaseUrl.toString(),
    ssl: { ca, rejectUnauthorized: true },
  });
}

class PostgresGalleryStore implements GalleryStore {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = createPostgresPool(connectionString);
    this.pool.on("error", (error) => {
      console.error("Unexpected PostgreSQL connection error.", error);
    });
  }

  async list(limit: number) {
    const result = await this.pool.query<GalleryRecord>(
      "SELECT id, object_key, caption, alt_text, created_at::text AS created_at FROM gallery ORDER BY created_at DESC, id DESC LIMIT $1",
      [limit],
    );
    return result.rows;
  }

  async hasObject(objectKey: string) {
    const result = await this.pool.query(
      "SELECT 1 FROM gallery WHERE object_key = $1 LIMIT 1",
      [objectKey],
    );
    return result.rowCount !== 0;
  }

  async getById(id: string) {
    const result = await this.pool.query<GalleryRecord>(
      "SELECT id, object_key, caption, alt_text, created_at::text AS created_at FROM gallery WHERE id = $1",
      [id],
    );
    return result.rows[0] ?? null;
  }

  async delete(id: string) {
    const result = await this.pool.query<GalleryRecord>(
      "DELETE FROM gallery WHERE id = $1 RETURNING id, object_key, caption, alt_text, created_at::text AS created_at",
      [id],
    );
    return result.rows[0] ?? null;
  }

  async insert(item: Pick<GalleryRecord, "id" | "object_key" | "caption" | "alt_text">) {
    await this.pool.query(
      "INSERT INTO gallery (id, object_key, caption, alt_text) VALUES ($1, $2, $3, $4)",
      [item.id, item.object_key, item.caption, item.alt_text],
    );
  }

  async close() {
    await this.pool.end();
  }
}

class LocalSQLiteGalleryStore implements GalleryStore {
  private readonly database: DatabaseSync;

  constructor(databasePath: string) {
    mkdirSync(dirname(databasePath), { recursive: true });
    this.database = new DatabaseSync(databasePath);
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS gallery (
        id TEXT PRIMARY KEY,
        object_key TEXT NOT NULL UNIQUE,
        caption TEXT NOT NULL DEFAULT '',
        alt_text TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS gallery_created_at_idx ON gallery (created_at DESC, id DESC);
    `);
  }

  async list(limit: number) {
    const rows = this.database
      .prepare("SELECT id, object_key, caption, alt_text, created_at FROM gallery ORDER BY created_at DESC, id DESC LIMIT ?")
      .all(limit);
    return rows.map((row) => ({
      id: String(row.id),
      object_key: String(row.object_key),
      caption: String(row.caption),
      alt_text: String(row.alt_text),
      created_at: String(row.created_at),
    }));
  }

  async hasObject(objectKey: string) {
    const row = this.database
      .prepare("SELECT object_key FROM gallery WHERE object_key = ? LIMIT 1")
      .get(objectKey);
    return row?.object_key === objectKey;
  }

  async getById(id: string) {
    const row = this.database
      .prepare("SELECT id, object_key, caption, alt_text, created_at FROM gallery WHERE id = ?")
      .get(id);
    if (!row) return null;
    return {
      id: String(row.id),
      object_key: String(row.object_key),
      caption: String(row.caption),
      alt_text: String(row.alt_text),
      created_at: String(row.created_at),
    };
  }

  async delete(id: string) {
    const existing = await this.getById(id);
    if (!existing) return null;
    this.database.prepare("DELETE FROM gallery WHERE id = ?").run(id);
    return existing;
  }

  async insert(item: Pick<GalleryRecord, "id" | "object_key" | "caption" | "alt_text">) {
    this.database
      .prepare("INSERT INTO gallery (id, object_key, caption, alt_text) VALUES (?, ?, ?, ?)")
      .run(item.id, item.object_key, item.caption, item.alt_text);
  }

  async close() {
    this.database.close();
  }
}

let galleryStore: GalleryStore | undefined;

export function getGalleryStore() {
  if (!galleryStore) {
    if (process.env.DATABASE_URL) {
      galleryStore = new PostgresGalleryStore(process.env.DATABASE_URL);
    } else {
      if (process.env.NODE_ENV === "production") {
        throw new Error("DATABASE_URL must be configured in production.");
      }
      const databasePath = process.env.LOCAL_DATABASE_PATH
        ? resolve(process.env.LOCAL_DATABASE_PATH)
        : resolve(process.cwd(), "data", "gallery.sqlite");
      galleryStore = new LocalSQLiteGalleryStore(databasePath);
    }
  }
  return galleryStore;
}

export async function closeGalleryStore() {
  const store = galleryStore;
  galleryStore = undefined;
  if (store) await store.close();
}
