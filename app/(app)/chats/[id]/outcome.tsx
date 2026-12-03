'use client'

import { useActionState, useEffect, useState } from 'react'
import { FlagIcon } from 'lucide-react'
import { toast } from 'sonner'
import { reportChat, setOutcome } from '@/app/actions'
import { inr, type Key } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

// Quick value bands (midpoints) so nobody has to work out an exact figure.
const BANDS = [
  { label: '< ₹5k', value: 2500 },
  { label: '₹5–25k', value: 15000 },
  { label: '₹25k–1L', value: 60000 },
  { label: '₹1–5L', value: 300000 },
  { label: '₹5L+', value: 500000 },
]

export function Outcome(props: {
  connectionId: string
  status: string
  iAmAsker: boolean
  otherName: string
  recommendLabel: string
  defaults: { value: number | null; saved: number | null; recommend: boolean; testimonial: string | null }
  labels: Record<Key, string>
}) {
  const { connectionId, labels: l } = props
  const [state, action, pending] = useActionState(setOutcome, null)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(props.defaults.value?.toString() ?? '')
  useEffect(() => {
    if (state?.ok) setOpen(false)
    if (state?.error) toast.error(state.error)
  }, [state])

  const Quick = ({ status, label }: { status: string; label: string }) => (
    <form action={action}>
      <input type="hidden" name="connection_id" value={connectionId} />
      <input type="hidden" name="status" value={status} />
      <Button variant={props.status === status ? 'secondary' : 'outline'} disabled={pending}>
        {label}
      </Button>
    </form>
  )

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/70 p-3">
      <span className="mr-1 text-sm font-medium">{l.how_did_it_go}</span>
      {props.status !== 'introduced' && (
        <Badge className={props.status === 'closed_won' ? 'bg-leaf text-white' : ''} variant={props.status === 'closed_won' ? 'default' : 'outline'}>
          {l[`status_${props.status}` as Key]}
          {props.status === 'closed_won' && props.defaults.value ? ` · ${inr(props.defaults.value)}` : ''}
        </Badge>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button className="bg-leaf hover:bg-leaf/85">{l.deal_done}</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{l.deal_done}</DialogTitle>
            <DialogDescription>{l.rough_ok}</DialogDescription>
          </DialogHeader>
          <form action={action} className="grid gap-4">
            <input type="hidden" name="connection_id" value={connectionId} />
            <input type="hidden" name="status" value="closed_won" />
            <div className="grid gap-2">
              <Label htmlFor="value">{l.deal_value}</Label>
              <div className="flex flex-wrap gap-2">
                {BANDS.map((b) => (
                  <Button key={b.value} type="button" size="sm" variant={value === String(b.value) ? 'secondary' : 'outline'} onClick={() => setValue(String(b.value))}>
                    {b.label}
                  </Button>
                ))}
              </div>
              <Input id="value" name="value" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="saved">{l.saved_amount}</Label>
              <Input id="saved" name="saved" inputMode="numeric" defaultValue={props.defaults.saved ?? ''} />
            </div>
            {props.iAmAsker && (
              <>
                <label className="flex items-center gap-3">
                  <Checkbox name="recommend" defaultChecked={props.defaults.recommend} />
                  {props.recommendLabel}
                </label>
                <Textarea name="testimonial" rows={2} maxLength={280} defaultValue={props.defaults.testimonial ?? ''} placeholder={l.testimonial_ph} aria-label={l.testimonial_ph} />
              </>
            )}
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {l.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Quick status="talking" label={l.still_talking} />
      <Quick status="closed_lost" label={l.didnt_happen} />
    </div>
  )
}

export function ReportDialog({ connectionId, labels: l }: { connectionId: string; labels: Record<Key, string> }) {
  const [state, action, pending] = useActionState(reportChat, null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (state?.ok) {
      setOpen(false)
      toast(l.reported)
    }
  }, [state, l.reported])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={l.report} title={l.report}>
          <FlagIcon />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{l.report}</DialogTitle>
        </DialogHeader>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="connection_id" value={connectionId} />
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
