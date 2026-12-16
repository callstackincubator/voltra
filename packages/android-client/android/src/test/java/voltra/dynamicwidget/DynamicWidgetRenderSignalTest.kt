package voltra.dynamicwidget

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DynamicWidgetRenderSignalTest {
    @Test
    fun returnsTrueWhenThePlacementRendersAfterTheRedraw() =
        runTest {
            val seen =
                redrawAndAwaitRender(appWidgetId = 11, timeoutMillis = 3_000) { DynamicWidgetRenderSignal.rendered(11) }

            assertTrue(seen)
        }

    @Test
    fun waitsForTheRenderWhileTheTimeoutHasNotPassed() =
        runTest {
            var result: Boolean? = null
            val job = launch { result = redrawAndAwaitRender(12, 3_000) {} }

            advanceTimeBy(2_999)
            runCurrent()
            assertEquals(null, result)

            DynamicWidgetRenderSignal.rendered(12)
            runCurrent()
            assertEquals(true, result)
            job.join()
        }

    @Test
    fun givesUpAfterTheTimeoutWhenNothingRenders() =
        runTest {
            var result: Boolean? = null
            val job = launch { result = redrawAndAwaitRender(13, 3_000) {} }

            advanceTimeBy(3_001)
            runCurrent()

            assertEquals(false, result)
            job.join()
        }

    @Test
    fun theTimeoutAlsoCoversASlowRedraw() =
        runTest {
            val seen =
                redrawAndAwaitRender(14, 3_000) {
                    delay(10_000)
                }

            assertFalse(seen)
        }

    @Test
    fun aRenderOfAnotherPlacementDoesNotEndTheWait() =
        runTest {
            val seen =
                redrawAndAwaitRender(15, 3_000) {
                    DynamicWidgetRenderSignal.rendered(99)
                }

            assertFalse(seen)
        }

    @Test
    fun aRenderWithNobodyWaitingIsIgnoredAndDoesNotLeakIntoTheNextWait() =
        runTest {
            DynamicWidgetRenderSignal.rendered(16)

            val seen = redrawAndAwaitRender(16, 3_000) {}

            assertFalse(seen)
        }

    @Test
    fun aFailingRedrawPropagates() =
        runTest {
            try {
                redrawAndAwaitRender(17, 3_000) { error("boom") }
                throw AssertionError("expected the redraw failure")
            } catch (e: IllegalStateException) {
                assertEquals("boom", e.message)
            }
        }

    @Test
    fun theRedrawStillCompletesWhenTheWaitIsCancelled() =
        runTest {
            var redrawn = false
            val waiter =
                launch {
                    redrawAndAwaitRender(18, 3_000) {
                        delay(100)
                        redrawn = true
                    }
                }
            runCurrent()

            waiter.cancel()
            runCurrent()
            assertFalse(redrawn)

            advanceTimeBy(101)
            runCurrent()
            assertTrue(redrawn)
        }

    @Test
    fun theRedrawStillCompletesWhenTheWaitTimesOut() =
        runTest {
            var redrawn = false

            val seen =
                redrawAndAwaitRender(19, 3_000) {
                    delay(5_000)
                    redrawn = true
                }
            assertFalse(seen)

            advanceTimeBy(2_001)
            runCurrent()
            assertTrue(redrawn)
        }

    @Test
    fun oneWaiterEndingDoesNotStrandAnotherOnTheSamePlacement() =
        runTest {
            var second: Boolean? = null
            val first = launch { redrawAndAwaitRender(20, 3_000) {} }
            launch { second = redrawAndAwaitRender(20, 3_000) {} }
            runCurrent()

            first.cancel()
            runCurrent()
            assertEquals(null, second)

            DynamicWidgetRenderSignal.rendered(20)
            runCurrent()
            assertEquals(true, second)
        }

    @Test
    fun aRenderCompletesEveryWaiterOnThePlacement() =
        runTest {
            val one = DynamicWidgetRenderSignal.expect(21)
            val two = DynamicWidgetRenderSignal.expect(21)

            DynamicWidgetRenderSignal.rendered(21)

            assertTrue(one.isCompleted)
            assertTrue(two.isCompleted)
        }
}
