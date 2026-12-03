import Link from 'next/link'
import { MapPinIcon } from 'lucide-react'
import { inr, t, type Lang } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'

export type RequestLite = {
  id: string
  title: string
  city: string
  urgency: 'today' | 'week' | 'anytime'
  budget_inr: number | null
  status: 'open' | 'matched' | 'closed'
  requester_id: string
  created_at: string
  type?: 'need' | 'question' | 'discussion'
  answers?: number
}

export function TypeBadge({ type, lang }: { type?: RequestLite['type']; lang: Lang }) {
  if (!type || type === 'need') return null
  return (
    <Badge variant="outline" className={type === 'question' ? 'border-sky/30 text-sky' : 'border-ink/20 text-ink'}>
      {t(lang, `type_${type}`)}
    </Badge>
  )
}

export function UrgencyBadge({ urgency, lang }: { urgency: RequestLite['urgency']; lang: Lang }) {
  if (urgency === 'anytime') return null
  return urgency === 'today' ? (
    <Badge className="bg-marigold text-[#3d2800]">{t(lang, 'urg_today')}</Badge>
  ) : (
    <Badge variant="outline">{t(lang, 'urg_week')}</Badge>
  )
}

export function StatusBadge({ status, lang }: { status: RequestLite['status']; lang: Lang }) {
  if (status === 'open') return null
  return (
    <Badge variant="secondary" className={status === 'matched' ? 'text-leaf' : ''}>
      {t(lang, status === 'matched' ? 'matched' : 'closed')}
    </Badge>
  )
}

export function RequestRow({ r, who, lang }: { r: RequestLite; who?: string; lang: Lang }) {
  return (
    <li>
      <Link href={`/requests/${r.id}`} className="block px-4 py-4 hover:bg-secondary/70">
        <div className="flex items-start justify-between gap-3">
          <p className="font-semibold leading-snug">{r.title}</p>
          <div className="flex shrink-0 gap-1">
            <TypeBadge type={r.type} lang={lang} />
            <UrgencyBadge urgency={r.urgency} lang={lang} />
            <StatusBadge status={r.status} lang={lang} />
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {who && <span>{t(lang, 'r_posted_by', { name: who })}</span>}
          {r.city && (
            <span className="inline-flex items-center gap-1">
              <MapPinIcon className="size-3.5" aria-hidden />
              {r.city}
            </span>
          )}
          {r.budget_inr != null && (
            <span>
              {t(lang, 'budget')} {inr(r.budget_inr)}
            </span>
          )}
          <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>
          {r.answers != null && <span>{t(lang, 'n_answers', { n: r.answers })}</span>}
        </div>
      </Link>
    </li>
  )
}
