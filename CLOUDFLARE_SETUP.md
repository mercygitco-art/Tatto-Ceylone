

## Current GitHub-connected deployment

Both production services use the `mercygitco-art/Tatto-Ceylone` repository and the `main` branch. Cloudflare builds the `tatto-ceylone` Worker from this repository; Railway's API service auto-deploys when changes are pushed to GitHub. The Railway API build command is defined in the root `railway.json`; let Railpack install dependencies and do not add `npm ci` to the custom build command.

For the temporary provider hostnames, use `https://tatto-ceylone.hirunadakshitha645.workers.dev` for the site and `https://tattoo-ceylonapi-production.up.railway.app` for `NEXT_PUBLIC_API_URL`. These values supersede the earlier custom-domain examples above.
