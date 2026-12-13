# Norey API

The backend of the Norey Wedding Podcast website: site text, packages, photos, the booking calendar and booking requests. The public website ([noreyweb](https://github.com/noreyofficail/noreyweb)) reads everything from here, and the admin ([admin](https://github.com/noreyofficail/admin)) edits it through the `/v1/auth` and `/v1/admin` routes.

Stack: Node 22+, Hono, PostgreSQL (Drizzle), S3-compatible storage for photos, nodemailer for booking alerts.

## Endpoints

| | |
|---|---|
| `GET /health` | `{"status":"ok"}` when the database answers |
| `GET /v1/site` | Site text, photos and active packages |
| `GET /v1/availability?month=YYYY-MM` | Days that can't be requested (no names or details) |
| `POST /v1/bookings` | A booking request. It is limited to 5 an hour per visitor and alerts by email/Telegram |
| `/v1/auth/*` | Admin sign-in, sign-out, `me` and password change. A session cookie; only from `ADMIN_URL` |
| `/v1/admin/*` | Bookings, calendar, packages, photos and site text for the admin. Signed-in only; changes only from `ADMIN_URL` |

## Local development

```bash
cp .env.example .env              # then set WEB_PROXY_SECRET (openssl rand -hex 32)
docker compose up -d              # PostgreSQL on :5436, RustFS (S3) on :9030
npm ci
npm run setup                     # migrations, bucket, starting content and photos
npm run dev                       # http://127.0.0.1:4200
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`. The tests use a separate `norey_test` database and need the compose services running.

## Deploying

See [deploy/aletcloud-apps.md](deploy/aletcloud-apps.md). The Docker image runs migrations on start; `SEED_ON_START=true` fills an empty database on the first deploy.

## Photos

`seed/stock/` holds the starting photos, licensed from Unsplash and Pexels (see `seed/stock/CREDITS.md`). The people in them are models, not Norey clients.
