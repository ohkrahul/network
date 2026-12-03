# TSBI Network

An internal directory for TSBI colleagues: list a business (yours or your family's), a contact you can introduce, or something you know a lot about. Post what you need, get answers in public or in a private chat, and log how it went so the network's impact can be reported.

Next.js (App Router, Cache Components) on Vercel, Neon Postgres for data, Cloudinary for photos, videos and chat files, Better Auth for sign-in (6-digit email codes, @tsbi.in only). Installs as an app (PWA) with push alerts. English and Hindi.

## Run it locally

Needs Node 22+ and Docker.

```bash
npm install
docker run -d --name tsbi-pg -e POSTGRES_PASSWORD=postgres -p 5433:5432 pgvector/pgvector:pg17
node --env-file=.env.local scripts/migrate.mjs     # create the schema
node --env-file=.env.local scripts/check-db.mjs    # database rule checks (rolled back)
MAIL_PROVIDER= npm run dev                          # http://localhost:3000, sign-in codes print to the console
```

Sign in with any `@tsbi.in` address. With `MAIL_PROVIDER` empty, the 6-digit code is printed in the terminal instead of emailed.

To make someone a concierge (admin):

```sql
update profiles set is_admin = true where email = 'name@tsbi.in';
```

## Schema changes

Add a numbered file to `db/migrations/` and apply it locally:

```bash
node --env-file=.env.local scripts/migrate.mjs
```

Production (Neon) applies it by itself: every production deploy runs `scripts/migrate.mjs` before `next build` (see `buildCommand` in `vercel.json`). If a migration fails, the build fails and the live site stays on the previous version. Preview deploys skip it. Each migration runs once, in its own transaction, so write them to be safe on live data (add columns as nullable or with defaults, backfill in the same file).

## Environment variables

Put these in `.env.local` locally and in the Vercel project settings for deployments. Never commit them.

| Name | What it is |
|---|---|
| `DATABASE_URL` | Postgres connection string (set by the Neon integration on Vercel) |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Sign-in session secret and the site's public URL |
| `CLOUDINARY_URL` | `cloudinary://<key>:<secret>@<cloud>`; the key needs upload (create) permission. Empty = uploads are hidden. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push keys (`npx web-push generate-vapid-keys`) |
| `APP_URL` | Public URL of the site, used in email links |
| `MAIL_PROVIDER`, `MAIL_FROM`, `OUTLOOK_SMTP_*` / `GMAIL_SMTP_*` | Mailbox that sends sign-in codes, alerts and the Monday digest. Empty = print to the console. |
| `AI_ENABLED` | `1` turns on smart search, auto-category and "Write it for me" via the Vercel AI Gateway (needs billing on the Vercel team). Off by default. |

## Where things are

- `db/migrations/` – schema, rules that must always hold (company emails only, consent), search and report functions
- `scripts/check-db.mjs` – checks for those rules
- `app/actions.ts` – every server action; who may do what is checked in each query
- `app/(app)/` – the signed-in pages; `app/api/pulse` and `app/api/chats/[id]` – polled for alerts and chat messages
- `app/api/digest/route.ts` – Monday 9:00 IST digest, run by Vercel Schedules (`vercel.json`)
- `lib/notify.ts` + `app/api/queues/email` – alert and digest emails: written to `email_outbox`, queued on Vercel Queues at 25 a minute (under Outlook's limit), sent once each with retries. Sign-in codes are sent straight away.
- `lib/i18n.ts` – English and Hindi text
