import 'server-only'
import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins/email-otp'
import { nextCookies } from 'better-auth/next-js'
import { after } from 'next/server'
import { pool } from './db'
import { sendEmail } from './notify'

const origins = [process.env.APP_URL, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter(Boolean)
  .map((u) => (u!.startsWith('http') ? u! : `https://${u}`))

// Sign-in is a 6-digit code to a @tsbi.in inbox. No passwords. The database also refuses any
// other domain (db/migrations: tsbi_only), so this is enforced twice.
export const auth = betterAuth({
  database: pool,
  trustedOrigins: origins,
  advanced: { database: { generateId: 'uuid' } },
  rateLimit: { storage: 'database' }, // shared across serverless instances
  session: { expiresIn: 60 * 60 * 24 * 30, cookieCache: { enabled: true, maxAge: 5 * 60 } },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 10 * 60,
      allowedAttempts: 5,
      storeOTP: 'hashed',
      async sendVerificationOTP({ email, otp }) {
        if (!email.toLowerCase().endsWith('@tsbi.in')) return // never mail codes outside the company
        after(() =>
          sendEmail(
            email,
            `${otp} is your TSBI Network sign-in code`,
            `Your TSBI Network sign-in code is ${otp}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
          ).catch((e) => console.error('sign-in email failed', e)),
        )
      },
    }),
    nextCookies(), // keep last: lets Server Actions set the session cookie
  ],
})
