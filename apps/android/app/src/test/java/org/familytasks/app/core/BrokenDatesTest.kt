package org.familytasks.app.core

import org.familytasks.wearlink.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

// Dates synced from other people's devices may be broken (2026-02-31, NaN-NaN-NaN). One such record
// must only lose its own reminder, never the others or the app (D-129).
class BrokenDatesTest {
    private val zone = "Europe/Berlin"
    private val prefs = ReminderPrefs(defaultReminderMin = 15, alldayReminderTime = "12:00", alldayReminderDaysBefore = 1)
    private fun task(id: String, date: String?, time: String?) =
        Task(id = id, title = id, dueDate = date, dueTime = time, creatorId = "me", createdAt = "2026-11-01T00:00:00.000Z")

    @Test
    fun plansTheOtherTasksAroundABrokenOne() {
        val good = task("good", "2026-11-21", "10:00")
        val tasks = listOf(
            task("feb31", "2026-02-31", "10:00"),
            good,
            task("allday", "2027-02-29", null),
            task("at", "2026-11-21", "11:00"),
        )
        val items = mapOf("at" to listOf<ReminderItem>(ReminderItem.At("NaN-NaN-NaNT10:00")))
        val from = zonedTimeToEpoch("2026-11-21", "00:00", zone)
        val to = zonedTimeToEpoch("2026-11-22", "00:00", zone)
        val planned = remindersBetween(tasks, items, "me", prefs, zone, from, to)
        assertEquals(listOf("good"), planned.map { it.taskId })
        assertEquals(zonedTimeToEpoch("2026-11-21", "09:45", zone), planned.single().fireAt)
    }

    @Test
    fun showsABrokenDateInsteadOfCrashing() {
        assertEquals("2026-02-31", describeDay("2026-02-31", "2026-11-21", Lang.DE))
        assertNull(parseDateOrNull("2027-02-29"))
        assertNull(zonedTimeToEpochOrNull("2026-04-31", "10:00", zone))
    }
}
