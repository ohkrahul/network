'use client'

import { useActionState, useState } from 'react'
import { FlagIcon } from 'lucide-react'
import { toast } from 'sonner'
import { reportContent, type Result } from '@/app/actions'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

/** Report a chat, a post or an answer (link: /chats/…, /requests/… or /requests/…#reply-…) to the concierge. */
export function ReportDialog(props: { link: string; labels: Record<'report' | 'report_ph' | 'reported', string>; compact?: boolean }) {
  const { labels: l } = props
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState(async (prev: Result, f: FormData) => {
    const r = await reportContent(prev, f)
    if (r?.ok) {
      setOpen(false)
      toast(l.reported)
    }
    return r
  }, null)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {props.compact ? (
          <button type="button" className="inline-flex items-center gap-1 text-muted-foreground hover:text-destructive">
            <FlagIcon className="size-3.5" aria-hidden /> {l.report}
          </button>
        ) : (
          <Button variant="ghost" size="icon" aria-label={l.report} title={l.report}>
            <FlagIcon />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{l.report}</DialogTitle>
        </DialogHeader>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="link" value={props.link} />
          <Textarea name="reason" rows={4} required maxLength={1000} placeholder={l.report_ph} aria-label={l.report_ph} />
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {l.report}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
