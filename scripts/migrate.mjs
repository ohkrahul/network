// Applies db/migrations/*.sql in name order, each once, each in its own transaction.
// Local:      node --env-file=.env.local scripts/migrate.mjs
// Production: runs on every Vercel production deploy, before `next build` (vercel.json buildCommand).
//             A failed migration fails the build, so the live version stays as it was.
import fs from 'node:fs'
import pg from 'pg'

if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log(`migrate: skipped (${process.env.VERCEL_ENV} deploy; only production deploys change the database)`)
  process.exit(0)
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL })
await db.connect()
await db.query('select pg_advisory_lock(7317001)') // two deploys at once take turns; released when the connection ends
await db.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())')
const done = new Set((await db.query('select name from schema_migrations')).rows.map((r) => r.name))

for (const name of fs.readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(name)) continue
  try {
    await db.query('begin')
    await db.query(fs.readFileSync(`db/migrations/${name}`, 'utf8'))
    await db.query('insert into schema_migrations (name) values ($1)', [name])
    await db.query('commit')
    console.log('applied', name)
  } catch (e) {
    await db.query('rollback')
    console.error('FAILED', name, e.message)
    process.exitCode = 1
    break
  }
}
await db.end()
