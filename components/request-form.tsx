'use client'

import { useActionState, useState, useTransition } from 'react'
import { SparklesIcon } from 'lucide-react'
import { postRequest, suggestCategoryAction } from '@/app/actions'
import { t, type Lang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

export function RequestForm(props: {
  lang: Lang
  ai: boolean
  initialTitle: string
  initialCategory: string
  initialType?: string
  categories: { slug: string; name: string }[]
}) {
  const { lang } = props
  const [state, action, pending] = useActionState(postRequest, null)
  const [type, setType] = useState<'need' | 'question' | 'discussion'>(
    props.initialType === 'question' || props.initialType === 'discussion' ? props.initialType : 'need',
  )
  const titleKey = type === 'need' ? 'r_title' : `r_title_${type}` as const
  const phKey = type === 'need' ? 'r_title_ph' : `r_title_ph_${type}` as const
  const [category, setCategory] = useState(props.initialCategory)
  const [suggested, setSuggested] = useState('')
  const [, startSuggest] = useTransition()

  // AI suggests a category once there's enough text; the person can always change it.
  function suggest(text: string) {
    if (!props.ai || category || text.trim().length < 6) return
    startSuggest(async () => {
      const slug = await suggestCategoryAction(text)
      if (slug) {
        setCategory((c) => c || slug)
        setSuggested(slug)
      }
    })
  }
  const suggestedName = props.categories.find((c) => c.slug === suggested)?.name

  return (
    <form action={action} className="mt-4 grid gap-4">
      <RadioGroup
        name="type"
        value={type}
        onValueChange={(v) => setType(v as typeof type)}
        aria-label={t(lang, 'post_community')}
        className="grid gap-2"
      >
        {(['need', 'question', 'discussion'] as const).map((k) => (
          <label
            key={k}
            className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background px-3 py-2.5 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent/40"
          >
            <RadioGroupItem value={k} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{t(lang, `type_${k}`)}</span>
              <span className="block text-sm text-muted-foreground">{t(lang, `type_${k}_hint`)}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <div className="grid gap-2">
        <Label htmlFor="r-title">{t(lang, titleKey)}</Label>
        <Input
          id="r-title"
          name="title"
          required
          minLength={3}
          maxLength={120}
          defaultValue={props.initialTitle}
          placeholder={t(lang, phKey)}
          onBlur={(e) => suggest(e.target.value)}
          className="bg-background"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="r-details">{t(lang, 'r_details')}</Label>
        <Textarea
          id="r-details"
          name="details"
          rows={3}
          maxLength={2000}
          className="bg-background"
          onBlur={(e) => suggest(e.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="r-category">{t(lang, 'f_category')}</Label>
        <Select name="category" value={category} onValueChange={setCategory} required>
          <SelectTrigger id="r-category" className="w-full bg-background">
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
        {suggestedName && suggested === category && (
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <SparklesIcon className="size-3.5" aria-hidden /> {t(lang, 'suggest_cat', { cat: suggestedName })}
          </p>
        )}
      </div>
      {type === 'need' && (
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t(lang, 'r_urgency')}</legend>
        <RadioGroup name="urgency" defaultValue="anytime" className="flex flex-wrap gap-x-5 gap-y-2">
          {(['today', 'week', 'anytime'] as const).map((u) => (
            <label key={u} className="flex min-h-9 items-center gap-2">
              <RadioGroupItem value={u} />
              {t(lang, `urg_${u}`)}
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="r-city">{t(lang, 'f_city')}</Label>
          <Input id="r-city" name="city" maxLength={60} className="bg-background" />
        </div>
        {type === 'need' && (
          <div className="grid gap-2">
            <Label htmlFor="r-budget">{t(lang, 'r_budget')}</Label>
            <Input id="r-budget" name="budget" inputMode="numeric" pattern="[0-9,]*" placeholder={t(lang, 'optional')} className="bg-background" />
          </div>
        )}
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {t(lang, type === 'need' ? 'post' : `post_${type}`)}
      </Button>
    </form>
  )
}
