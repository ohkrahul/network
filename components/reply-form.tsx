'use client'

import { useActionState, useEffect, useRef } from 'react'
import { postReply } from '@/app/actions'
import { t, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

export function ReplyForm(props: { requestId: string; lang: Lang; myListings: { id: string; title: string }[]; discussion?: boolean }) {
  const { lang } = props
  const [state, action, pending] = useActionState(postReply, null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state?.ok) form.current?.reset()
  }, [state])

  return (
    <form ref={form} action={action} className="grid gap-3 rounded-xl border p-4">
      <input type="hidden" name="request_id" value={props.requestId} />
      <label htmlFor="answer" className="sr-only">
        {t(lang, 'answer')}
      </label>
      <Textarea id="answer" name="body" rows={3} required maxLength={2000} placeholder={t(lang, props.discussion ? 'discussion_ph' : 'answer_ph')} />
      <div className="flex flex-wrap items-center gap-3">
        {props.myListings.length > 0 && (
          <select
            name="listing_id"
            aria-label={t(lang, 'my_listings')}
            className="h-10 max-w-full rounded-lg border border-input bg-background px-3 text-sm"
            defaultValue=""
          >
            <option value="">{t(lang, 'my_listings')}: —</option>
            {props.myListings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        )}
        <Button type="submit" disabled={pending} className="ml-auto">
          {t(lang, 'post_answer')}
        </Button>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  )
}
