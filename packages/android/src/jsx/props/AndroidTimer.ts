// 🤖 AUTO-GENERATED from data/components.json
// DO NOT EDIT MANUALLY - Changes will be overwritten
// Schema version: 1.0.0

import type { VoltraBaseProps } from '../baseProps'

export type AndroidTimerProps = VoltraBaseProps & {
  /** End time in milliseconds since epoch */
  endAtMs?: number
  /** Start time in milliseconds since epoch */
  startAtMs?: number
  /** Duration in milliseconds, from startAtMs (or now) when endAtMs is not set */
  durationMs?: number
  /** Count direction */
  direction?: 'up' | 'down'
  /** Text color */
  color?: string
  /** Font size */
  fontSize?: number
}
