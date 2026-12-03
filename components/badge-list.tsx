import { AwardIcon } from 'lucide-react'
import { t, type Key, type Lang } from '@/lib/i18n'

/** Earned badges (worked out in the database from activity). */
export function BadgeList({ badges, lang }: { badges: string[]; lang: Lang }) {
  if (!badges.length) return null
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t(lang, 'badges')}>
      {badges.map((b) => (
        <li key={b} className="inline-flex items-center gap-1.5 rounded-full bg-marigold/15 px-3 py-1 text-sm font-medium text-[#5c3d00]">
          <AwardIcon className="size-4 text-marigold" aria-hidden />
          {t(lang, `badge_${b}` as Key)}
        </li>
      ))}
    </ul>
  )
}
