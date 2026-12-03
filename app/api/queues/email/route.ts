import { handleCallback } from '@vercel/queue'
import { deliverEmail } from '@/lib/notify'

// Worker for the "emails" queue (trigger in vercel.json). The message is only an outbox row id;
// the email itself is read from the database, so a forged message can't make one up.
// Retries back off 1, 2, 4, 8, 15 minutes, then give up (the row keeps last_error).
export const POST = handleCallback<{ id?: unknown }>(
  async ({ id }) => {
    if (typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) await deliverEmail(id)
  },
  {
    retry: (_error, meta) =>
      meta.deliveryCount >= 6 ? { acknowledge: true } : { afterSeconds: Math.min(900, 60 * 2 ** (meta.deliveryCount - 1)) },
  },
)
