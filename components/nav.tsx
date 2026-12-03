'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import {
  BellIcon,
  ChartColumnIcon,
  EllipsisIcon,
  HandHelpingIcon,
  MessagesSquareIcon,
  ScrollTextIcon,
  SearchIcon,
  ShieldCheckIcon,
  TagIcon,
  UserIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { browserDb } from '@/lib/supabase-browser'
import { cn } from '@/lib/utils'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

type Labels = Record<
  'search' | 'requests' | 'offers' | 'chats' | 'impact' | 'me' | 'admin' | 'rules' | 'alerts' | 'tagline' | 'more',
  string
>

export function Nav(props: {
  uid: string
  isAdmin: boolean
  labels: Labels
  initialAlerts: number
  initialUnread: string[]
}) {
  const { uid, isAdmin, labels: l } = props
  const pathname = usePathname()
  const router = useRouter()
  const [alerts, setAlerts] = useState(props.initialAlerts)
  const [unread, setUnread] = useState(() => new Set(props.initialUnread))
  const path = useRef(pathname)

  // Server counts win after each navigation (they include reads done on the server).
  useEffect(() => setAlerts(props.initialAlerts), [props.initialAlerts])
  useEffect(() => setUnread(new Set(props.initialUnread)), [props.initialUnread])
  useEffect(() => {
    path.current = pathname
    const open = pathname.match(/^\/chats\/([^/]+)/)?.[1]
    if (open) setUnread((s) => (s.has(open) ? new Set([...s].filter((id) => id !== open)) : s))
    if (pathname === '/alerts') setAlerts(0)
  }, [pathname])

  // Live: new alerts and messages arrive here (RLS sends only this person's rows).
  useEffect(() => {
    const sb = browserDb()
    const channel = sb
      .channel(`me:${uid}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
        ({ new: n }) => {
          setAlerts((a) => a + 1)
          toast(n.body, { action: { label: l.alerts, onClick: () => router.push(n.link) } })
        },
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => {
        if (m.sender_id === uid || path.current === `/chats/${m.connection_id}`) return
        setUnread((s) => new Set(s).add(m.connection_id))
        toast(m.kind === 'text' ? m.body : l.chats, {
          action: { label: l.chats, onClick: () => router.push(`/chats/${m.connection_id}`) },
        })
      })
      .subscribe()
    return () => {
      sb.removeChannel(channel)
    }
  }, [uid, router, l.alerts, l.chats])

  const items = [
    { href: '/', label: l.search, icon: SearchIcon, tab: true },
    { href: '/requests', label: l.requests, icon: HandHelpingIcon, tab: true },
    { href: '/chats', label: l.chats, icon: MessagesSquareIcon, tab: true, count: unread.size },
    { href: '/offers', label: l.offers, icon: TagIcon },
    { href: '/impact', label: l.impact, icon: ChartColumnIcon },
    { href: '/me', label: l.me, icon: UserIcon, tab: true },
    ...(isAdmin ? [{ href: '/admin', label: l.admin, icon: ShieldCheckIcon }] : []),
    { href: '/rules', label: l.rules, icon: ScrollTextIcon },
  ]
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))
  const more = items.filter((i) => !i.tab)

  const Count = ({ n, className }: { n?: number; className?: string }) =>
    n ? (
      <span
        className={cn(
          'min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-semibold text-primary-foreground',
          className,
        )}
      >
        {n > 99 ? '99+' : n}
      </span>
    ) : null

  const Bell = () => (
    <Link
      href="/alerts"
      aria-label={`${l.alerts}${alerts ? ` (${alerts})` : ''}`}
      className={cn(
        'relative inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted',
        pathname === '/alerts' && 'bg-muted',
      )}
    >
      <BellIcon className="size-5" />
      <Count n={alerts} className="absolute -top-0.5 -right-0.5" />
    </Link>
  )

  const Wordmark = () => (
    <Link href="/" className="font-heading text-2xl leading-none text-primary">
      TSBI Network
    </Link>
  )

  return (
    <>
      {/* Laptop and desktop: sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-secondary/60 px-4 py-6 lg:flex">
        <div className="flex items-start justify-between gap-2 px-2">
          <div>
            <Wordmark />
            <p className="mt-2 text-sm leading-snug text-muted-foreground">{l.tagline}</p>
          </div>
          <Bell />
        </div>
        <nav className="mt-8 flex flex-col gap-1">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={active(i.href) ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center gap-3 rounded-lg px-3 text-[0.95rem] font-medium text-foreground/80 hover:bg-background hover:text-foreground',
                active(i.href) && 'bg-background text-primary shadow-[inset_3px_0_0_var(--primary)]',
              )}
            >
              <i.icon className="size-5" />
              <span className="flex-1">{i.label}</span>
              <Count n={i.count} />
            </Link>
          ))}
        </nav>
      </aside>

      {/* Phone and tablet: top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <Wordmark />
        <Bell />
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
            </nav>
          </SheetContent>
        </Sheet>
      </nav>
    </>
  )
}
