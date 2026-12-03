import { redirect } from 'next/navigation'
import { me } from '@/lib/supabase'
import { t } from '@/lib/i18n'
import { ProfileForm } from '@/components/profile-form'

// Visited once, so it can wait for its data instead of showing a skeleton first.
export const instant = false

export default async function WelcomePage(props: PageProps<'/welcome'>) {
  const { profile, lang } = await me({ allowIncomplete: true })
  const raw = (await props.searchParams).next
  const next = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/'
  if (profile.name) redirect(next)
  return (
    <main lang={lang} className="grid min-h-dvh place-items-center bg-secondary/60 px-4 py-10">
      <div className="w-full max-w-md">
        <h1 className="font-heading text-4xl text-primary">TSBI Network</h1>
        <div className="mt-8 rounded-xl border bg-background p-6 shadow-sm">
          <h2 className="text-lg font-semibold">{t(lang, 'welcome_title')}</h2>
          <ProfileForm profile={profile} lang={lang} next={next} submit={t(lang, 'continue')} />
        </div>
      </div>
    </main>
  )
}
