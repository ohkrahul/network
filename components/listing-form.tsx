'use client'

import Link from 'next/link'
import { useActionState, useRef, useState, useTransition } from 'react'
import { ImagePlusIcon, SparklesIcon, XIcon } from 'lucide-react'
import { draftDescriptionAction, saveListing } from '@/app/actions'
import { browserDb } from '@/lib/supabase-browser'
import { t, type Key, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

type Listing = {
  id: string
  kind: string
  title: string
  category: string
  description: string
  city: string
  offer: string | null
  photos: string[]
  consent_confirmed: boolean
  is_active: boolean
}

const KINDS = ['business', 'family', 'connect', 'expertise'] as const

export function ListingForm(props: {
  uid: string
  lang: Lang
  ai: boolean
  listing: Listing | null
  photoUrls: Record<string, string>
  categories: { slug: string; name: string }[]
}) {
  const { uid, lang, listing } = props
  const [state, action, pending] = useActionState(saveListing, null)
  const [kind, setKind] = useState(listing?.kind ?? 'business')
  const [category, setCategory] = useState(listing?.category ?? '')
  const [photos, setPhotos] = useState<string[]>(listing?.photos ?? [])
  const [previews, setPreviews] = useState<Record<string, string>>(props.photoUrls)
  const [photoError, setPhotoError] = useState('')
  const [drafting, startDraft] = useTransition()
  const titleRef = useRef<HTMLInputElement>(null)
  const descRef = useRef<HTMLTextAreaElement>(null)
  const needsConsent = kind === 'family' || kind === 'connect'

  async function addPhotos(files: FileList | null) {
    setPhotoError('')
    for (const file of Array.from(files ?? []).slice(0, 3 - photos.length)) {
      if (file.size > 2 * 1024 * 1024) {
        setPhotoError(t(lang, 'photo_too_big'))
        continue
      }
      const path = `${uid}/${crypto.randomUUID()}.${file.type.split('/')[1] ?? 'jpg'}`
      const { error } = await browserDb().storage.from('listing-photos').upload(path, file, { contentType: file.type })
      if (error) {
        setPhotoError(t(lang, 'error_generic'))
        continue
      }
      setPhotos((p) => [...p, path])
      setPreviews((p) => ({ ...p, [path]: URL.createObjectURL(file) }))
    }
  }

  function draft() {
    startDraft(async () => {
      const text = await draftDescriptionAction({
        title: titleRef.current?.value ?? '',
        kind,
        category: props.categories.find((c) => c.slug === category)?.name ?? '',
        notes: descRef.current?.value ?? '',
      })
      if (text && descRef.current) descRef.current.value = text
    })
  }

  return (
    <form action={action} className="mt-6 grid gap-6">
      {listing && <input type="hidden" name="id" value={listing.id} />}
      <input type="hidden" name="photos" value={JSON.stringify(photos)} />

      <div className="grid gap-2">
        <Label htmlFor="title">{t(lang, 'f_title')}</Label>
        <Input
          ref={titleRef}
          id="title"
          name="title"
          required
          minLength={3}
          maxLength={120}
          defaultValue={listing?.title}
          placeholder={t(lang, 'f_title_ph')}
        />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t(lang, 'f_kind')}</legend>
        <RadioGroup name="kind" value={kind} onValueChange={setKind} className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <label key={k} className="flex min-h-11 items-center gap-3 rounded-lg border px-3 has-[[data-state=checked]]:border-primary">
              <RadioGroupItem value={k} />
              {t(lang, `kind_${k}` as Key)}
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      {needsConsent && (
        <label className="flex items-start gap-3 rounded-lg bg-accent p-3 text-accent-foreground">
          <Checkbox name="consent" defaultChecked={listing?.consent_confirmed} required className="mt-0.5" />
          <span>{t(lang, 'f_consent')}</span>
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="category">{t(lang, 'f_category')}</Label>
          <Select name="category" value={category} onValueChange={setCategory} required>
            <SelectTrigger id="category" className="w-full">
              <SelectValue placeholder={t(lang, 'f_category')} />
            </SelectTrigger>
            <SelectContent>
              {props.categories.map((c) => (
                <SelectItem key={c.slug} value={c.slug}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="city">{t(lang, 'f_city')}</Label>
          <Input id="city" name="city" maxLength={60} defaultValue={listing?.city} autoComplete="address-level2" />
        </div>
      </div>

      <div className="grid gap-2">
        <div className="flex items-end justify-between gap-2">
          <Label htmlFor="description">{t(lang, 'f_description')}</Label>
          {props.ai && (
            <Button type="button" variant="outline" size="sm" onClick={draft} disabled={drafting}>
              <SparklesIcon /> {drafting ? t(lang, 'writing') : t(lang, 'write_for_me')}
            </Button>
          )}
        </div>
        <Textarea
          ref={descRef}
          id="description"
          name="description"
          rows={5}
          maxLength={2000}
          defaultValue={listing?.description}
          placeholder={t(lang, 'f_description_ph')}
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="offer">{t(lang, 'f_offer')}</Label>
        <Input id="offer" name="offer" maxLength={200} defaultValue={listing?.offer ?? ''} placeholder={t(lang, 'f_offer_ph')} />
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-medium">{t(lang, 'f_photos')}</span>
        <div className="flex flex-wrap gap-3">
          {photos.map((p) => (
            <div key={p} className="relative size-24 overflow-hidden rounded-lg bg-secondary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {previews[p] && <img src={previews[p]} alt="" className="size-full object-cover" />}
              <button
                type="button"
                onClick={() => setPhotos((all) => all.filter((x) => x !== p))}
                aria-label={t(lang, 'remove_photo')}
                className="absolute top-1 right-1 rounded-full bg-background/90 p-1"
              >
                <XIcon className="size-4" />
              </button>
            </div>
          ))}
          {photos.length < 3 && (
            <label className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm text-muted-foreground hover:border-primary hover:text-primary">
              <ImagePlusIcon className="size-6" />
              <span className="sr-only">{t(lang, 'f_photos')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => addPhotos(e.target.files)}
              />
            </label>
          )}
        </div>
        {photoError && <p className="text-sm text-destructive">{photoError}</p>}
      </div>

      {listing ? (
        <label className="flex items-center gap-3">
          <Checkbox name="is_active" defaultChecked={listing.is_active} />
          {t(lang, 'f_active')}
        </label>
      ) : (
        <label className="flex items-center gap-3">
          <Checkbox name="rules" required />
          <span>
            {t(lang, 'f_rules')} (
            <Link href="/rules" target="_blank" className="underline underline-offset-4">
              {t(lang, 'nav_rules')}
            </Link>
            )
          </span>
        </label>
      )}

      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {t(lang, listing ? 'save_changes' : 'publish')}
        </Button>
        <Button asChild type="button" size="lg" variant="ghost">
          <Link href="/me">{t(lang, 'cancel')}</Link>
        </Button>
      </div>
    </form>
  )
}
