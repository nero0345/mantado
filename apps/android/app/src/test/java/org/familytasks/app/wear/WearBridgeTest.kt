package org.familytasks.app.wear

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.core.Me
import org.familytasks.app.core.SyncResponse
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.Topic
import org.familytasks.app.core.zonedTimeToEpoch
import org.familytasks.app.data.MantadoDatabase
import org.familytasks.app.data.Repository
import org.familytasks.app.data.RoomSyncStorage
import org.familytasks.app.data.SyncClient
import org.familytasks.wearlink.WatchAction
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class WearBridgeTest {
    private val me = Me("me", "anna", "Anna", defaultReminderMin = 15, alldayReminderTime = null)
    private val now = zonedTimeToEpoch("2026-11-21", "09:00", "Europe/Berlin")

    private fun task(id: String, due: String?, time: String? = null, status: String = TaskStatus.OPEN, topic: String? = null, parent: String? = null, assignee: String? = null) =
        Task(id = id, title = "T-$id", dueDate = due, dueTime = time, status = status, topicId = topic, parentId = parent, creatorId = "me", assigneeId = assignee, createdAt = "2026-11-01T00:00:00Z", sortKey = id)

    @Test
    fun snapshotIsTheStartPageCutDownForTheWatch() {
        val tasks = listOf(
            task("overdue", "2026-11-19"),
            task("mow", "2026-11-21", "10:00", topic = "garden"),
            task("sub1", null, status = TaskStatus.DONE, parent = "mow"),
            task("sub2", null, parent = "mow"),
            task("milk", "2026-11-21"),
            task("bakery", "2026-11-21", status = TaskStatus.DONE),
            task("tomorrow", "2026-11-22"),
            task("delegated", "2026-11-21", assignee = "ben"),
            task("old-done", "2026-11-18", status = TaskStatus.DONE),
            // Overdue, ticked off this morning: not in the list, but part of the day's progress (D-175).
            task("late", "2026-11-19", status = TaskStatus.DONE).copy(doneAt = "2026-11-21T07:00:00Z"),
            task("late-yesterday", "2026-11-19", status = TaskStatus.DONE).copy(doneAt = "2026-11-20T07:00:00Z"),
        )
        val topics = listOf(Topic("garden", "Garten", "#2e7d32", ownerId = "me", createdAt = "2026-11-01T00:00:00Z", icon = "garden"))
        val files = listOf(
            Attachment("f1", "mow", "me", "plan.pdf", "application/pdf", 10, createdAt = "2026-11-01T00:00:00Z"),
            Attachment("f2", "mow", "me", "alt.pdf", "application/pdf", 10, createdAt = "2026-11-01T00:00:00Z", deletedAt = "2026-11-02T00:00:00Z"),
        )
        val s = buildWatchSnapshot(me, tasks, topics, files, emptyMap(), now, unsynced = 2, applied = listOf("a1"))

        assertEquals("2026-11-21", s.today)
        assertEquals("Anna", s.userName)
        // Overdue first; all-day before timed; done last. Not: tomorrow, delegated, old done, subtasks.
        assertEquals(listOf("overdue", "milk", "mow", "bakery"), s.tasks.map { it.id })
        val mow = s.tasks.single { it.id == "mow" }
        assertEquals("Garten", mow.topic)
        assertEquals("#2e7d32", mow.topicColor)
        assertEquals("garden", mow.topicIcon)
        assertEquals(1, mow.attachments)
        assertEquals(1 to 2, mow.subtasksDone to mow.subtasksTotal)
        assertTrue(s.tasks.single { it.id == "bakery" }.done)
        // 15 minutes before 10:00.
        assertEquals(listOf(zonedTimeToEpoch("2026-11-21", "09:45", "Europe/Berlin")), s.reminders.map { it.fireAt })
        assertEquals("T-mow", s.reminders.single().title)
        assertEquals(2, s.unsynced)
        assertEquals(listOf("a1"), s.applied)
        assertEquals(1, s.doneEarlier)
    }

    @Test
    fun snapshotTellsTheWatchTheNewestWatchApp() {
        // D-176: for "Version und Updates" on the watch.
        val release = org.familytasks.app.core.AppRelease("wear", 100031, "0.10.3", 5, "ab", "/apps/wear/download")
        val s = buildWatchSnapshot(me, emptyList(), emptyList(), emptyList(), emptyMap(), now, watchApp = release)
        assertEquals(100031L, s.watchAppCode)
        assertEquals("0.10.3", s.watchAppName)
        val none = buildWatchSnapshot(me, emptyList(), emptyList(), emptyList(), emptyMap(), now)
        assertEquals(0L, none.watchAppCode)
        assertNull(none.watchAppName)
    }

    @Test
    fun withoutAccountTheWatchIsToldToLogIn() {
        val s = buildWatchSnapshot(null, emptyList(), emptyList(), emptyList(), emptyMap(), now)
        assertFalse(s.loggedIn)
        assertTrue(s.tasks.isEmpty())
    }

    private val db = MantadoDatabase.open(ApplicationProvider.getApplicationContext(), null)
    private val client = SyncClient(RoomSyncStorage(db), { req ->
        SyncResponse("1", false, false, emptyList(), req.changes.map { ChangeResult(it.opId, "applied") }, "1:0000:s", "2026-11-21T10:00:00Z")
    }, "node-test")
    private val repo = Repository(db, client, { "me" }) {}

    @After fun close() = db.close()

    @Test
    fun actionsFromTheWatchAreAppliedOnce() = runBlocking {
        val milk = repo.createTask("Milch", dueDate = "2026-11-21")
        val confirmed = applyWatchActions(
            repo,
            listOf(
                WatchAction.SetDone("1", milk.id, true),
                WatchAction.Capture("2", "new-task", "  Brot kaufen "),
                WatchAction.Capture("3", "blank", "   "),
                WatchAction.SetDone("4", "unknown", true),
            ),
            seen = emptySet(),
        )
        assertEquals(listOf("1", "2", "3", "4"), confirmed)
        assertEquals(TaskStatus.DONE, repo.task(milk.id)!!.status)
        val captured = repo.task("new-task")!!
        assertEquals("Brot kaufen", captured.title)
        assertNull("dictated tasks go to the inbox", captured.topicId)
        assertNull(repo.task("blank"))

        // Reopened on the phone; the watch resends "1" because the confirmation got lost.
        repo.setStatus(repo.task(milk.id)!!, TaskStatus.OPEN)
        val again = applyWatchActions(repo, listOf(WatchAction.SetDone("1", milk.id, true), WatchAction.Capture("2", "new-task", "Brot kaufen")), seen = setOf("1", "2"))
        assertEquals(listOf("1", "2"), again)
        assertEquals(TaskStatus.OPEN, repo.task(milk.id)!!.status)
        assertEquals(1, repo.allTasks().count { it.title == "Brot kaufen" })

        // A capture resent without the seen list still creates nothing twice (the id is fixed).
        applyWatchActions(repo, listOf(WatchAction.Capture("9", "new-task", "Brot kaufen")), seen = emptySet())
        assertEquals(1, repo.allTasks().count { it.title == "Brot kaufen" })
    }

    @Test
    fun dictationOnTheWatchUnderstandsDateAndTime() = runBlocking {
        applyWatchActions(repo, listOf(WatchAction.Capture("1", "dentist", "Zahnarzt anrufen morgen um 10 Uhr")), seen = emptySet())
        val task = repo.task("dentist")!!
        assertEquals("Zahnarzt anrufen", task.title)
        assertEquals(java.time.LocalDate.now().plusDays(1).toString(), task.dueDate)
        assertEquals("10:00", task.dueTime)
    }
}
