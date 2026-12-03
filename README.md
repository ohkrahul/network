# TSBI Network

An internal directory for TSBI colleagues: list a business (yours or your family's), a contact you can introduce, or something you know a lot about. Post what you need, get answers in public or in a private chat, and log how it went so the network's impact can be reported.

Next.js (App Router, Cache Components) + Supabase (Postgres, Auth, Realtime, Storage, pgvector) on Vercel. Installs as an app (PWA) with push alerts. English and Hindi.

## Run it locally

Needs Node 22+ and Docker.

```bash
npm install
npx supabase start          # local Postgres, Auth, Storage, Realtime, Mailpit
npx supabase test db        # row-level security and logic tests (pgTAP)
npm run dev                 # http://localhost:3000
```

Sign in with any `@tsbi.in` address. Locally, sign-in codes and app emails land in Mailpit at http://127.0.0.1:54324.

To make someone a concierge (admin):

```sql
update public.profiles set is_admin = true where email = 'name@tsbi.in';
```

## Environment variables

Put these in `.env.local` locally and in the Vercel project settings for deployments. Never commit them.

| Name | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase project URL and publishable key |
| `SUPABASE_SECRET_KEY` | Supabase secret key (server only: alerts, digest, account deletion) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push keys (`npx web-push generate-vapid-keys`) |
| `APP_URL` | Public URL of the site, used in email links |
| `MAIL_PROVIDER`, `MAIL_FROM`, `OUTLOOK_SMTP_*` / `GMAIL_SMTP_*` | Mailbox the app sends alerts and the Monday digest from. Empty = emails print to the server console. |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway (smart search, auto-category, "Write it for me"). Empty = keyword search only. Not needed on Vercel, which uses OIDC. |

## Where things are

- `supabase/migrations/` – schema, row-level security, storage buckets, search and report functions
- `supabase/tests/` – pgTAP tests for who can see and change what
- `app/(app)/` – the signed-in pages; `app/actions.ts` – every server action
- `app/api/digest/route.ts` – Monday 9:00 IST digest, run by Vercel Schedules (`vercel.json`)
- `lib/i18n.ts` – English and Hindi text
