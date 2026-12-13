# Deploying Norey on AletCloud app hosting (no server)

Each repo becomes its own AletCloud **app**. AletCloud builds the repo, runs it and serves it over HTTPS. There is no server, disk or shell to look after: bookings and site text live in a managed PostgreSQL database, photos in a bucket.

| App name | Repo | Type | Now? |
|---|---|---|---|
| `norey-api` | noreyofficail/backend | Web service | yes |
| `noreyweb` | noreyofficail/noreyweb | Web service | yes |
| `norey-admin` | noreyofficail/admin | Web service | yes (its own project) |

Booking requests are kept in the database and shown in the admin (step 5). The email or Telegram alert (step 3) is how Yeron hears about a new one.

**For every app:**
- Route path: `/`.
- No port setting is needed. Both apps listen on the `PORT` AletCloud sets.
- Either build method works: the repo's Dockerfile, or Cloud Native Buildpacks with `BP_NODE_RUN_SCRIPTS=build`.
- Link the database and the bucket to `norey-api` only. The website has no database.
- Run **one instance** of each app. Two API copies would seed and migrate at the same time on the first deploy, and each website copy keeps its own cache.

**Addresses.** There is no domain yet, so each app gets an address from AletCloud, such as `https://<something>.app.aletcloud.com`. Don't guess it: on LENS the expected address was wrong. Copy the address each app shows in the console. Write the addresses without a trailing slash.

## 0. Before you start: make the secrets

On your computer, run this twice and keep the two values in a private note (never in chat, email or the repos):

```bash
openssl rand -hex 32
```

- The first value is **WEB_PROXY_SECRET**. The API and the website must have the same value. The website's server uses it when it passes a visitor's booking to the API.
- The second value is **REVALIDATE_SECRET**. The website and the API must have the same value. The API uses it to refresh the website after an edit in the admin.

## 1. Database and bucket

1. **Database:** create a PostgreSQL database (latest version) named `norey-db`.
   - The free *Solo* plan works to start. It has no backups and a 10-connection limit.
   - *Pro* adds backups. It is recommended once real bookings arrive.
2. **Bucket:** create a bucket, e.g. `norey-media`, with **Public read** turned on. AletCloud may add a prefix to the name; that's fine.

## 2. Create both apps first, so you know the addresses

1. Create `norey-api` from the `noreyofficail/backend` repo, as a web service.
2. Create `noreyweb` from the `noreyofficail/noreyweb` repo, as a web service.
3. Write down both addresses AletCloud shows. Below, they are called `<API address>` and `<website address>`.

If the console only shows the address after the first deploy, deploy each app once and expect that first try to fail (missing variables), then continue.

## 3. API: `norey-api`

1. **Link:** link `norey-db`, which sets `DATABASE_URL`. Link the bucket, which sets `AWS_*` and `S3_BUCKET`; the API reads those names directly.
2. **Environment variables:**

   ```
   WEB_URL=<website address>
   WEB_PROXY_SECRET=<first secret>
   TRUSTED_PROXY_HOPS=1
   DATABASE_SSL=prefer
   DATABASE_POOL_MAX=5
   SEED_ON_START=true
   BP_NODE_RUN_SCRIPTS=build
   ```

   - `WEB_URL` must be a full address. Use the website's, so a browser on any other site is refused.
   - `TRUSTED_PROXY_HOPS=1` means one proxy (AletCloud's router) sits in front. Keep it at 1, the same on both apps. A higher number than the real proxies lets visitors pick their own address; 0 puts everyone under one limit.
   - `DATABASE_SSL=prefer` uses TLS when the database offers it.
   - `DATABASE_POOL_MAX=5` is because the Solo database allows 10 connections.
   - `SEED_ON_START=true` is for the first deploy only (see step 6).
   - `BP_NODE_RUN_SCRIPTS=build` is needed only if AletCloud uses buildpacks; it is harmless with the Dockerfile.

3. **Booking alerts by email:** type the mail server values into the same screen:

   ```
   SMTP_HOST=<mail server, e.g. smtp.gmail.com or the mailbox provider's>
   SMTP_PORT=587
   SMTP_USER=<mailbox login>
   SMTP_PASS=<mailbox password or app password>
   MAIL_FROM=Norey bookings <the same mailbox address>
   BOOKING_ALERT_TO=<the address that should receive booking alerts>
   ```

   - Use port `465` if the provider says SSL rather than STARTTLS.
   - For Gmail, use an **app password** (Google Account → Security → App passwords), not the normal password.
   - **Ask AletCloud support first** whether apps may make outbound SMTP connections (ports 587 and 465). Many hosts block them to stop spam.
   - A booking is saved whether or not the email goes out. Each booking records `"email": "sent"`, `"failed"` or `"off"`.
   - **Without an alert, a new booking only shows when someone opens the admin.** If neither email nor Telegram is set, the API log says `booking alerts are off` at start. Don't open the site to the public until a test booking's alert has actually arrived.

   **Recommended, Telegram as well:** it goes over HTTPS, so it still works if AletCloud blocks mail. Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (a bot from @BotFather and the chat it should post to).

4. **Deploy.** On start, the container:
   - applies database migrations (every deploy);
   - because of `SEED_ON_START=true`, does two things: makes the bucket's photos publicly readable, and fills the empty database with the site's text, the three packages and the 20 photos (it skips anything that already exists).
5. **Check:**
   - `<API address>/health` shows `{"status":"ok",…}`.
   - `<API address>/v1/site` lists 3 packages and photo addresses starting with `https://s3.aletcloud.com/`.
   - Open one photo address. It should show the image, not "Access Denied".
6. **After the first successful deploy:** set `SEED_ON_START=false` (or delete it) and redeploy.

**Photos show "Access Denied".** Turn on **Public read** for the bucket in the storage console. The API tries to do this itself, but some storage keys are not allowed to.

**Photos load from the wrong address.** The API assumes the bucket's public address is `<endpoint>/<bucket>`, e.g. `https://s3.aletcloud.com/norey-media`. If AletCloud shows a different public URL, set `S3_PUBLIC_URL` to it and redeploy. Only each photo's key is saved, so this can be changed at any time; then refresh the website (see Releases).

## 4. Website: `noreyweb`

1. **Environment variables:**

   ```
   API_URL=<API address>
   WEB_PROXY_SECRET=<first secret, same as the API>
   REVALIDATE_SECRET=<second secret>
   TRUSTED_PROXY_HOPS=1
   BP_NODE_RUN_SCRIPTS=build
   ```

   - All of these are read when the site runs, not when it is built, so changing one only needs a restart or redeploy.
   - `BP_NODE_RUN_SCRIPTS=build` is only needed with buildpacks.
   - If the app settings ask for a health check path, use `/api/health`. It answers without calling the API, so an API outage doesn't restart the website.

2. **Deploy** after the API is healthy. The site reads its text, packages and photos from the API.
3. **Check:**
   - The home page, `/packages`, `/packages/hubii`, `/how-it-works`, `/who-sits-down`, `/planners` and `/questions` all open, with photos.
   - The 3D studio on the home page loads.
   - Book a test date through **Book your date**. The thank-you screen shows a reference like `NR-K7P4Q`, and the alert email arrives.
   - Check that each visitor gets their own limit. Choose "We haven't set a date yet" and send 5 more from your phone on wifi; the next one says to wait. Then switch the phone to mobile data and send one more. It must go through. If it also says to wait, everyone shares one limit: check that `WEB_PROXY_SECRET` is identical on both apps and `TRUSTED_PROXY_HOPS=1`.
   - These are real bookings and alerts. Mark them **Cancelled** in the admin.

**The calendar says "We couldn't check this month just now", or sending says "We could not send your request".** The website can't reach the API:
- check `API_URL`, which needs `https://` and no trailing slash;
- check that `<API address>/health` answers.

**After a few bookings from different people, everyone gets "Too many requests from this connection".** `WEB_PROXY_SECRET` differs between the two apps. The API then can't tell visitors apart, so they all share one limit of 5 bookings an hour. Make the two values identical and redeploy both.

## 5. Admin: `norey-admin`

The admin is a separate app (its own AletCloud project, so its own address). It is only pages; everything it shows and saves goes through the API, which checks the sign-in on every request.

1. **Create** `norey-admin` from the `noreyofficail/admin` repo, as a web service, and note its address (`<admin address>`).
   - The build has the API and website addresses compiled in. Without `VITE_API_URL` / `VITE_WEB_URL` at build time it uses `https://norey-api.app.aletcloud.com` and `https://norey.app.aletcloud.com` (see `vite.config.ts`). AletCloud does not pass app variables to the build, so change those defaults in the repo if the addresses change.
   - Health check path, if asked: `/healthz`.
2. **API variables:** add these to `norey-api`, keeping everything already there:

   ```
   ADMIN_URL=<admin address>
   WEB_REVALIDATE_URL=<website address>/api/revalidate
   REVALIDATE_SECRET=<second secret, same as the website>
   ```

   - `ADMIN_URL` switches the admin on. The API only accepts sign-ins and changes from a page at exactly this address.
   - Without `WEB_REVALIDATE_URL` and `REVALIDATE_SECRET`, edits are saved but the website keeps showing its cached copy.
3. **Yeron's account.** For one deploy, also set:

   ```
   SEED_ON_START=true
   SEED_ADMIN_EMAIL=<Yeron's email>
   SEED_ADMIN_PASSWORD=<at least 12 characters>
   ```

   It only creates the account when there is no admin yet. After the deploy, set `SEED_ON_START=false`, delete `SEED_ADMIN_PASSWORD`, and redeploy. Yeron should then change the password under **Password** in the admin.
4. **Check:**
   - `<admin address>` opens the sign-in page.
   - Signing in shows Bookings. A wrong password says "That email and password don't match"; ten wrong tries lock that connection for 15 minutes.
   - Change a package's line and save. Reload the website's package page twice; the second load shows the change.

**Sign-in says "This request did not come from the Norey admin".** `ADMIN_URL` on the API is not exactly the admin's address (scheme, no trailing slash).

**Every page says "Can't reach the server".** The admin was built for a different API address than the API's real one. Check the build log line `[norey-admin] API …`.

## Releases

- **Automatic deploys:** pushing to `main` on GitHub redeploys that app, if auto-deploy is on in the app settings. Otherwise press **Deploy**.
- **Migrations:** they run automatically when the new API version starts.
- **Rollback:** redeploy the previous commit from the app's deploy history.
- **The website caches the API's data** until the API asks it to refresh, which it does after every save in the admin. After a refresh, the first visit still gets the old copy while the new one is fetched; the visits after it see the change. To refresh by hand:

  ```bash
  curl -X POST -H "Authorization: Bearer <second secret>" <website address>/api/revalidate
  ```

## Later: domain

- **Domain:** in each app's settings, add the domain and create the DNS records AletCloud shows. If the domain goes through Cloudflare's proxy (orange cloud), set `TRUSTED_PROXY_HOPS=2` on both apps, or every visitor shares one booking limit. Then:
  - set `WEB_URL` on the API to the website's new address;
  - set `API_URL` on the website to the API's new address;
  - set `ADMIN_URL` and `WEB_REVALIDATE_URL` on the API to the new addresses;
  - rebuild the admin with `VITE_API_URL` and `VITE_WEB_URL` set (its build has the old addresses compiled in);
  - redeploy all three.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| API log: `Invalid environment variables` | A variable from step 3 is missing or too short; the log names it |
| API log: connection or TLS errors | Check the database is linked; `DATABASE_SSL=prefer` falls back to a plain connection inside AletCloud's network |
| `too many connections` | Lower `DATABASE_POOL_MAX`, or move to the Pro database |
| API log: `booking alert by email failed` | SMTP values are wrong, or AletCloud blocks outbound mail (ask support) |
