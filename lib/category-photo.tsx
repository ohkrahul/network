import Image from 'next/image'

// One stock photo per category slug (db/migrations), in public/categories. Credits: public/CREDITS.md.
const SLUGS = new Set(['agri', 'auto', 'beauty', 'clothing', 'construction', 'education', 'electronics', 'events', 'finance', 'food', 'fragrance', 'health', 'home', 'industrial', 'insurance', 'jewellery', 'other', 'pets', 'property', 'travel'])

/** The category's photo, filling its (position: relative) parent. Shown where a listing has no photo of its own. */
export function CategoryPhoto({ slug, sizes, className = '' }: { slug?: string | null; sizes: string; className?: string }) {
  const src = `/categories/${slug && SLUGS.has(slug) ? slug : 'other'}.jpg`
  return <Image src={src} alt="" fill sizes={sizes} className={`object-cover ${className}`} />
}
