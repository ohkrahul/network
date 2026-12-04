'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import {
  BellIcon,
  ChartColumnIcon,
  EllipsisIcon,
  UsersRoundIcon,
  HashIcon,
  LogOutIcon,
  MessagesSquareIcon,
  ScrollTextIcon,
  SearchIcon,
  ShieldCheckIcon,
  TagIcon,
  UserIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { signOut } from '@/app/actions'
import { Brand } from '@/components/brand'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

type Labels = Record<
  'search' | 'requests' | 'rooms' | 'offers' | 'chats' | 'impact' | 'me' | 'admin' | 'rules' | 'alerts' | 'tagline' | 'more' | 'new_message' | 'sign_out',
  string
>

function Count({ n, className }: { n?: number; className?: string }) {
  if (!n) return null
  return (
    <span className={cn('min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-semibold text-primary-foreground', className)}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

function Bell({ label, count, current }: { label: string; count: number; current: boolean }) {
  return (
    <Link
      href="/alerts"
      aria-label={`${label}${count ? ` (${count})` : ''}`}
      className={cn('relative inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted', current && 'bg-muted')}
    >
      <BellIcon className="size-5" />
      <Count n={count} className="absolute -top-0.5 -right-0.5" />
    </Link>
  )
}

function SignOut({ label, className }: { label: string; className: string }) {
  return (
    <form action={signOut}>
      <button type="submit" className={cn('flex w-full items-center gap-3 rounded-lg px-3 font-medium text-foreground/75 hover:bg-muted hover:text-ink', className)}>
        <LogOutIcon className="size-5" />
        {label}
      </button>
    </form>
  )
}

function Wordmark({ size }: { size: 'sm' | 'md' }) {
  return (
    <Link href="/" aria-label="TSBI Network home" className="rounded-md">
      <Brand size={size} />
    </Link>
  )
}

export function Nav(props: {
  isAdmin: boolean
  labels: Labels
  initialAlerts: number
  initialUnread: string[]
}) {
  const { isAdmin, labels: l } = props
  const pathname = usePathname()
  const router = useRouter()
  const [alerts, setAlerts] = useState(props.initialAlerts)
  const [unreadIds, setUnreadIds] = useState(props.initialUnread)
  // Server counts win after each navigation (they include reads done on the server).
  const [fromServer, setFromServer] = useState([props.initialAlerts, props.initialUnread] as const)
  if (fromServer[0] !== props.initialAlerts || fromServer[1] !== props.initialUnread) {
    setFromServer([props.initialAlerts, props.initialUnread])
    setAlerts(props.initialAlerts)
    setUnreadIds(props.initialUnread)
  }
  // What's on screen counts as read: the open chat, and every alert while on /alerts.
  const openChat = pathname.match(/^\/chats\/([^/]+)/)?.[1]
  const shownAlerts = pathname === '/alerts' ? 0 : alerts
  const unread = unreadIds.filter((id) => id !== openChat)
  const path = useRef(pathname)
  useEffect(() => {
    path.current = pathname
  }, [pathname])

  // Near-live: every 20 seconds while the tab is visible, fetch the alert count and unread chats,
  // and show new alerts as toasts. The first check only sets the baseline.
  const lastAlert = useRef<number | null>(null)
  const knownUnread = useRef(new Set(props.initialUnread))
  useEffect(() => {
    async function pulse() {
      if (document.visibilityState !== 'visible') return
      const res = await fetch(`/api/pulse?after=${lastAlert.current ?? 0}`, { cache: 'no-store' })
      if (!res.ok) return
      const d: { alerts: number; last: number; unread: string[]; fresh: { id: number; body: string; link: string }[] } = await res.json()
      if (lastAlert.current !== null)
        for (const n of d.fresh) toast(n.body, { action: { label: l.alerts, onClick: () => router.push(n.link) } })
      lastAlert.current = d.last
      setAlerts(d.alerts)
      const open = path.current.match(/^\/chats\/([^/]+)/)?.[1]
      const fresh = d.unread.filter((id) => id !== open && !knownUnread.current.has(id))
      if (fresh.length) toast(l.new_message, { action: { label: l.chats, onClick: () => router.push(`/chats/${fresh[0]}`) } })
      knownUnread.current = new Set(d.unread)
      setUnreadIds(d.unread)
    }
    pulse()
    const timer = setInterval(pulse, 20_000)
    document.addEventListener('visibilitychange', pulse)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', pulse)
    }
  }, [router, l.alerts, l.chats, l.new_message])

  const items = [
    { href: '/', label: l.search, icon: SearchIcon, tab: true },
    { href: '/requests', label: l.requests, icon: UsersRoundIcon, tab: true },
    { href: '/chats', label: l.chats, icon: MessagesSquareIcon, tab: true, count: unread.length },
    { href: '/rooms', label: l.rooms, icon: HashIcon },
    { href: '/offers', label: l.offers, icon: TagIcon },
    { href: '/impact', label: l.impact, icon: ChartColumnIcon },
    { href: '/me', label: l.me, icon: UserIcon, tab: true },
    ...(isAdmin ? [{ href: '/admin', label: l.admin, icon: ShieldCheckIcon }] : []),
    { href: '/rules', label: l.rules, icon: ScrollTextIcon },
  ]
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))
  const more = items.filter((i) => !i.tab)

  return (
    <>
      {/* Laptop and desktop: sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-background px-4 py-6 lg:flex">
        <div className="flex items-center justify-between gap-2 px-2">
          <Wordmark size="md" />
          <Bell label={l.alerts} count={shownAlerts} current={pathname === '/alerts'} />
        </div>
        <p className="mt-3 px-2 text-xs leading-snug text-muted-foreground">{l.tagline}</p>
        <nav className="mt-6 flex flex-col gap-0.5">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={active(i.href) ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center gap-3 rounded-lg px-3 text-[0.95rem] font-medium text-foreground/75 hover:bg-secondary hover:text-ink',
                active(i.href) && 'bg-accent text-primary hover:bg-accent hover:text-primary',
              )}
            >
              <i.icon className="size-5" />
              <span className="flex-1">{i.label}</span>
              <Count n={i.count} />
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t pt-4">
          <SignOut label={l.sign_out} className="h-11 text-[0.95rem]" />
        </div>
      </aside>

      {/* Phone and tablet: top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <Wordmark size="sm" />
        <Bell label={l.alerts} count={shownAlerts} current={pathname === '/alerts'} />
      </header>

      {/* Phone and tablet: bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
        {items
          .filter((i) => i.tab)
          .map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={active(i.href) ? 'page' : undefined}
              className={cn(
                'relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground',
                active(i.href) && 'text-primary',
              )}
            >
              <i.icon className="size-5" />
              {i.label}
              <Count n={i.count} className="absolute top-1.5 left-1/2 ml-1" />
            </Link>
          ))}
        <Sheet>
          <SheetTrigger className="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
            <EllipsisIcon className="size-5" />
            {l.more}
          </SheetTrigger>
          <SheetContent side="bottom" className="pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            <SheetTitle className="sr-only">TSBI Network</SheetTitle>
            <nav className="flex flex-col gap-1 p-4">
              {more.map((i) => (
                <SheetClose asChild key={i.href}>
                  <Link
                    href={i.href}
                    className="flex h-12 items-center gap-3 rounded-lg px-3 text-base font-medium hover:bg-muted"
                  >
                    <i.icon className="size-5" />
                    {i.label}
                  </Link>
                </SheetClose>
              ))}
              <div className="mt-1 border-t pt-2">
                <SignOut label={l.sign_out} className="h-12 text-base" />
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </nav>
    </>
  )
}
