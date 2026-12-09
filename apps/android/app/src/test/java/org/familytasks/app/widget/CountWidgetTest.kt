package org.familytasks.app.widget

import android.graphics.Color as AndroidColor
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.ui.Manta
import org.familytasks.app.ui.Themes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

/** The small widget "Offene Aufgaben" (D-135). */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CountWidgetTest {
    private val today = "2026-12-07"

    private fun task(id: String, due: String?, status: String = TaskStatus.OPEN, assignee: String? = "me", creator: String = "me", doneOn: String = today) =
        Task(
            id = id, title = id, dueDate = due, status = status, creatorId = creator, assigneeId = assignee, createdAt = "2026-12-01T00:00:00.000Z",
            doneAt = if (status == TaskStatus.DONE) "${doneOn}T12:00:00.000Z" else null,
        )

    @Test
    fun anOverdueTaskTickedOffTodayCountsAsDone() {
        val tasks = listOf(
            task("late, now done", "2026-12-05", TaskStatus.DONE),
            task("late", "2026-12-05"),
            task("done yesterday", "2026-12-05", TaskStatus.DONE, doneOn = "2026-12-06"),
        )
        assertEquals(WidgetCount(open = 1, overdue = 1, done = 1), widgetCount(tasks, today, "me"))
    }

    @Test
    fun countsMyOpenTasksOfTodayWithTheOverdueOnes() {
        val tasks = listOf(
            task("late", "2026-12-05"),
            task("today", today),
            task("done today", today, TaskStatus.DONE),
            task("tomorrow", "2026-12-08"),
            task("no date", null),
            task("someone else's", today, assignee = "ben", creator = "ben"),
        )
        assertEquals(WidgetCount(open = 2, overdue = 1, done = 1), widgetCount(tasks, today, "me"))
    }

    @Test
    fun hasNothingOpenWhenAllOfTodayIsDone() {
        val tasks = listOf(task("a", today, TaskStatus.DONE), task("b", "2026-12-09"))
        assertEquals(WidgetCount(open = 0, overdue = 0, done = 1), widgetCount(tasks, today, "me"))
        assertEquals(1f, widgetCount(tasks, today, "me").progress)
        // A day without tasks counts as done, so the ring is closed.
        assertEquals(1f, WidgetCount(0, 0, 0).progress)
        assertEquals(0.25f, WidgetCount(open = 3, overdue = 0, done = 1).progress)
    }

    @Test
    fun drawsRingAndWavesForEveryScheme() {
        for (theme in Themes.all) {
            val ring = ringPicture(WidgetCount(open = 0, overdue = 0, done = 2), theme, Manta.variant(null), 200, 2.5f)
            assertEquals(200, ring.width)
            val waves = wavesPicture(theme, 300, 150, 2.5f)
            assertEquals(150, waves.height)
        }
    }

    @Test
    fun drawsTheMantaOfEveryVariantIntoAPicture() {
        for (theme in listOf(Themes.resolve("light", false), Themes.resolve("dark", true))) {
            for (variant in Manta.variants) {
                val picture = mantaPicture(variant, theme, 240, 160, 2.5f)
                assertEquals(240, picture.width)
                assertEquals(160, picture.height)
                val pixels = IntArray(240 * 160).also { picture.getPixels(it, 0, 240, 0, 0, 240, 160) }
                val drawn = pixels.count { AndroidColor.alpha(it) > 0 }
                // Something visible ("Linie" is only an outline), but not a filled rectangle.
                assertTrue("${variant.id} on ${theme.id}: $drawn pixels", drawn in 500..30_000)
            }
        }
    }
}
