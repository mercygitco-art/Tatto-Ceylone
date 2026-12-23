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
   restricted to this bucket, with bucket-list/read and object get/put/delete
   permissions required by health checks and gallery operations.
3. Cloudflare Access applications protecting the frontend `/admin` route and
   the API `/api/admin/*` endpoints. Restrict both to the client's email.

Set the following API environment variables in the Node.js host:

- `PORT`: use the port assigned by the hosting provider.
- `TRUST_PROXY_HOPS`: exact number of trusted reverse proxies in front of the
  API. Keep `0` unless the deployment topology is confirmed; only raise it
  when direct access to the API origin is restricted to that proxy chain.
- `HOST`: default is `0.0.0.0` in production. For the Cloudflare Tunnel
  topology below, set `127.0.0.1` so the API is not listening on a public
  interface.
- `WEB_ORIGIN`: exact frontend origin, for example `https://tattoo.example`.
- `PUBLIC_API_URL`: deployed API base URL, without a trailing slash.
- `DATABASE_URL`: PostgreSQL connection string with TLS enabled using
  `sslmode=require`, `sslmode=verify-ca`, or `sslmode=verify-full` (prefer
  `verify-full` when your provider supplies the required CA configuration).
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET_NAME`: R2 S3-compatible connection details.
- `ACCESS_TEAM_DOMAIN`: Access team hostname, without a scheme.
- `ACCESS_AUD`: audience tag of the API's Access application.
- `ADMIN_EMAIL`: exact authorized admin email.

Set `NEXT_PUBLIC_API_URL` to the deployed API base URL during the frontend
build and at runtime; Next.js inlines this public value into browser code at
build time. Keep database passwords and R2 secret keys in the host's secret manager;
never commit them or expose them as `NEXT_PUBLIC_*` variables.
Set `NEXT_PUBLIC_SITE_URL` to the exact public frontend origin for sitemap and
robots metadata.

## Temporary Workers.dev frontend deployment

The Next.js frontend is configured to run on Cloudflare Workers with vinext.
The compatibility check reports 100% support for the app router, proxy, and
current Next.js imports. Keep the existing Next.js development/build commands;
the Workers-specific commands are:

```powershell
npm run build:vinext --workspace @tattoo-ceylon/web
npm run deploy:vinext --workspace @tattoo-ceylon/web
```

The Worker is named `tattoo-ceylon-web` and is configured in
`apps/web/cloudflare.config.ts`. The initial deployment is available at
`https://tattoo-ceylon-web.hirunadakshitha645.workers.dev`. The Worker config
sets `NEXT_PUBLIC_API_URL` to `https://api.tattoceylon.com` and
`NEXT_PUBLIC_SITE_URL` to the temporary Workers.dev origin. Before a custom
domain is added, the frontend can be tested at the Workers.dev URL; the API
domain will not resolve until the API is deployed and DNS is configured.

Run `npx cf auth login` once on the deployment machine. Do not commit the
Cloudflare auth config or API tokens. For GitHub-connected deployments, use
the Cloudflare Workers & Pages dashboard and select the `main` branch; set the
build command to `npm ci && npm run build:vinext --workspace @tattoo-ceylon/web`
and the deploy command to `npm run deploy:vinext --workspace @tattoo-ceylon/web`.

The frontend `proxy.ts` sends a per-request nonce-based Content Security Policy.
The root layout is intentionally dynamically rendered so Next.js can attach
the nonce to framework scripts; do not switch these routes to static export or
cache HTML without preserving the per-response nonce. The policy currently
allows inline styles for existing UI styles but does not allow inline scripts.
Check the browser console after frontend deployments for CSP violations and
confirm images, fonts, and API calls still load.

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

### Cloudflare edge rate limits and origin protection

The starter zone-level API rate-limit rules are in
`infra/cloudflare/rate-limits.tf`. Set `cloudflare_zone_id` and
`api_hostname` in a local `terraform.tfvars` (never commit that file), export
`CLOUDFLARE_API_TOKEN` with **Zone WAF Write**, then run:

```powershell
terraform -chdir=infra/cloudflare init
terraform -chdir=infra/cloudflare validate
terraform -chdir=infra/cloudflare plan -var-file=terraform.tfvars
```

Review the plan before applying. Cloudflare has one entry-point ruleset per
phase; Terraform must own/import the existing `http_ratelimit` ruleset rather
than replace rules that another tool manages. The rules provide edge limits
for API uploads, admin API requests, and public gallery requests; adjust
thresholds to observed real usage.

For origin protection independent of the hosting provider's firewall, use a
Cloudflare Tunnel and keep API port 4000 off the public interface. The example
is `infra/cloudflare/cloudflared.yml.example`: create the tunnel and credentials
in Cloudflare, install `cloudflared` on the API host, set `HOST=127.0.0.1`, and
route the API hostname through the tunnel. Ensure the provider firewall does
not expose port 4000. Keep Cloudflare Access policies on both admin paths even
when the tunnel is enabled.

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
9. Verify the frontend's nonce-based Content Security Policy, mobile layouts,
   keyboard navigation, image alt text, loading/error states, and page metadata
   in current desktop and mobile browsers. Do not rely on broad inline-script
   allowances.

## External monitoring and recovery

The repository includes executable operational workflows:

- `.github/workflows/ci.yml` runs tests, type checks, production builds, and
  production dependency audit on pushes and pull requests.
- `.github/workflows/production-smoke.yml` checks the live API and website
  hourly. Set GitHub repository variables `API_BASE_URL` and `WEB_BASE_URL`
  (origins only) to enable it. A smoke check requires API readiness, public
  gallery response, denied anonymous admin API access, homepage availability,
  and an Access denial/redirect for `/admin`.
- `.github/workflows/staging-integration.yml` can be manually run against a
  dedicated staging/test PostgreSQL database and R2 bucket. It checks database
  schema access and performs a temporary R2 put/get/delete round trip.
- `.github/workflows/encrypted-backup.yml` creates daily database and R2
  gallery backups at 02:17 UTC; it can also be started manually. It requires
  `pg_dump` (installed in the workflow), and the following GitHub Actions
  secrets:
  `BACKUP_DATABASE_URL`, `SOURCE_R2_ACCOUNT_ID`, `SOURCE_R2_ACCESS_KEY_ID`,
  `SOURCE_R2_SECRET_ACCESS_KEY`, `SOURCE_R2_BUCKET_NAME`,
  `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`,
  `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_BUCKET_NAME`, and
  `BACKUP_ENCRYPTION_KEY_BASE64`. Set the non-secret repository variable
  `BACKUP_ENCRYPTION_KEY_ID` (for example `v1`). The backup destination account must be
  different from the source account.
  Grant the source credential list/read access to the gallery bucket and the
  backup credential write access only to the backup bucket. The backup job
  reads each source image and writes a copy, so those requests will appear in
  R2 operation metrics; the hourly readiness probe also checks the bucket.

The database dump is encrypted client-side using AES-256-GCM. Gallery objects
are copied one at a time to the separate account, verified by SHA-256, and
listed in a manifest. Generate a 32-byte encryption key using
`node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`;
store it in GitHub Secrets and a separate secure recovery vault. Losing this
key makes database backups unrecoverable. When rotating the key, retain prior
keys in the recovery vault and use the matching key ID and value for the
requested backup's restore. Create a lifecycle rule in the backup
bucket to retain at least 90 days of backups; the workflow deliberately does
not delete old backups.

`.github/workflows/staging-restore-drill.yml` schedules a destructive restore
drill quarterly and can also be run manually. It restores the newest complete
backup and resets the dedicated staging database's `public` schema and the
staging bucket's `gallery/` prefix. Create a dedicated staging/test database
and R2 bucket first, and set these repository secrets:
`RESTORE_TARGET_DATABASE_URL`, `RESTORE_TARGET_R2_ACCOUNT_ID`,
`RESTORE_TARGET_R2_ACCESS_KEY_ID`, `RESTORE_TARGET_R2_SECRET_ACCESS_KEY`,
`RESTORE_TARGET_R2_BUCKET_NAME`, and
`RESTORE_CONFIRM_TARGET_NAME` (exact format
`database-name:bucket-name`). The staging target names must contain
`staging`, `test`, or `restore` as a separate name component (for example
`tattoo-staging-db`). Also configure GitHub variables
`STAGING_API_BASE_URL` and `STAGING_WEB_BASE_URL` so the workflow can smoke-test
the restored app. The workflow's `staging` GitHub Environment should require
approval if you want a human gate before destructive resets.
The target database credential must own the staging `public` schema; the
staging R2 credential needs list/delete/put access under `gallery/`. Keep these
credentials separate from production write credentials.

For a manual restore drill, the command also requires `DATABASE_URL` (production source URL, only used to
block restoring into production), `RESTORE_TARGET_DATABASE_URL`,
`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `BACKUP_R2_ACCOUNT_ID`,
`BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`,
`BACKUP_R2_BUCKET_NAME`, `BACKUP_ENCRYPTION_KEY_ID`,
`BACKUP_ENCRYPTION_KEY_BASE64`, `BACKUP_RUN_ID`,
`RESTORE_CONFIRM_TARGET_NAME`,
`RESTORE_RESET_STAGING=YES`, `RESTORE_TARGET_R2_ACCOUNT_ID`,
`RESTORE_TARGET_R2_ACCESS_KEY_ID`, `RESTORE_TARGET_R2_SECRET_ACCESS_KEY`,
and `RESTORE_TARGET_R2_BUCKET_NAME`. The restore refuses the source database
and source bucket; it restores PostgreSQL in a single transaction and validates
the media checksums. Then point a staging API at the restored database/bucket
and run `npm run ops:smoke` with staging URLs. Do not point a restore drill at
production. If a drill fails partway through, keep the target isolated from
users and repair/retry only after investigating the failure; each rerun resets
the target database schema and gallery bucket prefix.

Readiness endpoints are available at `/api/health/ready` and `/api/health`;
they check PostgreSQL and R2. `/api/health/live` checks only that the process is
responding. The R2 readiness probe uses a bucket metadata request; frequent
host polling may add a small number of R2 operations, so configure probes at a
reasonable interval. The hourly GitHub smoke workflow also calls readiness.

Configure the hosting provider to alert on:

- repeated 5xx responses or `/api/health` failures
- API process restarts
- PostgreSQL storage/connection failures
- R2 upload/download failures
- repeated 401/403 or 429 responses
- failed scheduled backup/smoke workflows (enable GitHub Actions failure
  notifications for repository owners)

Set the GitHub Actions secret `OPERATIONS_ALERT_WEBHOOK` to a Slack-compatible
incoming webhook URL to notify a team channel when CI, smoke, backup,
integration, or restore workflows fail. GitHub Actions logs a warning if it is
unset. Configure Cloudflare and the hosting provider's native alerts for
origin/edge events and service-side incidents; these remain account settings
and must be verified by sending a test notification.

Store monitoring credentials in the monitoring provider, not in the repository.
Set the production health check to `GET /api/health`.

Test a restore to staging at least quarterly and record the time to restore.
Credential rotation and successful live service checks require your external
accounts and GitHub secrets; these cannot be completed from source code alone.
For critical production recovery objectives, prefer managed PostgreSQL
point-in-time recovery as an additional layer; scheduled exports are not a
replacement for provider-native recovery.

The local SQLite database is development-only. It currently contains no gallery
rows in this workspace. Do not delete metadata or R2/local objects until a
database row and its corresponding object have been verified.
