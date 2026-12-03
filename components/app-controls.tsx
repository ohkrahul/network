'use client'

import { useActionState, useEffect, useState, useTransition, useSyncExternalStore } from 'react'
import { BellIcon, BellOffIcon, DownloadIcon } from 'lucide-react'
import { deleteAccount, removePushSubscription, savePushSubscription, setPref } from '@/app/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

type InstallEvent = Event & { prompt: () => Promise<void> }

/** A fact about this browser that doesn't change while the page is open; `server` is used while rendering on the server. */
const noSubscribe = () => () => {}
const useBrowser = <T,>(read: () => T, server: T) => useSyncExternalStore(noSubscribe, read, () => server)

/** "Install the app": Chrome/Edge/Android get the native prompt; iPhone gets instructions. */
export function InstallApp({ label, iosHint, installedLabel }: { label: string; iosHint: string; installedLabel: string }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null)
  const [justInstalled, setJustInstalled] = useState(false)
  const standalone = useBrowser(() => window.matchMedia('(display-mode: standalone)').matches, false)
  const ios = useBrowser(() => /iphone|ipad|ipod/i.test(navigator.userAgent), false)
  const installed = standalone || justInstalled
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setPrompt(e as InstallEvent)
    }
    const onInstalled = () => setJustInstalled(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return <p className="text-sm text-leaf">{installedLabel}</p>
  if (prompt)
    return (
      <Button variant="outline" onClick={() => prompt.prompt().then(() => setPrompt(null))}>
        <DownloadIcon /> {label}
      </Button>
    )
  return ios ? <p className="text-sm text-muted-foreground">{iosHint}</p> : null
}

const b64 = (s: string) => {
  const raw = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Web push on this device. Works on Android, desktop, and iPhone once the app is installed. */
export function PushToggle({ on, off, unsupported }: { on: string; off: string; unsupported: string }) {
  const supported = useBrowser(() => 'serviceWorker' in navigator && 'PushManager' in window, true)
  const [sub, setSub] = useState<PushSubscription | null>(null)
  const [pending, start] = useTransition()
  useEffect(() => {
    if (!supported) return
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg.pushManager.getSubscription())
      .then(setSub)
  }, [supported])

  if (!supported) return <p className="text-sm text-muted-foreground">{unsupported}</p>
  return sub ? (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await removePushSubscription(sub.endpoint)
          await sub.unsubscribe()
          setSub(null)
        })
      }
    >
      <BellOffIcon /> {off}
    </Button>
  ) : (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const reg = await navigator.serviceWorker.ready
          const s = await reg.pushManager
            .subscribe({ userVisibleOnly: true, applicationServerKey: b64(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) })
            .catch(() => null)
          if (!s) return
          await savePushSubscription(JSON.parse(JSON.stringify(s)))
          setSub(s)
        })
      }
    >
      <BellIcon /> {on}
    </Button>
  )
}

export function PrefSwitch(props: { pref: 'digest_opt_out' | 'show_on_leaderboard'; checked: boolean; label: string }) {
  // The digest switch is phrased positively ("send me"), so it stores the inverse.
  const invert = props.pref === 'digest_opt_out'
  const [checked, setChecked] = useState(props.checked)
  const [, start] = useTransition()
  return (
    <label className="flex min-h-11 items-center justify-between gap-4">
      <span>{props.label}</span>
      <Switch
        checked={checked}
        onCheckedChange={(v) => {
          setChecked(v)
          start(() => setPref(props.pref, invert ? !v : v))
        }}
      />
    </label>
  )
}

export function DeleteAccount({ label, hint, confirm }: { label: string; hint: string; confirm: string }) {
  const [state, action, pending] = useActionState(deleteAccount, null)
  return (
    <form action={action} className="grid gap-3">
      <p className="text-sm text-muted-foreground">{hint}</p>
      <div className="flex flex-wrap gap-2">
        <Input name="confirm" placeholder={confirm} aria-label={confirm} autoComplete="off" className="max-w-56" />
        <Button variant="destructive" disabled={pending}>
          {label}
        </Button>
      </div>
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
