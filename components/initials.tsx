import { cn } from '@/lib/utils'

// A person's initials in a soft brand tint; the same name always gets the same tint.
const TONES = ['bg-accent text-primary', 'bg-[#e8eeff] text-[#2f6bff]', 'bg-[#ece8f7] text-ink', 'bg-[#e6f4ee] text-leaf']

export function Initials({ name, className }: { name: string; className?: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = (words.length ? words.slice(0, 2).map((w) => [...w][0]).join('') : '?').toUpperCase()
  const tone = TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length]
  return (
    <span aria-hidden className={cn('inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold', tone, className)}>
      {letters}
    </span>
  )
}
