/**
 * Visual treatment per group-confidence color, shared by map nodes, the
 * sidebar and the legend. Translucent fills read on both the dark (slate)
 * and light (paper) themes. Unrated is a neutral grey, never red (SPEC F4).
 */

import type { ConfidenceColor } from '@/lib/confidence'

/** Node border + light fill. */
export const NODE_TONE: Record<ConfidenceColor, string> = {
  unrated: 'border-zinc-500/50 bg-card',
  red: 'border-red-500 bg-red-500/15',
  yellow: 'border-amber-400 bg-amber-400/15',
  green: 'border-emerald-500 bg-emerald-500/15',
}

/** A solid swatch: legend dots, sidebar markers and the rater buttons. */
export const SWATCH: Record<ConfidenceColor, string> = {
  unrated: 'bg-zinc-500/60',
  red: 'bg-red-500',
  yellow: 'bg-amber-400',
  green: 'bg-emerald-500',
}

export const COLOR_LABEL: Record<ConfidenceColor, string> = {
  unrated: 'Unrated',
  red: 'Red',
  yellow: 'Yellow',
  green: 'Green',
}
