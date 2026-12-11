'use client'

import Link from 'next/link'
import { useActionState, useRef, useState, useTransition } from 'react'
import { ImagePlusIcon, Loader2Icon, SparklesIcon, XIcon } from 'lucide-react'
import { draftDescriptionAction, mediaTicket, saveListing } from '@/app/actions'
import { tooBig, upload } from '@/lib/upload'
import { t, type Key, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { CatalogueEditor, type CatalogueItem } from '@/components/catalogue-editor'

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
  hours: string | null
  service_area: string | null
  price_note: string | null
  offer_until: string | null
  items: CatalogueItem[]
  business_name: string | null
  website: string | null
  socials: string[]
}

const KINDS = ['business', 'family', 'connect', 'expertise'] as const
const SOCIAL_PH = ['instagram.com/yourshop', 'facebook.com/yourshop', 'youtube.com/@yourshop']
// A web address, with or without https:// (the server checks again). Caught here, a typo keeps the rest of the form.
const WEB = String.raw`(https?:\/\/)?[^\s:\/]+\.[^\s]+`

export function ListingForm(props: {
  lang: Lang
  ai: boolean
  uploads: boolean
  listing: Listing | null
  photoUrls: Record<string, string>
  categories: { slug: string; name: string }[]
}) {
  const { lang, listing } = props
  const [state, action, pending] = useActionState(saveListing, null)
  const [kind, setKind] = useState(listing?.kind ?? 'business')
  const [uploading, setUploading] = useState(0)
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
    const picked = Array.from(files ?? []).slice(0, 3 - photos.length)
    if (!picked.length) return
    const ticket = await mediaTicket({})
    if (!ticket) return setPhotoError(t(lang, 'error_generic'))
    for (const file of picked) {
      if (tooBig(file)) {
        setPhotoError(t(lang, 'photo_too_big'))
        continue
      }
      setUploading((n) => n + 1)
      try {
        const ref = await upload(file, ticket)
        setPhotos((p) => [...p, ref])
        setPreviews((p) => ({ ...p, [ref]: URL.createObjectURL(file) }))
      } catch {
        setPhotoError(t(lang, 'error_generic'))
      } finally {
        setUploading((n) => n - 1)
      }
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
            <label key={k} className="flex items-start gap-3 rounded-lg border bg-background px-3 py-2.5 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent/40">
              <RadioGroupItem value={k} className="mt-1" />
              <span>
                <span className="block font-medium">{t(lang, `kind_${k}` as Key)}</span>
                <span className="block text-sm text-muted-foreground">{t(lang, `kind_${k}_hint` as Key)}</span>
              </span>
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

      {kind !== 'expertise' && (
        <div className="grid gap-2">
          <Label htmlFor="business_name">{t(lang, 'f_business_name')}</Label>
          <Input
            id="business_name"
            name="business_name"
            maxLength={80}
            defaultValue={listing?.business_name ?? ''}
            placeholder={t(lang, 'f_business_name_ph')}
            autoComplete="organization"
          />
        </div>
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

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div className="grid gap-2">
          <Label htmlFor="offer">{t(lang, 'f_offer')}</Label>
          <Input id="offer" name="offer" maxLength={200} defaultValue={listing?.offer ?? ''} placeholder={t(lang, 'f_offer_ph')} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="offer_until">{t(lang, 'f_offer_until')}</Label>
          <Input id="offer_until" name="offer_until" type="date" defaultValue={listing?.offer_until ?? ''} />
        </div>
      </div>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-medium">{t(lang, 'f_details')}</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="hours">{t(lang, 'f_hours')}</Label>
            <Input id="hours" name="hours" maxLength={80} defaultValue={listing?.hours ?? ''} placeholder={t(lang, 'f_hours_ph')} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="service_area">{t(lang, 'f_area')}</Label>
            <Input id="service_area" name="service_area" maxLength={120} defaultValue={listing?.service_area ?? ''} placeholder={t(lang, 'f_area_ph')} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="price_note">{t(lang, 'f_price')}</Label>
            <Input id="price_note" name="price_note" maxLength={80} defaultValue={listing?.price_note ?? ''} placeholder={t(lang, 'f_price_ph')} />
          </div>
        </div>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-medium">{t(lang, 'f_links')}</legend>
        <p className="-mt-2 text-sm text-muted-foreground">{t(lang, 'f_links_hint')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="website">{t(lang, 'f_website')}</Label>
            <Input id="website" name="website" inputMode="url" autoComplete="url" maxLength={300} pattern={WEB} title={t(lang, 'f_links_bad')} defaultValue={listing?.website ?? ''} placeholder={t(lang, 'f_website_ph')} />
          </div>
          {SOCIAL_PH.map((ph, i) => (
            <div key={ph} className="grid gap-2">
              <Label htmlFor={`social${i}`}>{t(lang, 'f_social', { n: i + 1 })}</Label>
              <Input id={`social${i}`} name="socials" inputMode="url" maxLength={300} pattern={WEB} title={t(lang, 'f_links_bad')} defaultValue={listing?.socials?.[i] ?? ''} placeholder={ph} />
            </div>
          ))}
        </div>
      </fieldset>

      <CatalogueEditor
        lang={lang}
        initial={listing?.items ?? []}
        photoUrls={props.photoUrls}
        uploads={props.uploads}
        onBusy={(d) => setUploading((n) => n + d)}
      />

      <div className="grid gap-2">
        <span className="text-sm font-medium">{t(lang, 'f_photos')}</span>
        <div className="flex flex-wrap gap-3">
          {photos.map((p) => (
            <div key={p} className="relative size-24 overflow-hidden rounded-lg bg-secondary">
              {previews[p] &&
                (p.startsWith('video/') && previews[p].startsWith('blob:') ? (
                  <video src={previews[p]} muted className="size-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previews[p]} alt="" className="size-full object-cover" />
                ))}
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
          {Array.from({ length: uploading }, (_, i) => (
            <div key={`up-${i}`} className="flex size-24 flex-col items-center justify-center gap-1 rounded-lg border bg-secondary text-xs text-muted-foreground" role="status">
              <Loader2Icon className="size-5 animate-spin text-primary" aria-hidden />
              {t(lang, 'uploading_short')}
            </div>
          ))}
          {props.uploads && photos.length + uploading < 3 && (
            <label className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm text-muted-foreground hover:border-primary hover:text-primary">
              <ImagePlusIcon className="size-6" />
              <span className="sr-only">{t(lang, 'f_photos')}</span>
              <input
                type="file"
                accept="image/*,video/*"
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
        <Button type="submit" size="lg" disabled={pending || uploading > 0}>
          {t(lang, listing ? 'save_changes' : 'publish')}
        </Button>
        <Button asChild type="button" size="lg" variant="ghost">
          <Link href="/me">{t(lang, 'cancel')}</Link>
        </Button>
      </div>
    </form>
  )
}
