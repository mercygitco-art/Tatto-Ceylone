# Tattoo Ceylon deployment

The project now has a Next.js frontend and a separate, conventional Node.js
backend:

- `apps/web` is the public site and the separate `/admin` photo-management
  route.
- `apps/api` is an Express API running on Node.js.
- PostgreSQL stores gallery metadata. Cloudflare R2 stores image files.
- Cloudflare Access authenticates the admin and protects its API requests.

## Local development

Use Node.js 22.5 or newer. From the project root:

```powershell
npm install
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env.local
npm run dev
```

The public site is at `http://localhost:3000`; the API health endpoint is at
`http://localhost:4000/api/health`. Without `DATABASE_URL`, local development
stores gallery metadata in `apps/api/data/gallery.sqlite`. The bundled
reference photos remain visible until uploaded photos are configured. When R2
is not configured and `LOCAL_GALLERY_STORAGE=true`, development uploads are saved under
`apps/api/data/gallery-uploads` (or `LOCAL_GALLERY_UPLOAD_DIR`) and gallery
metadata uses the configured database. `LOCAL_ADMIN_AUTH=true` enables
loopback-only admin access for local development; the API binds to localhost
outside production. This development authentication is disabled in production.

## Production services

The API uses a conventional Node.js server (`app.listen()`), so deploy it to a
Node.js host such as Render or Railway. Cloudflare Workers do not run this as
a persistent Node server.

The Next.js frontend can be deployed separately. Cloudflare Workers deployment
requires a Next.js adapter such as OpenNext and a compatibility check for the
project dependencies; that adapter and production deployment are not
configured by this setup yet.

Create and configure:

1. A PostgreSQL database and apply
   `apps/api/migrations/0001_gallery.sql`.
2. An R2 bucket with public access disabled and a dedicated S3 credential
   restricted to this bucket and only the object operations the API needs.
3. Cloudflare Access applications protecting the frontend `/admin` route and
   the API `/api/admin/*` endpoints. Restrict both to the client's email.

Set the following API environment variables in the Node.js host:

- `PORT`: use the port assigned by the hosting provider.
- `TRUST_PROXY_HOPS`: exact number of trusted reverse proxies in front of the
  API. Keep `0` unless the deployment topology is confirmed; only raise it
  when direct access to the API origin is restricted to that proxy chain.
- `WEB_ORIGIN`: exact frontend origin, for example `https://tattoo.example`.
- `PUBLIC_API_URL`: deployed API base URL, without a trailing slash.
- `DATABASE_URL`: PostgreSQL connection string.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET_NAME`: R2 S3-compatible connection details.
- `ACCESS_TEAM_DOMAIN`: Access team hostname, without a scheme.
- `ACCESS_AUD`: audience tag of the API's Access application.
- `ADMIN_EMAIL`: exact authorized admin email.

Set `NEXT_PUBLIC_API_URL` in the frontend deployment to the deployed API base
URL. Keep database passwords and R2 secret keys in the host's secret manager;
never commit them or expose them as `NEXT_PUBLIC_*` variables.
Set `NEXT_PUBLIC_SITE_URL` to the exact public frontend origin for sitemap and
robots metadata.

## Gallery behavior

The gallery loads up to 2,000 metadata records from the API, uses the three
bundled reference photos if no uploaded photos are available, and only renders
nine panels in the cascading slider. The two animated photo strips use the
latest gallery photos. Admin uploads are limited to JPEG, PNG, and WebP files
up to 15 MB each. The API decodes and re-encodes accepted images, removes
embedded metadata, and enforces 12,000-pixel-per-side and 40-megapixel limits.
Animated and malformed files are rejected.
After a successful upload, the homepage gallery refreshes and shows the
published images; the bundled reference photos remain the fallback when there
are no published uploads.

The admin page and API are not production-ready until PostgreSQL, R2, and
Cloudflare Access are configured. Do not make `/api/admin/*` publicly
accessible. Apply authentication at the Cloudflare Access edge and retain the
API's JWT, audience, issuer, expiration, and allowed-email checks.
The API's in-process request limits are not a substitute for Cloudflare edge
rate limits in multi-instance deployments. CORS and `Origin` checks are
additional browser protections, not authentication.

## Production release checklist

Before deploying:

1. Rotate any database, R2, or Access-related credentials that have appeared
   in chat or source control, then store the replacement values only in the
   hosting and Cloudflare secret managers.
2. Apply `apps/api/migrations/0001_gallery.sql` to the production PostgreSQL
   database.
3. Confirm every required production API variable is set:
   `TRUST_PROXY_HOPS`, `WEB_ORIGIN`, `PUBLIC_API_URL`, `DATABASE_URL`, `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`,
   `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, and `ADMIN_EMAIL`.
   Keep `LOCAL_ADMIN_AUTH` and `LOCAL_GALLERY_STORAGE` unset or false.
4. Protect the frontend `/admin` route and `/api/admin/*` API routes in
   Cloudflare Access. Restrict access to the exact admin email.
5. Add Cloudflare rate-limit rules for the API, especially admin upload and
   delete requests. The in-process API limits are a fallback only; they do not
   coordinate across replicas or restarts.
6. Upload one test JPEG, PNG, and WebP, then verify public retrieval and
   removal of the test metadata and objects after testing.
7. Configure managed PostgreSQL backups and periodic restore tests. Configure
   R2 object lifecycle/backup/export procedures according to the recovery
   requirements. Record the database and bucket versions/restore owners.
8. Run `npm run typecheck`, `npm test --workspace @tattoo-ceylon/api`,
   `npm run build`, and deployment smoke checks:
   - `GET /api/health` returns 200.
   - Public gallery returns a valid JSON item list.
   - An unsigned `/api/admin/session` request returns 401.
   - Signed-out browser access to `/admin` is blocked by Cloudflare Access.
9. Configure and verify a nonce-based Content Security Policy for the frontend.
   Do not rely on a static policy that requires broad inline-script allowances.

## External monitoring and recovery

Configure the hosting provider to alert on:

- repeated 5xx responses or `/api/health` failures
- API process restarts
- PostgreSQL storage/connection failures
- R2 upload/download failures
- repeated 401/403 or 429 responses

Store monitoring credentials in the monitoring provider, not in the repository.
Set the production health check to `GET /api/health`.

PostgreSQL backups must be managed by the database provider or a scheduled
`pg_dump` job with encrypted off-site retention and a quarterly restore test.
R2 objects should be protected by bucket backup/export or a scheduled object
replication workflow with a separate recovery account and periodic restore test.
Credential rotation and live R2/PostgreSQL/Cloudflare Access verification
require access to those external accounts and cannot be completed from source
code alone.

The local SQLite database is development-only. It currently contains no gallery
rows in this workspace. Do not delete metadata or R2/local objects until a
database row and its corresponding object have been verified.
