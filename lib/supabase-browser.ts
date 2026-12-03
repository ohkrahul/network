import { createBrowserClient } from '@supabase/ssr'

/** Supabase in the browser: sign-in, uploads and live updates. A singleton per tab. */
export const browserDb = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)
