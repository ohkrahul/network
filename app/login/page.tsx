import { cookieLang } from '@/lib/session'
import { t } from '@/lib/i18n'
import { Brand } from '@/components/brand'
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
    <main lang={lang} className="grid min-h-dvh lg:grid-cols-[minmax(24rem,40%)_minmax(0,1fr)]">
      {/* Laptop and up: two colleagues closing a deal, the point of the tool. */}
      <section className="hidden flex-col justify-center gap-12 bg-accent/60 px-12 py-12 lg:flex xl:px-16">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/illustrations/business-deal.svg" alt="" className="mx-auto h-auto w-full max-w-md" />
        <div className="max-w-md">
          <p className="text-2xl leading-tight font-semibold tracking-tight text-ink xl:text-3xl">{t(lang, 'login_pitch')}</p>
          <p className="mt-3 text-muted-foreground">{t(lang, 'login_pitch_sub')}</p>
        </div>
      </section>

      <section className="flex flex-col justify-between bg-background px-6 py-8 sm:px-10">
        <Brand size="lg" />
        <div className="mx-auto w-full max-w-sm py-10">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{t(lang, 'login_heading')}</h1>
          <p className="mt-2 text-muted-foreground">{t(lang, 'tagline')}</p>
          <LoginForm labels={labels} next={typeof next === 'string' ? next : '/'} />
        </div>
        <p className="text-sm text-muted-foreground">
          {t(lang, 'login_footer')}{' '}
          <a href="mailto:tech@tsbi.in" className="text-sky underline underline-offset-4">
            tech@tsbi.in
          </a>
        </p>
      </section>
    </main>
  )
}
