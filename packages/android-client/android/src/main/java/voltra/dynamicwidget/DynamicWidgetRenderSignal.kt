package voltra.dynamicwidget

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * A process-wide "this placement has rendered" signal. The configuration screen (ADR 0015) expects
 * a placement before it asks Glance to redraw it, and the Dynamic Widget render path completes the
 * expectation once the placement's content has been composed. Glance renders in a background job,
 * so the screen uses this to stay in the foreground until that job has run instead of finishing
 * and leaving the job to a battery policy that may hold it back.
 */
internal object DynamicWidgetRenderSignal {
    private val waiters = mutableMapOf<Int, MutableList<CompletableDeferred<Unit>>>()

    /** Starts one wait for the next render of [appWidgetId]. Callers must [cancel] it when done. */
    fun expect(appWidgetId: Int): CompletableDeferred<Unit> {
        val waiter = CompletableDeferred<Unit>()
        synchronized(waiters) { waiters.getOrPut(appWidgetId) { mutableListOf() }.add(waiter) }
        return waiter
    }

    /** Called from the render path. Completes every wait on [appWidgetId]; a no-op when none. */
    fun rendered(appWidgetId: Int) {
        val done = synchronized(waiters) { waiters.remove(appWidgetId) }
        done?.forEach { it.complete(Unit) }
    }

    /** Ends one wait, whether or not it rendered. Other waits on the same id are left alone. */
    fun cancel(
        appWidgetId: Int,
        waiter: CompletableDeferred<Unit>,
    ) {
        synchronized(waiters) {
            val list = waiters[appWidgetId] ?: return
            list.remove(waiter)
            if (list.isEmpty()) waiters.remove(appWidgetId)
        }
    }
}

/**
 * Runs [redraw] and waits for [appWidgetId] to render, for at most [timeoutMillis]. Returns whether
 * the render was seen. A render that never comes ends the wait without throwing, so the caller can
 * always carry on and close. An exception from [redraw] propagates while still waiting.
 *
 * Only the wait is cancellable: [redraw] runs in its own job, so cancelling the caller (the
 * activity being destroyed) or timing out never cuts it off half way.
 */
internal suspend fun redrawAndAwaitRender(
    appWidgetId: Int,
    timeoutMillis: Long,
    redraw: suspend () -> Unit,
): Boolean {
    val rendered = DynamicWidgetRenderSignal.expect(appWidgetId)
    try {
        val redrawJob = CoroutineScope(currentCoroutineContext().minusKey(Job)).async { redraw() }
        return withTimeoutOrNull(timeoutMillis) {
            redrawJob.await()
            rendered.await()
            true
        } == true
    } finally {
        DynamicWidgetRenderSignal.cancel(appWidgetId, rendered)
    }
}
