

## Current GitHub-connected deployment

Both production services use the `mercygitco-art/Tatto-Ceylone` repository and the `main` branch. Cloudflare builds the `tatto-ceylone` Worker from this repository; Railway's API service auto-deploys when changes are pushed to GitHub. The Railway API build command is defined in the root `railway.json`; let Railpack install dependencies and do not add `npm ci` to the custom build command.

For the temporary provider hostnames, use `https://tatto-ceylone.hirunadakshitha645.workers.dev` for the site and `https://tattoo-ceylonapi-production.up.railway.app` for `NEXT_PUBLIC_API_URL`. These values supersede the earlier custom-domain examples above.

## Admin access

The Cloudflare Access application `Tattoo Ceylon Admin` protects
`tatto-ceylone.hirunadakshitha645.workers.dev/admin*`. Its allow policy should
contain only the intended admin email address(es). This path covers both the
admin page and its same-origin admin API proxy; the public gallery remains
available without Access authentication.

The web Worker forwards the Access JWT and original website origin to the
Railway API for admin requests. Set the API's `ACCESS_AUD` to the audience tag
for this Access application, and keep `ACCESS_TEAM_DOMAIN` and `ADMIN_EMAIL`
aligned with the Access team and allow policy. Do not enable local admin auth
in production.
