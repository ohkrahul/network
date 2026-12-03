'use client'

import { useActionState } from 'react'
import { saveProfile } from '@/app/actions'
import type { Profile } from '@/lib/session'
import { t, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'

export function ProfileForm(props: { profile: Profile; lang: Lang; next?: string; submit: string; askBusiness?: boolean }) {
  const { profile, lang, next, submit } = props
  const [state, action, pending] = useActionState(saveProfile, null)
  return (
    <form action={action} className="mt-4 grid gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid gap-2">
        <Label htmlFor="name">{t(lang, 'name')}</Label>
        <Input id="name" name="name" required minLength={2} maxLength={80} defaultValue={profile.name} autoComplete="name" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="department">{t(lang, 'department')}</Label>
        <Input id="department" name="department" maxLength={80} defaultValue={profile.department} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="whatsapp">{t(lang, 'whatsapp')}</Label>
        <Input
          id="whatsapp"
          name="whatsapp"
          type="tel"
          inputMode="tel"
          placeholder="+91 98765 43210"
          pattern="\+?[0-9 ]{8,16}"
          defaultValue={profile.whatsapp ?? ''}
          aria-describedby="whatsapp-hint"
        />
        <p id="whatsapp-hint" className="text-sm text-muted-foreground">
          {t(lang, 'whatsapp_hint')}
        </p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t(lang, 'language')}</legend>
        <RadioGroup name="lang" defaultValue={profile.lang} className="flex gap-6">
          <label className="flex items-center gap-2">
            <RadioGroupItem value="en" /> English
          </label>
          <label className="flex items-center gap-2">
            <RadioGroupItem value="hi" /> हिन्दी
          </label>
        </RadioGroup>
      </fieldset>
      {props.askBusiness && (
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">{t(lang, 'ask_business')}</legend>
          <p className="-mt-1 text-sm text-muted-foreground">{t(lang, 'ask_business_hint')}</p>
          <RadioGroup name="has_business" defaultValue="no" className="flex flex-wrap gap-x-6 gap-y-2">
            <label className="flex items-center gap-2">
              <RadioGroupItem value="yes" /> {t(lang, 'ask_business_yes')}
            </label>
            <label className="flex items-center gap-2">
              <RadioGroupItem value="no" /> {t(lang, 'ask_business_no')}
            </label>
          </RadioGroup>
        </fieldset>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="text-sm text-leaf">{t(lang, 'saved_ok')}</p>}
      <Button type="submit" size="lg" disabled={pending}>
        {submit}
      </Button>
    </form>
  )
}
