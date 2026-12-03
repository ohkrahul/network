'use client'

import { useEffect, useState, useTransition } from 'react'
import { BookmarkIcon, HeartHandshakeIcon, MessagesSquareIcon, PhoneIcon, Share2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { logContact, startChat, toggleSave, toggleVouch, viewListing } from '@/app/actions'
import { Button } from '@/components/ui/button'

type Labels = Record<'chat' | 'call' | 'whatsapp' | 'save' | 'saved' | 'share' | 'copied' | 'vouch' | 'vouched', string>

const digits = (n: string) => n.replace(/[^\d]/g, '').replace(/^(?=\d{10}$)/, '91')

export function ListingActions(props: {
  listingId: string
  title: string
  whatsapp: string | null
  saved: boolean
  vouched: boolean
  labels: Labels
}) {
  const { listingId, labels: l } = props
  const [saved, setSaved] = useState(props.saved)
  const [vouched, setVouched] = useState(props.vouched)
  const [pending, start] = useTransition()

  // Count one view per browser session (this panel only renders for people who don't own the listing).
  useEffect(() => {
    const key = `viewed:${listingId}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    viewListing(listingId)
  }, [listingId])

  // Open the app straight away (popup blockers need the click), then log the contact.
  function external(href: string) {
    window.open(href, href.startsWith('tel:') ? '_self' : '_blank', 'noopener')
    start(async () => void (await logContact(listingId)))
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="lg" disabled={pending} onClick={() => start(() => startChat({ listingId }))}>
        <MessagesSquareIcon /> {l.chat}
      </Button>
      {props.whatsapp && (
        <>
          <Button
            size="lg"
            variant="outline"
            onClick={() =>
              external(`https://wa.me/${digits(props.whatsapp!)}?text=${encodeURIComponent(`Hi, I found "${props.title}" on TSBI Network.`)}`)
            }
          >
            <WhatsAppGlyph /> {l.whatsapp}
          </Button>
          <Button size="lg" variant="outline" onClick={() => external(`tel:+${digits(props.whatsapp!)}`)}>
            <PhoneIcon /> {l.call}
          </Button>
        </>
      )}
      <Button
        size="lg"
        variant="ghost"
        aria-pressed={saved}
        onClick={() => {
          setSaved(!saved)
          start(() => toggleSave(listingId, !saved))
        }}
      >
        <BookmarkIcon className={saved ? 'fill-current text-primary' : ''} /> {saved ? l.saved : l.save}
      </Button>
      <Button
        size="lg"
        variant="ghost"
        aria-pressed={vouched}
        onClick={() => {
          setVouched(!vouched)
          start(() => toggleVouch(listingId, !vouched))
        }}
      >
        <HeartHandshakeIcon className={vouched ? 'text-primary' : ''} /> {vouched ? l.vouched : l.vouch}
      </Button>
      <ShareButton title={props.title} label={l.share} copied={l.copied} />
    </div>
  )
}

/** Web Share sheet where available (phones), otherwise WhatsApp share or copy link. */
export function ShareButton({ title, label, copied }: { title: string; label: string; copied: string }) {
  return (
    <Button
      size="lg"
      variant="ghost"
      onClick={async () => {
        const url = location.href
        if (navigator.share) {
          try {
            await navigator.share({ title: 'TSBI Network', text: title, url })
          } catch {}
          return
        }
        await navigator.clipboard?.writeText(url).catch(() => {})
        toast(copied, {
          action: {
            label: 'WhatsApp',
            onClick: () => window.open(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`, '_blank', 'noopener'),
          },
        })
      }}
    >
      <Share2Icon /> {label}
    </Button>
  )
}

function WhatsAppGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 0 0 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
    </svg>
  )
}
