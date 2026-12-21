# Tatto Ceylone
This Repo For Yasheera Site for His Tatto Shop

## Development

```powershell
npm install
npm run dev
npm run typecheck
npm run build
```

The API test suite is run with:

```powershell
npm test --workspace @tattoo-ceylon/api
```

## Before production deployment

Follow [CLOUDFLARE_SETUP.md](CLOUDFLARE_SETUP.md) and complete the production
checklist. The API refuses to start if production database, R2, and
Cloudflare Access settings are missing. Keep `LOCAL_ADMIN_AUTH` and
`LOCAL_GALLERY_STORAGE` disabled outside local development.
