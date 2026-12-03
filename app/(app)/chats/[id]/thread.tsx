'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { CheckIcon, FileTextIcon, IndianRupeeIcon, PaperclipIcon, SendIcon } from 'lucide-react'
import { acceptQuote, markChatRead, sendMessage } from '@/app/actions'
import { browserDb } from '@/lib/supabase-browser'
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
  const [sending, start] = useTransition()
  const bottom = useRef<HTMLDivElement>(null)

  // Live: new messages and accepted quotes (RLS: only the two people receive them).
  useEffect(() => {
    markChatRead(connectionId)
    const sb = browserDb()
    const channel = sb
      .channel(`chat:${connectionId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `connection_id=eq.${connectionId}` },
        ({ new: m }) => {
          setMessages((all) => (all.some((x) => x.id === m.id) ? all : [...all, m as Message]))
          if (m.sender_id !== uid) markChatRead(connectionId)
          if (m.attachment_path)
            sb.storage
              .from('chat-files')
              .createSignedUrl(m.attachment_path, 3600)
              .then(({ data }) => data && setUrls((u) => ({ ...u, [m.attachment_path]: data.signedUrl })))
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `connection_id=eq.${connectionId}` },
        ({ new: m }) => setMessages((all) => all.map((x) => (x.id === m.id ? (m as Message) : x))),
      )
      .subscribe()
    return () => {
      sb.removeChannel(channel)
    }
  }, [connectionId, uid])

  useEffect(() => bottom.current?.scrollIntoView({ block: 'end' }), [messages.length])

  function send(m: Parameters<typeof sendMessage>[1]) {
    setError('')
    start(async () => {
      const res = await sendMessage(connectionId, m)
      if (!res.ok) setError(l.error_generic)
    })
  }

  async function attach(file: File | undefined) {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) return setError(l.file_too_big)
    const path = `${connectionId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_').slice(-60)}`
    const { error } = await browserDb().storage.from('chat-files').upload(path, file, { contentType: file.type })
    if (error) return setError(l.error_generic)
    send({ kind: 'file', path, body: file.name.slice(0, 200) })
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
                  <FilePreview url={urls[m.attachment_path]} name={m.body} />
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
        <div className="flex items-end gap-2">
          <label className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-muted" title={l.attach}>
            <PaperclipIcon className="size-5" />
            <span className="sr-only">{l.attach}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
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

function FilePreview({ url, name }: { url?: string; name: string }) {
  if (!url) return <p className="text-sm">{name}</p>
  return /\.(jpe?g|png|webp)$/i.test(name) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={name} className="max-h-64 rounded-lg" />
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
        <Button type="button" variant="ghost" size="icon" aria-label={l.send_quote} title={l.send_quote}>
          <IndianRupeeIcon />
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
