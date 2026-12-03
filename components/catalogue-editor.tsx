'use client'

import { useState } from 'react'
import { ImagePlusIcon, Loader2Icon, PlusIcon, XIcon } from 'lucide-react'
import { mediaTicket } from '@/app/actions'
import { tooBig, upload } from '@/lib/upload'
import { t, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type CatalogueItem = { name: string; price_inr: number | null; note: string; photo: string | null }
type Row = CatalogueItem & { key: string }

/** Products and services on a listing (max 12), sent with the listing form as JSON in "items". */
export function CatalogueEditor(props: {
  lang: Lang
  initial: CatalogueItem[]
  photoUrls: Record<string, string>
  uploads: boolean
  onBusy: (delta: number) => void
}) {
  const { lang } = props
  const [rows, setRows] = useState<Row[]>(() => props.initial.map((r, i) => ({ ...r, key: `i${i}` })))
  const [previews, setPreviews] = useState(props.photoUrls)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const set = (key: string, patch: Partial<CatalogueItem>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  async function addPhoto(key: string, file: File | undefined) {
    if (!file) return
    if (tooBig(file)) return setError(t(lang, 'photo_too_big'))
    setError('')
    setBusy(key)
    props.onBusy(1)
    try {
      const ticket = await mediaTicket({})
      if (!ticket) throw new Error('no ticket')
      const ref = await upload(file, ticket)
      set(key, { photo: ref })
      setPreviews((p) => ({ ...p, [ref]: URL.createObjectURL(file) }))
    } catch {
      setError(t(lang, 'error_generic'))
    } finally {
      setBusy(null)
      props.onBusy(-1)
    }
  }

  const items: CatalogueItem[] = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name, price_inr: r.price_inr, note: r.note, photo: r.photo }))
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{t(lang, 'items_title')}</legend>
      <p className="-mt-1 text-sm text-muted-foreground">{t(lang, 'items_hint')}</p>
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-3 rounded-lg border bg-background p-3">
          {r.photo && previews[r.photo] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previews[r.photo]} alt="" className="size-16 rounded-md object-cover" />
          ) : props.uploads ? (
            <label className="flex size-16 cursor-pointer items-center justify-center rounded-md border-2 border-dashed text-muted-foreground hover:border-primary hover:text-primary">
              {busy === r.key ? <Loader2Icon className="size-5 animate-spin" aria-hidden /> : <ImagePlusIcon className="size-5" aria-hidden />}
              <span className="sr-only">{t(lang, 'f_photos')}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => addPhoto(r.key, e.target.files?.[0])} />
            </label>
          ) : (
            <span />
          )}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <Input aria-label={t(lang, 'item_name')} placeholder={t(lang, 'item_name')} maxLength={80} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} />
            <Input
              aria-label={t(lang, 'item_price')}
              placeholder={t(lang, 'item_price')}
              inputMode="numeric"
              value={r.price_inr ?? ''}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, '')
                set(r.key, { price_inr: v ? Number(v) : null })
              }}
            />
            <Input
              aria-label={t(lang, 'item_note')}
              placeholder={t(lang, 'item_note')}
              maxLength={160}
              value={r.note}
              onChange={(e) => set(r.key, { note: e.target.value })}
              className="sm:col-span-2"
            />
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label={t(lang, 'remove_photo')} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
            <XIcon />
          </Button>
        </div>
      ))}
      {rows.length < 12 && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={() => setRows((all) => [...all, { key: crypto.randomUUID(), name: '', price_inr: null, note: '', photo: null }])}
        >
          <PlusIcon /> {t(lang, 'add_item')}
        </Button>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  )
}
