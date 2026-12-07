package org.familytasks.wear

import androidx.test.core.app.ApplicationProvider
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.WatchTask
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Complications on the watch face (D-136). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "de")
class ComplicationsTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    private fun state(vararg tasks: WatchTask, loggedIn: Boolean = true): WatchState {
        val snapshot = WatchSnapshot(createdAt = 1, today = "2026-12-07", loggedIn = loggedIn, tasks = tasks.toList())
        return WatchState(snapshot, snapshot, emptyList(), 1, true)
    }

    private fun shortText(progress: TodayProgress?) =
        openTasksData(context, ComplicationType.SHORT_TEXT, progress) as ShortTextComplicationData

    private fun ShortTextComplicationData.textNow() = text.getTextAt(context.resources, java.time.Instant.EPOCH).toString()

    @Test
    fun countsOpenAndDoneFromTheListOfThePhone() {
        val s = state(WatchTask("a", "A", "2026-12-05"), WatchTask("b", "B", "2026-12-07"), WatchTask("c", "C", "2026-12-07", done = true))
        assertEquals(TodayProgress(open = 2, done = 1), todayProgress(s))
        assertNull(todayProgress(state(loggedIn = false)))
        assertNull(todayProgress(WatchState(null, null, emptyList(), 0, null)))
    }

    @Test
    fun showsTheNumberOrATickWhenAllIsDone() {
        assertEquals("2", shortText(TodayProgress(2, 1)).textNow())
        assertEquals("✓", shortText(TodayProgress(0, 3)).textNow())
        assertNotNull(shortText(TodayProgress(2, 1)).tapAction)
        assertTrue(openTasksData(context, ComplicationType.SHORT_TEXT, null) is NoDataComplicationData)
    }

    @Test
    fun ringFillsWithWhatIsDone() {
        val ring = openTasksData(context, ComplicationType.RANGED_VALUE, TodayProgress(open = 1, done = 3)) as RangedValueComplicationData
        assertEquals(3f, ring.value)
        assertEquals(4f, ring.max)
        // An empty day counts as done.
        val empty = openTasksData(context, ComplicationType.RANGED_VALUE, TodayProgress(0, 0)) as RangedValueComplicationData
        assertEquals(empty.max, empty.value)
    }
}
