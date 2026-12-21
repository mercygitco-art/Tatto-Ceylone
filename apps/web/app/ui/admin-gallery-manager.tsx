"use client";

import { useEffect, useState, type FormEvent } from "react";

type UploadItem = {
  id: string;
  imageUrl: string;
  altText: string;
  caption: string;
};

type ApiResult<T> = T & { error?: string };

const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    credentials: "include",
  });
  const body: ApiResult<T> = await response.json().catch(() => ({} as ApiResult<T>));
  if (!response.ok) {
    throw new Error(body.error || `Request failed (${response.status}).`);
  }
  return body;
}

export default function AdminGalleryManager() {
  const [email, setEmail] = useState("");
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [caption, setCaption] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  async function loadUploads() {
    const result = await requestJson<{ items: UploadItem[] }>("/api/admin/gallery");
    setUploads(result.items);
  }

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const session = await requestJson<{ email: string }>("/api/admin/session");
        if (!active) return;
        setEmail(session.email);
        await loadUploads();
      } catch (reason) {
        if (active) {
          setError(true);
          setStatus(reason instanceof Error ? reason.message : "Could not load the admin session.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const filesInput = form.elements.namedItem("files");
    if (!(filesInput instanceof HTMLInputElement) || !filesInput.files?.length) return;

    const files = Array.from(filesInput.files);
    setUploading(true);
    setError(false);
    let completed = 0;

    try {
      for (const file of files) {
        setStatus(`Uploading ${completed + 1} of ${files.length}: ${file.name}`);
        const data = new FormData();
        data.append("file", file);
        data.append("caption", caption);
        data.append("altText", caption || file.name.replace(/\.[^.]+$/, ""));
        await requestJson("/api/admin/upload", { method: "POST", body: data });
        completed += 1;
      }

      filesInput.value = "";
      await loadUploads();
      window.dispatchEvent(new Event("tattoo-gallery-updated"));
      setStatus(`${completed} photo${completed === 1 ? "" : "s"} uploaded and published.`);
    } catch (reason) {
      setError(true);
      setStatus(`${reason instanceof Error ? reason.message : "Upload failed."} ${completed} of ${files.length} uploaded.`);
      await loadUploads().catch((loadError: unknown) => {
        console.error("Could not refresh the admin gallery after upload failure.", loadError);
      });
    } finally {
      setUploading(false);
    }
  }

  async function deleteUpload(item: UploadItem) {
    if (!window.confirm(`Delete this photo${item.caption ? ` (${item.caption})` : ""}?`)) return;
    setUploading(true);
    setError(false);
    try {
      await requestJson(`/api/admin/gallery/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      await loadUploads();
      window.dispatchEvent(new Event("tattoo-gallery-updated"));
      setStatus("Photo deleted.");
    } catch (reason) {
      setError(true);
      setStatus(reason instanceof Error ? reason.message : "Could not delete the photo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="admin-upload-page">
      <header className="admin-header">
        <div className="admin-wrap admin-topbar">
          <a className="admin-brand" href="/">TATTOO CEYLON · GALLERY ADMIN</a>
          <a className="admin-back" href="/">View website ↗</a>
        </div>
      </header>
      <main className="admin-wrap admin-main">
        <p className="admin-eyebrow">Private gallery management</p>
        <h1>Upload tattoo photos.</h1>
        <p className="admin-intro">
          {email
            ? `Signed in as ${email}. Choose photos from your phone or computer. Uploaded images will be added to the public gallery.`
            : "Sign in with the authorized admin account to manage the gallery."}
          {" "}JPEG, PNG, and WebP files up to 15 MB each are accepted.
        </p>

        <section className="admin-card" aria-labelledby="upload-title">
          <h2 id="upload-title" className="admin-visually-hidden">Upload images</h2>
          <form onSubmit={onSubmit}>
            <label>
              Select photos
              <input name="files" type="file" accept="image/jpeg,image/png,image/webp" multiple required disabled={loading || uploading || !email} />
            </label>
            <p className="admin-hint">You can select multiple images. They upload one at a time.</p>
            <label>
              Caption for these photos (optional)
              <input type="text" maxLength={120} placeholder="e.g. Blackwork sleeve" value={caption} onChange={(event) => setCaption(event.target.value)} disabled={loading || uploading || !email} />
            </label>
            <button type="submit" disabled={loading || uploading || !email}>
              {uploading ? "Uploading photos…" : "Upload selected photos"}
            </button>
            <p className="admin-status" data-error={error} role="status" aria-live="polite">{status}</p>
          </form>
        </section>

        <div className="admin-gallery-head">
          <h2>Recent uploads</h2>
          <span>{loading ? "Loading…" : `${uploads.length} recent${uploads.length === 100 ? " (showing latest 100)" : ""}`}</span>
        </div>
        <section className="admin-gallery-list" aria-label="Recent uploaded photos">
          {uploads.length === 0
            ? <p className="admin-empty">{loading ? "Loading gallery…" : "No photos uploaded yet."}</p>
            : uploads.map((item) => (
              <article className="admin-gallery-item" key={item.id}>
                <img src={item.imageUrl} alt={item.altText || item.caption || "Uploaded tattoo photo"} loading="lazy" />
                <p>{item.caption || "Tattoo photo"}</p>
                <button
                  type="button"
                  className="admin-delete"
                  disabled={loading || uploading}
                  onClick={() => void deleteUpload(item)}
                >
                  Delete
                </button>
              </article>
            ))}
        </section>
      </main>
    </div>
  );
}
