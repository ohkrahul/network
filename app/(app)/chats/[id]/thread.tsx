'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { CheckIcon, FileTextIcon, IndianRupeeIcon, Loader2Icon, PaperclipIcon, SendIcon } from 'lucide-react'
import { acceptQuote, markChatRead, mediaTicket, sendMessage } from '@/app/actions'
import { tooBig, upload } from '@/lib/upload'
import { inr, type Key } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export type Message = {
  id: number
  connection_id: string
  sender_id: string | null
  kind: 'text' | 'quote' | 'file'
  body: string
  quote_amount_inr: number | null
  quote_timeline: string | null
  quote_accepted_at: string | null
  attachment_path: string | null
  created_at: string
}

export function Thread(props: {
  connectionId: string
  uid: string
  initial: Message[]
  fileUrls: Record<string, string>
  labels: Record<Key, string>
}) {
  const { connectionId, uid, labels: l } = props
  const [messages, setMessages] = useState(props.initial)
  const [urls, setUrls] = useState(props.fileUrls)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState<string | null>(null)
  const [sending, start] = useTransition()
  const bottom = useRef<HTMLDivElement>(null)
  const lastId = useRef(props.initial.at(-1)?.id ?? 0)

  // Near-live: ask for anything newer every 3 seconds while this tab is visible.
  // ponytail: polling, no socket; move to a realtime service if chats ever need sub-second delivery.
  const poll = useCallback(async () => {
    const res = await fetch(`/api/chats/${connectionId}?after=${lastId.current}`, { cache: 'no-store' })
    if (!res.ok) return
    const d: { messages: Message[]; accepted: number[]; urls: Record<string, string> } = await res.json()
    if (d.messages.length) {
      lastId.current = d.messages.at(-1)!.id
      setUrls((u) => ({ ...u, ...d.urls }))
      if (d.messages.some((m) => m.sender_id !== uid)) markChatRead(connectionId)
    }
    const accepted = new Set(d.accepted)
    setMessages((all) => {
      const known = new Set(all.map((m) => m.id))
      const merged = [...all, ...d.messages.filter((m) => !known.has(m.id))]
      return merged.map((m) => (accepted.has(m.id) && !m.quote_accepted_at ? { ...m, quote_accepted_at: 'yes' } : m))
    })
  }, [connectionId, uid])

  useEffect(() => {
    markChatRead(connectionId)
    const timer = setInterval(() => document.visibilityState === 'visible' && poll(), 3000)
    const onShow = () => document.visibilityState === 'visible' && poll()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [connectionId, poll])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' }) // braces: newer browsers return a Promise here
  }, [messages.length])

  function send(m: Parameters<typeof sendMessage>[1]) {
    setError('')
    start(async () => {
      const res = await sendMessage(connectionId, m)
      if (!res.ok) setError(l.error_generic)
      else await poll()
    })
  }

  async function attach(file: File | undefined) {
    if (!file) return
    if (tooBig(file)) return setError(l.file_too_big)
    setError('')
    setUploading(file.name)
    try {
      const ticket = await mediaTicket({ chat: connectionId })
      if (!ticket) return setError(l.error_generic)
      send({ kind: 'file', path: await upload(file, ticket), body: file.name.slice(0, 200) })
    } catch {
      setError(l.error_generic)
    } finally {
      setUploading(null)
    }
  }

  const time = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <>
      <ol className="flex flex-col gap-3 py-6" aria-live="polite">
        {messages.map((m) => {
          const mine = m.sender_id === uid
          return (
            <li key={m.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[70%]',
                  mine ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-secondary',
                  m.kind === 'quote' && 'border-2 border-marigold bg-accent text-accent-foreground',
                  m.kind === 'file' && !m.attachment_path?.startsWith('raw/') && 'bg-transparent p-0 sm:max-w-sm',
                )}
              >
                {m.kind === 'quote' && (
                  <div className="mb-1">
                    <p className="text-sm font-medium">{l.quote}</p>
                    <p className="text-2xl font-bold">{inr(m.quote_amount_inr)}</p>
                    {m.quote_timeline && <p className="text-sm">{m.quote_timeline}</p>}
                  </div>
                )}
                {m.kind === 'file' && m.attachment_path && (
                  <FilePreview ref_={m.attachment_path} url={urls[m.attachment_path]} name={m.body} />
                )}
                {m.kind !== 'file' && m.body && <p className="whitespace-pre-line break-words">{m.body}</p>}
                {m.kind === 'quote' &&
                  (m.quote_accepted_at ? (
                    <p className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-leaf">
                      <CheckIcon className="size-4" /> {l.accepted}
                    </p>
                  ) : (
                    !mine && (
                      <Button size="sm" className="mt-2" onClick={() => start(() => acceptQuote(m.id))} disabled={sending}>
                        {l.accept_quote}
                      </Button>
                    )
                  ))}
              </div>
              <time dateTime={m.created_at} className="mt-1 px-1 text-xs text-muted-foreground">
                {time(m.created_at)}
              </time>
            </li>
          )
        })}
      </ol>
      <div ref={bottom} />

      <form
        className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 border-t bg-background px-4 py-3 sm:mx-0 sm:rounded-xl sm:border lg:bottom-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          send({ kind: 'text', body: text })
          setText('')
        }}
      >
        {error && (
          <p role="alert" className="mb-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {uploading && (
          <p role="status" className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin text-primary" aria-hidden />
            {l.uploading.replace('{name}', uploading)}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label
            className={cn('inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-muted', uploading && 'pointer-events-none opacity-50')}
            title={l.attach}
          >
            <PaperclipIcon className="size-5" />
            <span className="sr-only">{l.attach}</span>
            <input
              type="file"
              accept="image/*,video/*,application/pdf"
              disabled={Boolean(uploading)}
              className="sr-only"
              onChange={(e) => {
                attach(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <QuoteDialog labels={l} onSend={(amount, timeline, body) => send({ kind: 'quote', amount, timeline, body })} />
          <label htmlFor="msg" className="sr-only">
            {l.type_message}
          </label>
          <Textarea
            id="msg"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            placeholder={l.type_message}
            maxLength={2000}
            className="max-h-40 min-h-10 flex-1 resize-none"
          />
          <Button type="submit" size="icon" disabled={sending || !text.trim()} aria-label={l.send}>
            <SendIcon />
          </Button>
        </div>
      </form>
    </>
  )
}

function FilePreview({ ref_, url, name }: { ref_: string; url?: string; name: string }) {
  if (!url) return <p className="text-sm">{name}</p>
  if (ref_.startsWith('video/')) return <video src={url} controls preload="metadata" playsInline className="max-h-72 w-full max-w-sm rounded-xl bg-foreground" />
  return ref_.startsWith('image/') ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={name} className="max-h-72 max-w-full rounded-xl sm:max-w-sm" />
    </a>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 underline underline-offset-4">
      <FileTextIcon className="size-5 shrink-0" /> {name}
    </a>
  )
}

function QuoteDialog({ labels: l, onSend }: { labels: Record<Key, string>; onSend: (a: number, t: string, b: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" className="shrink-0 px-2.5" aria-label={l.send_quote} title={l.send_quote}>
          <IndianRupeeIcon />
          <span className="hidden sm:inline">{l.quote}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{l.send_quote}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const amount = Number(String(f.get('amount')).replace(/[^\d]/g, ''))
            if (!amount) return
            onSend(amount, String(f.get('timeline') ?? ''), String(f.get('note') ?? ''))
            setOpen(false)
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="q-amount">{l.q_amount}</Label>
            <Input id="q-amount" name="amount" inputMode="numeric" pattern="[0-9,]+" required autoFocus />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="q-timeline">{l.q_timeline}</Label>
            <Input id="q-timeline" name="timeline" maxLength={100} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="q-note">{l.type_message}</Label>
            <Textarea id="q-note" name="note" rows={3} maxLength={2000} />
          </div>
          <DialogFooter>
            <Button type="submit">{l.send_quote}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
