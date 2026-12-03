'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import Link from 'next/link'
import { SendIcon } from 'lucide-react'
import { removeContent, sendRoomMessage } from '@/app/actions'
import { ReportDialog } from '@/components/report-dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

export type RoomMessage = { id: number; sender_id: string; name: string; body: string; created_at: string }
type Labels = Record<'report' | 'report_ph' | 'reported' | 'placeholder' | 'send' | 'empty' | 'remove', string>

const seenKey = (slug: string) => `room-seen:${slug}`

/** A live room: checks for new messages every 4 s while visible, every 15 s after a quiet minute. */
export function Room(props: { slug: string; uid: string; isAdmin: boolean; archived: boolean; initial: RoomMessage[]; labels: Labels }) {
  const { slug, uid, labels: l } = props
  const [messages, setMessages] = useState(props.initial)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [sending, start] = useTransition()
  const lastId = useRef(props.initial.at(-1)?.id ?? 0)
  const lastActivity = useRef(0)
  const bottom = useRef<HTMLDivElement>(null)

  // ponytail: polling, no socket; at 50 people watching that's ~12 requests a second, fine at TSBI's size.
  const poll = useCallback(async () => {
    const res = await fetch(`/api/rooms/${slug}?after=${lastId.current}`, { cache: 'no-store' })
    if (!res.ok) return
    const d: { messages: RoomMessage[]; deleted: number[] } = await res.json()
    if (d.messages.length) {
      lastId.current = d.messages.at(-1)!.id
      lastActivity.current = Date.now()
    }
    const gone = new Set(d.deleted)
    setMessages((all) => {
      const known = new Set(all.map((m) => m.id))
      return [...all, ...d.messages.filter((m) => !known.has(m.id))].filter((m) => !gone.has(m.id))
    })
  }, [slug])

  useEffect(() => {
    lastActivity.current = Date.now()
    let timer = 0
    const tick = async () => {
      if (document.visibilityState === 'visible') await poll()
      timer = window.setTimeout(tick, Date.now() - lastActivity.current > 60_000 ? 15_000 : 4_000)
    }
    timer = window.setTimeout(tick, 4_000)
    const onShow = () => {
      if (document.visibilityState !== 'visible') return
      lastActivity.current = Date.now()
      poll()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [poll])

  useEffect(() => {
    const last = messages.at(-1)?.id
    if (last) localStorage.setItem(seenKey(slug), String(last)) // the rooms list marks rooms with newer messages
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages, slug])

  function send() {
    const body = text.trim()
    if (!body) return
    setError('')
    setText('') // cleared now, put back if refused (e.g. slow mode)
    start(async () => {
      const r = await sendRoomMessage(slug, body)
      if (!r?.ok) {
        setText((typed) => typed || body)
        return setError(r?.error ?? '')
      }
      lastActivity.current = Date.now()
      await poll()
    })
  }

  const time = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <>
      {messages.length ? (
        <ol className="divide-y rounded-xl border bg-background" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id} id={`m-${m.id}`} className="group scroll-mt-6 px-4 py-3 target:bg-accent/40">
              <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <Link href={`/u/${m.sender_id}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                  {m.name || '—'}
                </Link>
                <time dateTime={m.created_at} className="text-muted-foreground">
                  {time(m.created_at)}
                </time>
                <span className="ml-auto flex gap-3 text-xs opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  {m.sender_id !== uid && <ReportDialog link={`/rooms/${slug}#m-${m.id}`} labels={l} compact />}
                  {props.isAdmin && (
                    <button
                      type="button"
                      className="text-destructive underline-offset-4 hover:underline"
                      onClick={() => {
                        setMessages((all) => all.filter((x) => x.id !== m.id))
                        removeContent('room_messages', String(m.id))
                      }}
                    >
                      {l.remove}
                    </button>
                  )}
                </span>
              </div>
              <p className="mt-0.5 wrap-break-word whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed bg-background p-6 text-center text-muted-foreground">{l.empty}</p>
      )}
      <div ref={bottom} />
      {!props.archived && (
        <form
          className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 border-t bg-background px-4 py-3 sm:mx-0 sm:rounded-xl sm:border lg:bottom-4"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          {error && (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-end gap-2">
            <Textarea
              rows={1}
              value={text}
              maxLength={1000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder={l.placeholder}
              aria-label={l.placeholder}
              className="max-h-40 min-h-10 resize-none"
            />
            <Button type="submit" size="icon" disabled={sending || !text.trim()} aria-label={l.send}>
              <SendIcon />
            </Button>
          </div>
        </form>
      )}
    </>
  )
}

const noSubscribe = () => () => {}

/** "New" on the rooms list when a room has messages after the last one this browser saw. */
export function NewInRoom({ slug, lastId, label }: { slug: string; lastId: number | null; label: string }) {
  const seen = useSyncExternalStore(noSubscribe, () => Number(localStorage.getItem(seenKey(slug)) || 0), () => null)
  if (seen === null || !lastId || seen >= lastId) return null
  return <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">{label}</span>
}
