import {
  CircleDashed,
  CircleDot,
  Droplet,
  Droplets,
  Flower2,
  Layers,
  Leaf,
  ShieldPlus,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react'

/** Lucide icon names editors can pick for condition and treatment pages (content_pages.icon). */
export const MARKETING_ICON_NAMES = [
  'wind',
  'circle-dashed',
  'snowflake',
  'sparkles',
  'circle-dot',
  'sun',
  'droplets',
  'droplet',
  'layers',
  'waves',
  'sprout',
  'leaf',
  'flower-2',
  'shield-plus',
] as const

export type MarketingIconName = (typeof MARKETING_ICON_NAMES)[number]

/**
 * Icon components for those names. Kept to a fixed set so the bundle only includes what is used.
 */
const ICONS: Record<MarketingIconName, LucideIcon> = {
  wind: Wind,
  'circle-dashed': CircleDashed,
  snowflake: Snowflake,
  sparkles: Sparkles,
  'circle-dot': CircleDot,
  sun: Sun,
  droplets: Droplets,
  droplet: Droplet,
  layers: Layers,
  waves: Waves,
  sprout: Sprout,
  leaf: Leaf,
  'flower-2': Flower2,
  'shield-plus': ShieldPlus,
}

export function isMarketingIconName(name: unknown): name is MarketingIconName {
  return typeof name === 'string' && (MARKETING_ICON_NAMES as readonly string[]).includes(name)
}

export function contentIcon(name: string | null | undefined): LucideIcon {
  return isMarketingIconName(name) ? ICONS[name] : Leaf
}
