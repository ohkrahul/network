import { createElement } from 'react'
import {
  Building2Icon,
  CarIcon,
  FactoryIcon,
  FishIcon,
  GemIcon,
  GraduationCapIcon,
  HeartPulseIcon,
  PaintRollerIcon,
  PartyPopperIcon,
  PlaneIcon,
  ScaleIcon,
  ScissorsIcon,
  ShapesIcon,
  ShieldCheckIcon,
  ShirtIcon,
  SmartphoneIcon,
  SprayCanIcon,
  SproutIcon,
  StoreIcon,
  UtensilsCrossedIcon,
  WrenchIcon,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react'

// One icon per category (slugs from db/migrations), like a directory's category grid.
const ICONS: Record<string, LucideIcon> = {
  jewellery: GemIcon,
  fragrance: SprayCanIcon,
  food: UtensilsCrossedIcon,
  insurance: ShieldCheckIcon,
  property: Building2Icon,
  auto: CarIcon,
  construction: PaintRollerIcon,
  travel: PlaneIcon,
  health: HeartPulseIcon,
  education: GraduationCapIcon,
  finance: ScaleIcon,
  electronics: SmartphoneIcon,
  events: PartyPopperIcon,
  clothing: ShirtIcon,
  pets: FishIcon,
  home: WrenchIcon,
  beauty: ScissorsIcon,
  industrial: FactoryIcon,
  agri: SproutIcon,
  other: ShapesIcon,
}

export const categoryIcon = (slug?: string | null): LucideIcon => (slug && ICONS[slug]) || StoreIcon

/** The icon for a category slug (a stable component, safe to use while rendering). */
export function CategoryIcon({ slug, ...props }: { slug?: string | null } & LucideProps) {
  return createElement(categoryIcon(slug), props) // a fixed icon from the table above, not a new component
}
