import Image from 'next/image'
import logo from '@/public/brand/tsbi-logo.png'
import { cn } from '@/lib/utils'

/** The TSBI logo with the product name beside it, the way an in-house tool carries the company mark. */
export function Brand({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={cn('inline-flex items-center', size === 'lg' ? 'gap-4' : 'gap-3', className)}>
      <Image
        src={logo}
        alt="TSBI, the small big idea"
        priority
        className={cn('w-auto', size === 'sm' ? 'h-9' : size === 'md' ? 'h-12' : 'h-16')}
      />
      <span
        className={cn(
          'border-l border-ink/20 font-semibold tracking-tight text-ink',
          size === 'lg' ? 'pl-4 text-2xl' : size === 'md' ? 'pl-3 text-lg' : 'pl-2.5 text-base',
        )}
      >
        Network
      </span>
    </span>
  )
}
