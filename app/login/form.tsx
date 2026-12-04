'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type Labels = Record<'title' | 'email' | 'send' | 'sent' | 'code' | 'verify' | 'wrongDomain' | 'other' | 'error', string>

export function LoginForm({ labels: l, next }: { labels: Labels; next: string }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendCode(e: React.FormEvent) {
    e.preventDefault()
    const clean = email.trim().toLowerCase()
    if (!clean.endsWith('@tsbi.in')) return setError(l.wrongDomain)
    setBusy(true)
    setError('')
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: clean, type: 'sign-in' })
    setBusy(false)
    if (error) return setError(l.error)
    setEmail(clean)
    setStep('code')
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const token = String(new FormData(e.currentTarget).get('code') ?? '').replace(/\D/g, '')
    setBusy(true)
    setError('')
    const { error } = await authClient.signIn.emailOtp({ email, otp: token })
    if (error) {
      setBusy(false)
      return setError(l.error)
    }
    const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/'
    router.replace('/welcome?next=' + encodeURIComponent(safe))
    router.refresh()
  }

  return (
    <div className="mt-8 rounded-xl border bg-background p-6">
      <h2 className="text-lg font-semibold">{l.title}</h2>
      {step === 'email' ? (
        <form onSubmit={sendCode} className="mt-4 grid gap-3">
          <Label htmlFor="email">{l.email}</Label>
          <Input
            id="email"
            type="email"
            // "username", not "email": Chrome then stops offering saved personal addresses (Gmail) on a TSBI-only field.
            autoComplete="username"
            inputMode="email"
            placeholder="name@tsbi.in"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(error)}
          />
          <Button type="submit" size="lg" disabled={busy}>
            {l.send}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-4 grid gap-3">
          <p className="text-sm text-muted-foreground">{l.sent.replace('{email}', email)}</p>
          <Label htmlFor="code">{l.code}</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,8}"
            maxLength={8}
            required
            autoFocus
            className="text-center text-2xl tracking-[0.4em]"
            aria-invalid={Boolean(error)}
          />
          <Button type="submit" size="lg" disabled={busy}>
            {l.verify}
          </Button>
          <Button type="button" variant="link" onClick={() => setStep('email')}>
            {l.other}
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
