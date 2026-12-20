import { VoltraAndroidTextStyleProp } from '../styles/types.js'
import { createVoltraComponent } from './createVoltraComponent.js'
import type { AndroidTimerProps } from './props/AndroidTimer.js'

export type TimerProps = Omit<AndroidTimerProps, 'style'> & {
  style?: VoltraAndroidTextStyleProp
}

/**
 * Countdown or stopwatch text that keeps ticking between widget updates. The launcher advances it
 * every second, so it stays current without scheduling a redraw per tick.
 */
export const Timer = createVoltraComponent<TimerProps>('AndroidTimer')
