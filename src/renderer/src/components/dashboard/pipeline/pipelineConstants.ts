// Pipeline visualization constants

export { UPGRADE_WINDOW_DAYS } from '../../../../../shared/pipelineConstants'
export const DETAIL_LIMIT = 100

export const TIER_ORDER = ['SD', '720p', '1080p', '4K SDR', '4K HDR']
export const MUSIC_TIER_ORDER = ['LOSSY_LOW', 'LOSSY_MID', 'LOSSY_HIGH', 'LOSSLESS', 'HI_RES']

// Video tier colors — quality progression: rose → blue → cyan → purple
const TIER_COLORS_DARK: Record<string, string> = {
  SD: 'hsl(345 50% 62%)',
  '720p': 'hsl(230 50% 68%)',
  '1080p': 'hsl(190 60% 55%)',
  '4K': 'hsl(265 60% 72%)',
  '4K SDR': 'hsl(265 60% 72%)',
  '4K HDR': 'hsl(280 65% 72%)',
  // Music tiers — warm teal ramp (hue 155-175), distinct from video
  LOSSY_LOW: 'hsl(155 40% 52%)',
  LOSSY_MID: 'hsl(160 50% 50%)',
  LOSSY_HIGH: 'hsl(165 55% 52%)',
  LOSSLESS: 'hsl(170 60% 55%)',
  HI_RES: 'hsl(175 65% 60%)',
}
const TIER_COLORS_LIGHT: Record<string, string> = {
  SD: 'hsl(345 45% 46%)',
  '720p': 'hsl(230 40% 48%)',
  '1080p': 'hsl(190 65% 38%)',
  '4K': 'hsl(265 50% 52%)',
  '4K SDR': 'hsl(265 50% 52%)',
  '4K HDR': 'hsl(280 55% 52%)',
  // Music tiers
  LOSSY_LOW: 'hsl(155 40% 36%)',
  LOSSY_MID: 'hsl(160 45% 34%)',
  LOSSY_HIGH: 'hsl(165 50% 34%)',
  LOSSLESS: 'hsl(170 55% 36%)',
  HI_RES: 'hsl(175 60% 38%)',
}

const C_DARK = {
  unknownTier: 'hsl(220 8% 50%)',
  idle: 'hsl(220 10% 58%)',
  wishlist: 'hsl(213 85% 62%)',
  done: 'hsl(145 60% 50%)',
  issues: 'hsl(38 85% 58%)',
  collection: 'hsl(280 45% 65%)',
  series: 'hsl(325 50% 65%)',
  music: 'hsl(170 55% 55%)',
  other: 'hsl(220 10% 72%)',
}
const C_LIGHT = {
  unknownTier: 'hsl(220 10% 46%)',
  idle: 'hsl(220 12% 42%)',
  wishlist: 'hsl(213 80% 42%)',
  issues: 'hsl(38 75% 42%)',
  done: 'hsl(145 55% 36%)',
  collection: 'hsl(280 40% 48%)',
  series: 'hsl(325 45% 48%)',
  music: 'hsl(170 50% 36%)',
  other: 'hsl(220 10% 50%)',
}

export function getTierColors(isDark: boolean): Record<string, string> {
  return isDark ? TIER_COLORS_DARK : TIER_COLORS_LIGHT
}

export function getStatusColors(isDark: boolean) {
  return isDark ? C_DARK : C_LIGHT
}

export const TIER_COLORS = TIER_COLORS_DARK
export const C = C_DARK

// Music tier display names
export const MUSIC_TIER_LABELS: Record<string, string> = {
  HI_RES: 'Hi-Res',
  LOSSLESS: 'Lossless',
  LOSSY_HIGH: 'High Lossy',
  LOSSY_MID: 'Mid Lossy',
  LOSSY_LOW: 'Low Lossy',
}

export const LINK_DIM = 0.08
export const LINK_REST_EXPANDED = 0.5
export const LINK_REST_COMPACT = 0.35
export const LINK_HOT = 0.85
export const LINK_DONE = 0.6
