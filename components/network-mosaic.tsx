import { categoryIcon } from '@/lib/category-icons'
import { cn } from '@/lib/utils'

// Every kind of business on the network, as a grid of category tiles that light up in turn:
// the tool's idea (many colleagues' businesses, one place) without picturing any one trade.
const SLUGS = [
  'jewellery', 'food', 'insurance', 'property', 'auto', 'construction', 'travel', 'health', 'education', 'finance',
  'electronics', 'events', 'clothing', 'pets', 'home', 'beauty', 'industrial', 'agri', 'fragrance', 'other',
]

export function NetworkMosaic({
  cols,
  rows,
  tone = 'dark',
  className,
}: {
  cols: number
  rows: number
  tone?: 'dark' | 'light'
  className?: string
}) {
  return (
    <div
      aria-hidden
      data-tone={tone}
      className={cn('network-mosaic grid gap-2.5', className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: cols * rows }, (_, i) => {
        const Icon = categoryIcon(SLUGS[(i * 7 + Math.floor(i / cols)) % SLUGS.length])
        return (
          // A different delay per tile so the glow wanders across the grid instead of sweeping in rows.
          <div key={i} className="mosaic-tile flex aspect-square items-center justify-center rounded-xl" style={{ animationDelay: `${((i * 37) % 47) / 4}s` }}>
            <Icon className="size-[38%]" strokeWidth={1.6} />
          </div>
        )
      })}
    </div>
  )
}
