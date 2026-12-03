import { cookieLang } from '@/lib/supabase'
import { t } from '@/lib/i18n'
import { LoginForm } from './form'

// Visited once, so it can wait for its data instead of showing a skeleton first.
export const instant = false

export default async function LoginPage(props: PageProps<'/login'>) {
  const lang = await cookieLang()
  const next = (await props.searchParams).next
  const labels = {
    title: t(lang, 'login_title'),
    email: t(lang, 'email'),
    send: t(lang, 'send_code'),
    sent: t(lang, 'code_sent'),
    code: t(lang, 'code'),
    verify: t(lang, 'verify'),
    wrongDomain: t(lang, 'wrong_domain'),
    other: t(lang, 'use_other_email'),
    error: t(lang, 'error_generic'),
  }
  return (
    <main lang={lang} className="grid min-h-dvh place-items-center bg-secondary/60 px-4 py-10">
      <div className="w-full max-w-sm">
        <h1 className="font-heading text-4xl text-primary">TSBI Network</h1>
        <p className="mt-2 text-muted-foreground">{t(lang, 'tagline')}</p>
        <LoginForm labels={labels} next={typeof next === 'string' ? next : '/'} />
      </div>
    </main>
  )
}
