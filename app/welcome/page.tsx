import { redirect } from 'next/navigation'
import { me } from '@/lib/session'
import { t } from '@/lib/i18n'
import { ProfileForm } from '@/components/profile-form'
import { Brand } from '@/components/brand'

// Visited once, so it can wait for its data instead of showing a skeleton first.
export const instant = false

export default async function WelcomePage(props: PageProps<'/welcome'>) {
  const { profile, lang } = await me({ allowIncomplete: true })
  const raw = (await props.searchParams).next
  const next = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/'
  if (profile.name) redirect(next)
  return (
    <main lang={lang} className="grid min-h-dvh place-items-center bg-[#fbfafd] px-4 py-10">
      <div className="w-full max-w-md">
        <Brand size="md" />
        <div className="mt-8 rounded-xl border bg-background p-6">
          <h1 className="text-xl font-semibold tracking-tight text-ink">{t(lang, 'welcome_title')}</h1>
          <ProfileForm profile={profile} lang={lang} next={next} submit={t(lang, 'continue')} askBusiness />
        </div>
      </div>
    </main>
  )
}
