package voltra.glance.components

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.toArgb
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.text.FontWeight
import voltra.R
import voltra.glance.LocalVoltraRenderContext
import voltra.glance.applyClickableIfNeeded
import voltra.glance.resolveAndApplyStyle
import voltra.glance.resolveElementStyle
import voltra.models.VoltraElement
import voltra.styling.JSColorParser
import voltra.styling.TextAlignment
import voltra.styling.VoltraColorValue
import voltra.styling.resolveColor
import voltra.styling.toColorProvider

/**
 * What a framework `Chronometer` needs to show one timer: its base on the
 * [SystemClock.elapsedRealtime] timeline, which way it counts, and whether it ticks.
 *
 * A stopped chronometer shows the fixed value `base` encodes, which is how a finished timer
 * holds its final value instead of running past it.
 */
internal data class ChronometerSpec(
    val baseElapsedMs: Long,
    val countDown: Boolean,
    val started: Boolean,
)

/**
 * Resolves the timer props to a [ChronometerSpec], with the same range rules as the iOS `Timer`:
 * `endAtMs` wins, then `startAtMs` plus `durationMs` (from now when there is no start), and an
 * up-counting timer with only `startAtMs` is an open-ended stopwatch.
 *
 * Chronometer counts against [SystemClock.elapsedRealtime], so wall-clock props are moved onto
 * that timeline using the two clocks read at the same moment. Returns null when the props
 * describe no range, as iOS renders nothing then.
 */
internal fun resolveChronometerSpec(
    endAtMs: Double?,
    startAtMs: Double?,
    durationMs: Double?,
    direction: String?,
    nowWallMs: Long,
    nowElapsedMs: Long,
): ChronometerSpec? {
    val countsDown = direction?.lowercase() != "up"

    if (!countsDown && startAtMs != null && endAtMs == null && durationMs == null) {
        return ChronometerSpec(
            baseElapsedMs = nowElapsedMs - (nowWallMs - startAtMs.toLong()),
            countDown = false,
            started = true,
        )
    }

    val startMs: Long
    val endMs: Long
    when {
        endAtMs != null -> {
            endMs = endAtMs.toLong()
            startMs = startAtMs?.toLong() ?: nowWallMs
        }

        durationMs != null -> {
            startMs = startAtMs?.toLong() ?: nowWallMs
            endMs = maxOf(startMs + maxOf(0L, durationMs.toLong()), nowWallMs)
        }

        else -> {
            return null
        }
    }

    val finished = nowWallMs >= endMs
    return if (countsDown) {
        if (finished) {
            ChronometerSpec(baseElapsedMs = nowElapsedMs, countDown = true, started = false)
        } else {
            ChronometerSpec(baseElapsedMs = nowElapsedMs + (endMs - nowWallMs), countDown = true, started = true)
        }
    } else {
        if (finished) {
            ChronometerSpec(
                baseElapsedMs = nowElapsedMs - maxOf(0L, endMs - startMs),
                countDown = false,
                started = false,
            )
        } else {
            ChronometerSpec(baseElapsedMs = nowElapsedMs - (nowWallMs - startMs), countDown = false, started = true)
        }
    }
}

/** The layout that carries the requested weight, as a `RemoteViews` cannot set a typeface. */
internal fun timerLayoutFor(fontWeight: FontWeight?): Int =
    when (fontWeight) {
        FontWeight.Bold -> R.layout.voltra_timer_bold
        FontWeight.Medium -> R.layout.voltra_timer_medium
        else -> R.layout.voltra_timer
    }

internal fun timerGravityFor(alignment: TextAlignment): Int =
    Gravity.CENTER_VERTICAL or
        when (alignment) {
            TextAlignment.START -> Gravity.START
            TextAlignment.CENTER -> Gravity.CENTER_HORIZONTAL
            TextAlignment.END -> Gravity.END
        }

/**
 * Renders a countdown or stopwatch as a framework `Chronometer` inside the widget.
 *
 * Glance has no ticking text, and redrawing the widget every second is not an option, so the
 * timer is a `Chronometer` embedded through [AndroidRemoteViews]: the launcher advances it on its
 * own, and the widget only needs a redraw when the timer should change state, such as at
 * `endAtMs`. A countdown that reaches zero before that redraw keeps going below zero, which is
 * the platform's behavior; a timer that has already finished when rendered holds at its final
 * value.
 *
 * Color, size, weight and alignment come from the text style. Custom font families are not
 * applied, as a `RemoteViews` cannot load a typeface.
 */
@Composable
fun RenderTimer(
    element: VoltraElement,
    modifier: GlanceModifier? = null,
) {
    val renderContext = LocalVoltraRenderContext.current
    val finalModifier =
        applyClickableIfNeeded(
            modifier ?: resolveAndApplyStyle(element, renderContext.sharedStyles).modifier,
            element.p,
            element.i,
            renderContext.widgetId,
            element.t,
            element.hashCode(),
        )

    val props = element.p
    val spec =
        resolveChronometerSpec(
            endAtMs = (props?.get("endAtMs") as? Number)?.toDouble(),
            startAtMs = (props?.get("startAtMs") as? Number)?.toDouble(),
            durationMs = (props?.get("durationMs") as? Number)?.toDouble(),
            direction = props?.get("direction") as? String,
            nowWallMs = System.currentTimeMillis(),
            nowElapsedMs = SystemClock.elapsedRealtime(),
        ) ?: return

    val context = LocalContext.current
    val textStyle =
        resolveElementStyle(element, renderContext.sharedStyles)?.text ?: voltra.styling.TextStyle.Default
    val color = JSColorParser.parse(props?.get("color")) ?: textStyle.color
    val fontSizeSp = (props?.get("fontSize") as? Number)?.toFloat() ?: textStyle.fontSize.value

    val views = RemoteViews(context.packageName, timerLayoutFor(textStyle.fontWeight))
    views.setChronometer(R.id.voltra_timer, spec.baseElapsedMs, null, spec.started)
    views.setChronometerCountDown(R.id.voltra_timer, spec.countDown)
    if (fontSizeSp > 0f) {
        views.setTextViewTextSize(R.id.voltra_timer, TypedValue.COMPLEX_UNIT_SP, fontSizeSp)
    }
    views.setInt(R.id.voltra_timer, "setGravity", timerGravityFor(textStyle.alignment))
    applyTimerTextColor(views, color, context)

    AndroidRemoteViews(remoteViews = views, modifier = finalModifier)
}

/**
 * Sets the text color. A theme color on Android 12+ is set as a day/night pair, so the launcher
 * switches it with the system theme without waiting for a redraw, like Glance's own text.
 */
@Composable
private fun applyTimerTextColor(
    views: RemoteViews,
    color: VoltraColorValue?,
    context: Context,
) {
    when {
        color == null -> {
            views.setTextColor(R.id.voltra_timer, android.graphics.Color.BLACK)
        }

        color is VoltraColorValue.Dynamic && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val provider = color.role.toColorProvider()
            views.setColorInt(
                R.id.voltra_timer,
                "setTextColor",
                provider.getColor(context.withNightMode(night = false)).toArgb(),
                provider.getColor(context.withNightMode(night = true)).toArgb(),
            )
        }

        else -> {
            views.setTextColor(R.id.voltra_timer, color.resolveColor(context).toArgb())
        }
    }
}

private fun Context.withNightMode(night: Boolean): Context {
    val configuration = Configuration(resources.configuration)
    configuration.uiMode =
        (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
        if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    return createConfigurationContext(configuration)
}
