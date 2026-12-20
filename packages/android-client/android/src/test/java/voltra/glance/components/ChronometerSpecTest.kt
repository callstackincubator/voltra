package voltra.glance.components

import android.view.Gravity
import androidx.glance.text.FontWeight
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import voltra.R
import voltra.styling.TextAlignment

class ChronometerSpecTest {
    private val nowWall = 1_767_225_600_000L
    private val nowElapsed = 50_000_000L

    private fun resolve(
        endAtMs: Long? = null,
        startAtMs: Long? = null,
        durationMs: Long? = null,
        direction: String? = null,
    ) = resolveChronometerSpec(
        endAtMs = endAtMs?.toDouble(),
        startAtMs = startAtMs?.toDouble(),
        durationMs = durationMs?.toDouble(),
        direction = direction,
        nowWallMs = nowWall,
        nowElapsedMs = nowElapsed,
    )

    @Test
    fun countsDownToEndAtOnTheElapsedTimeline() {
        val spec = resolve(endAtMs = nowWall + 5 * 60_000)

        assertEquals(ChronometerSpec(nowElapsed + 5 * 60_000, countDown = true, started = true), spec)
    }

    @Test
    fun treatsAnUnknownDirectionAsDown() {
        val spec = resolve(endAtMs = nowWall + 1_000, direction = "sideways")

        assertEquals(true, spec?.countDown)
    }

    @Test
    fun holdsAFinishedCountdownAtZero() {
        val spec = resolve(endAtMs = nowWall - 10_000)

        assertEquals(ChronometerSpec(nowElapsed, countDown = true, started = false), spec)
    }

    @Test
    fun countsUpFromStartAt() {
        val spec = resolve(startAtMs = nowWall - 90_000, endAtMs = nowWall + 90_000, direction = "up")

        assertEquals(ChronometerSpec(nowElapsed - 90_000, countDown = false, started = true), spec)
    }

    @Test
    fun holdsAFinishedCountUpAtItsFullLength() {
        val spec = resolve(startAtMs = nowWall - 120_000, endAtMs = nowWall - 60_000, direction = "up")

        assertEquals(ChronometerSpec(nowElapsed - 60_000, countDown = false, started = false), spec)
    }

    @Test
    fun runsAnOpenEndedStopwatchFromStartAt() {
        val spec = resolve(startAtMs = nowWall - 30_000, direction = "up")

        assertEquals(ChronometerSpec(nowElapsed - 30_000, countDown = false, started = true), spec)
    }

    @Test
    fun countsDownADurationFromStartAt() {
        val spec = resolve(startAtMs = nowWall - 60_000, durationMs = 180_000)

        assertEquals(ChronometerSpec(nowElapsed + 120_000, countDown = true, started = true), spec)
    }

    @Test
    fun countsDownADurationFromNowWithoutStartAt() {
        val spec = resolve(durationMs = 45_000)

        assertEquals(ChronometerSpec(nowElapsed + 45_000, countDown = true, started = true), spec)
    }

    @Test
    fun prefersEndAtOverDuration() {
        val spec = resolve(endAtMs = nowWall + 10_000, durationMs = 999_000)

        assertEquals(nowElapsed + 10_000, spec?.baseElapsedMs)
    }

    @Test
    fun returnsNullWithoutARange() {
        assertNull(resolve())
        assertNull(resolve(startAtMs = nowWall))
    }

    @Test
    fun picksTheLayoutForTheFontWeight() {
        assertEquals(R.layout.voltra_timer, timerLayoutFor(null))
        assertEquals(R.layout.voltra_timer, timerLayoutFor(FontWeight.Normal))
        assertEquals(R.layout.voltra_timer_medium, timerLayoutFor(FontWeight.Medium))
        assertEquals(R.layout.voltra_timer_bold, timerLayoutFor(FontWeight.Bold))
    }

    @Test
    fun mapsTextAlignmentToGravity() {
        assertEquals(Gravity.CENTER_VERTICAL or Gravity.START, timerGravityFor(TextAlignment.START))
        assertEquals(Gravity.CENTER_VERTICAL or Gravity.CENTER_HORIZONTAL, timerGravityFor(TextAlignment.CENTER))
        assertEquals(Gravity.CENTER_VERTICAL or Gravity.END, timerGravityFor(TextAlignment.END))
    }
}
