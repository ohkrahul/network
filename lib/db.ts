import 'server-only'
import { Pool, types } from 'pg'

// Counts and identity ids come back as numbers (all far below 2^53), timestamps as ISO strings.
types.setTypeParser(20, Number)
types.setTypeParser(1184, (v) => new Date(v).toISOString())

// ponytail: one small pool per function instance over Neon's pooled URL; add attachDatabasePool
// from @vercel/functions if idle connections ever pile up.
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })

/** sql`select … where id = ${id}` returns the rows. Values always go as parameters, never into the text. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sql<T = any>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
  const text = strings.reduce((q, s, i) => `${q}$${i}${s}`)
  return (await pool.query(text, values)).rows as T[]
}
