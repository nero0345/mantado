package org.familytasks.app.notify

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.familytasks.app.core.PlannedReminder
import org.familytasks.app.core.ReminderItem
import org.familytasks.app.core.Task
import org.familytasks.app.core.epochToZoned
import org.familytasks.app.core.remindersForTask
import org.familytasks.app.core.reminderPrefsOf
import org.familytasks.app.data.LocalAccount
import org.familytasks.app.data.MantadoDatabase
import org.familytasks.app.data.Repository
import org.familytasks.app.data.RoomSyncStorage
import org.familytasks.app.data.Session
import org.familytasks.app.data.SyncClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** A reminder that comes again until the task is done (D-218), as the alarms fire it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class RepeatingReminderTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val db = MantadoDatabase.open(context, null)
    private val account = LocalAccount.create("Clara", "Pixel", "Europe/Berlin", "2026-12-05T10:00:00.000Z")
    private val repo = Repository(db, SyncClient(RoomSyncStorage(db), { error("no server") }, "node"), { account.me.id }) {}
    private val session = Session(context).apply { set(account) }
    private val scheduler = ReminderScheduler(context, repo, session, Notifications(context).apply { createChannels() })
    private val shown get() = shadowOf(context.getSystemService(NotificationManager::class.java)).allNotifications

    init { shadowOf(context).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS) }

    @After fun close() = db.close()

    /** A task whose reminder was [minutesAgo], repeated every 10 minutes. */
    private suspend fun plan(minutesAgo: Int): Pair<Task, List<PlannedReminder>> {
        val at = epochToZoned(System.currentTimeMillis() - minutesAgo * 60_000L, "Europe/Berlin")
        val task = repo.createTask("Tablette", dueDate = at.date, dueTime = at.time)
        val items = listOf(ReminderItem.Offset(0))
        repo.setReminders(task.id, items)
        repo.setReminderRepeat(task.id, 10)
        return task to remindersForTask(task, items, account.me.id, reminderPrefsOf(account.me), "Europe/Berlin", 10)
    }

    private suspend fun fire(r: PlannedReminder) = scheduler.fire(r.key, r.taskId, r.fireAt)

    private fun silent(n: Notification) = n.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0

    @Test
    fun lateRepeatsComeOnceAndAreHeard() = runBlocking {
        val (_, planned) = plan(minutesAgo = 25)
        fire(planned[1])
        assertEquals(1, shown.size)
        assertTrue(!silent(shown.single()))
        // The newest one that is due, not the one whose alarm came late.
        assertEquals(planned[2].fireAt, shown.single().`when`)
        val first = shown.single()
        fire(planned[2])
        assertTrue(first === shown.single())
    }

    @Test
    fun noRepeatWhileSnoozedOrDone() = runBlocking {
        val (task, planned) = plan(minutesAgo = 15)
        fire(planned[0])
        assertEquals(1, shown.size)
        scheduler.snooze(planned[0].tag, task.id)
        fire(planned[1])
        assertEquals(0, shown.size)

        val (other, plannedToo) = plan(minutesAgo = 15)
        repo.toggleDone(other)
        fire(plannedToo[1])
        assertEquals(0, shown.size)
    }
}
