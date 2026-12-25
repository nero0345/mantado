package org.familytasks.app.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

// A reminder whose time passed before the phone knew the task comes late instead of never (D-177).
class CatchUpTest {
    private val zone = "Europe/Berlin"
    private val prefs = ReminderPrefs(defaultReminderMin = 15, alldayReminderTime = "12:00", alldayReminderDaysBefore = 1)
    private fun task(id: String, time: String) =
        Task(id = id, title = id, dueDate = "2026-12-09", dueTime = time, creatorId = "me", createdAt = "2026-12-01T00:00:00.000Z")
    private fun at(time: String) = zonedTimeToEpoch("2026-12-09", time, zone)

    @Test
    fun aReminderOfTheLastHalfHourIsCaughtUp() {
        val now = at("18:10")
        val tasks = listOf(
            task("missed", "18:20"), // reminder 18:05, five minutes ago
            task("old", "17:50"), // reminder 17:35, too late to still come
            task("coming", "18:40"), // reminder 18:25, still ahead: the alarm handles it
        )
        val missed = missedReminders(tasks, emptyMap(), "me", prefs, zone, now, emptySet())
        assertEquals(listOf("missed"), missed.map { it.taskId })
        assertEquals(at("18:05"), missed.single().fireAt)
    }

    @Test
    fun aShownOrDismissedReminderDoesNotComeAgain() {
        val now = at("18:10")
        val tasks = listOf(task("missed", "18:20"))
        val key = reminderKey("missed", at("18:05"))
        assertEquals(emptyList<PlannedReminder>(), missedReminders(tasks, emptyMap(), "me", prefs, zone, now, setOf(key)))
    }

    @Test
    fun doneTasksAndExplicitlySilentTasksAreNotCaughtUp() {
        val now = at("18:10")
        val done = task("done", "18:20").copy(status = TaskStatus.DONE)
        val silent = task("silent", "18:20")
        val missed = missedReminders(listOf(done, silent), mapOf("silent" to emptyList()), "me", prefs, zone, now, emptySet())
        assertEquals(emptyList<PlannedReminder>(), missed)
    }

    @Test
    fun handledKeysAreForgottenOnceTheyCannotComeUpAgain() {
        val now = at("18:10")
        val recent = reminderKey("a", at("17:50"))
        val old = reminderKey("b", at("16:00"))
        assertEquals(setOf(recent), pruneHandled(setOf(recent, old, "task:x"), now))
        assertEquals(at("17:50"), fireAtOfReminderKey(recent))
        assertNull(fireAtOfReminderKey("task:x"))
    }

    @Test
    fun repeatsFollowTheLastReminderUnderItsTag() {
        val items = listOf(ReminderItem.Offset(60), ReminderItem.Offset(0))
        val planned = remindersForTask(task("a", "18:00"), items, "me", prefs, zone, repeatMin = 30)
        assertEquals(listOf(at("17:00"), at("18:00"), at("18:30"), at("19:00")), planned.take(4).map { it.fireAt })
        assertEquals(listOf(false, false, true, true), planned.take(4).map { it.isRepeat })
        assertEquals(setOf(reminderKey("a", at("18:00"))), planned.drop(1).map { it.tag }.toSet())
        assertEquals(at("18:00") + REPEAT_FOR_MS, planned.last().fireAt)
        assertEquals(2, remindersForTask(task("a", "18:00"), items, "me", prefs, zone, repeatMin = 0).size)
    }
}
