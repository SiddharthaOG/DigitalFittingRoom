# Backend deployment and monitoring

## Render deployment

The backend is configured as a Docker web service in `render.yaml`. Create or sync the Blueprint in Render and set these environment variables in the service dashboard:

- `DATABASE_URL`: Neon pooled connection string.
- `CLOTHSY_API_KEY`: secret Clothsy API key. Add it in **Render → dfr-backend → Environment**; never commit it or expose it to the browser.
- `USE_MOCK_CLOTHSY=true`: keep provider calls mocked by default. Set to `false` only after the Clothsy key and provider integration are validated.
- `CLOTHSY_BASE_URL=https://api.clothsyai.fabricvton.com`: provider API origin.
- `CORS_ORIGINS`: JSON array of allowed frontend origins. The wildcard is for development only; replace it with the production Vercel origin before launch.

Save changes and let Render redeploy. The health check path is `/health`.

## UptimeRobot

1. Create an HTTP(s) monitor in UptimeRobot.
2. Set the URL to `https://YOUR-RENDER-SERVICE.onrender.com/health`.
3. Use a 5-minute interval (or the shortest interval permitted by your UptimeRobot plan).
4. Expect HTTP `200` with `{ "status": "ok" }`.

A periodic ping may reduce free-instance idle sleeping, but it is not a guarantee against platform sleep, restarts, maintenance, or cold starts. Confirm the current Render free-plan policy before relying on uptime monitoring.

## Clothsy feature flag

Mock mode is enabled by default. Real mode requires `CLOTHSY_API_KEY` and uses the server-side `ClothsyClient`; never place the key in frontend environment variables. The try-on route currently interprets `garment_id` as an already-uploaded Clothsy image ID. The catalogue flow must upload garment images first and send the returned ID.

The schema migration `migration_clothsy_tryon_id.sql` must be applied to Neon before deploying this branch in real mode.
