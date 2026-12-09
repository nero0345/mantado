package org.familytasks.app.data

import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.familytasks.app.core.ChangeResult
import org.familytasks.app.core.Entity
import org.familytasks.app.core.PostponeTarget
import org.familytasks.app.core.ReminderItem
import org.familytasks.app.core.SyncRequest
import org.familytasks.app.core.SyncResponse
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Repository on a real (in-memory) Room database. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RepositoryRoomTest {
    private val db = MantadoDatabase.open(ApplicationProvider.getApplicationContext(), null)
    private val sent = mutableListOf<SyncRequest>()
    private val client = SyncClient(RoomSyncStorage(db), { req ->
        sent += req
        SyncResponse("1", false, false, emptyList(), req.changes.map { ChangeResult(it.opId, "applied") }, "1:0000:s", "2026-11-21T10:00:00Z")
    }, "node-test")
    private var localChanges = 0
    private val repo = Repository(db, client, { "me" }) { localChanges++ }

    @After fun close() = db.close()

    @Test
    fun createUpdateAndSyncGoThroughTheOutbox() = runBlocking {
        val task = repo.createTask("  Einkaufen  ", dueDate = "2026-11-21")
        assertEquals("Einkaufen", repo.task(task.id)!!.title)
        assertEquals(1, repo.pendingChanges.first())
        repo.setStatus(task, "done")
        assertEquals("done", repo.task(task.id)!!.status)
        assertEquals(2, repo.pendingChanges.first())
        assertEquals(2, localChanges)

        client.sync()
        assertEquals(0, repo.pendingChanges.first())
        val changes = sent.single().changes
        assertEquals(listOf("title", "due_date", "sort_key"), changes[0].fields.keys.filter { it in setOf("title", "due_date", "sort_key") })
        assertEquals("done", changes[1].fields["status"]!!.jsonPrimitive.content)
    }

    @Test
    fun postponeCountsOptimistically() = runBlocking {
        val task = repo.createTask("Arzt", dueDate = "2026-11-21")
        repo.postpone(task, PostponeTarget.OnDate("2026-11-25"))
        val moved = repo.task(task.id)!!
        assertEquals("2026-11-25", moved.dueDate)
        assertEquals(1, moved.postponeCount)
    }

    @Test
    fun deletingATopicMovesItsTasksToTheInbox() = runBlocking {
        val topic = repo.createTopic("Garten", emptyList())
        val task = repo.createTask("Hecke", topicId = topic.id)
        repo.deleteTopic(topic.id)
        assertNull(repo.task(task.id)!!.topicId)
        assertTrue(repo.topics.first().isEmpty())
    }

    @Test
    fun deletingAShoppingListDeletesItsItems() = runBlocking {
        val list = repo.createTopic("Einkauf", emptyList(), shopping = true)
        val milk = repo.createTask("Milch", topicId = list.id)
        val other = repo.createTask("Hecke")
        repo.deleteTopic(list.id)
        assertNull(repo.task(milk.id))
        assertEquals(other.id, repo.task(other.id)!!.id)
    }

    @Test
    fun remindersAreCreatedOnceThenUpdated() = runBlocking {
        val task = repo.createTask("Termin", dueDate = "2026-11-22", dueTime = "10:00")
        repo.setReminders(task.id, listOf(ReminderItem.Offset(30)))
        repo.setReminders(task.id, emptyList())
        assertEquals(emptyList<ReminderItem>(), repo.reminder(task.id)!!.items)
        client.sync()
        val reminderChanges = sent.single().changes.filter { it.entity == Entity.REMINDER }
        assertEquals(2, reminderChanges.size)
    }

    @Test
    fun shoppingItemsMergeAndDepartmentsAreRemembered() = runBlocking {
        val list = repo.createTopic("Einkauf", emptyList(), shopping = true)
        val milk = repo.createTask("Milch", topicId = list.id)
        assertEquals("3× Milch", repo.addShoppingItem(list.id, "2 milch"))
        assertEquals("3× Milch", repo.task(milk.id)!!.title)
        assertNull(repo.addShoppingItem(list.id, "Brot"))
        // A hidden item (deleted with undo pending) does not count.
        assertNull(repo.addShoppingItem(list.id, "Milch", hidden = setOf(milk.id)))

        repo.setShoppingSection(repo.topics.first().single(), "2× Zahnpasta", "household")
        assertEquals(mapOf("zahnpasta" to "household"), repo.topics.first().single().shoppingSections)

        client.sync()
        val topicChanges = sent.single().changes.filter { it.entity == Entity.TOPIC }
        // Servers before D-157 reject the field, so a new list does not send it.
        assertTrue("shopping_sections" !in topicChanges[0].fields)
        assertEquals("household", topicChanges[1].fields["shopping_sections"]!!.jsonObject["zahnpasta"]!!.jsonPrimitive.content)
    }

    @Test
    fun aListWithoutDepartmentsSendsTheSwitchOnlyWhenOff() = runBlocking {
        repo.createTopic("Einkauf", emptyList(), shopping = true)
        repo.createTopic("Baumarkt", emptyList(), shopping = true, sorted = false)
        assertEquals(listOf(true, false), repo.topics.first().sortedBy { it.sortKey }.map { it.shoppingSorted })
        client.sync()
        val created = sent.single().changes.filter { it.entity == Entity.TOPIC }
        // A server from before D-159 rejects the field, so the default is not sent.
        assertTrue("shopping_sorted" !in created[0].fields)
        assertEquals("false", created[1].fields["shopping_sorted"]!!.jsonPrimitive.content)
    }

    @Test
    fun severalTasksChangeAtOnceAndComeBack() = runBlocking {
        val a = repo.createTask("A", dueDate = "2026-12-09", dueTime = "10:00")
        val b = repo.createTask("B")
        val c = repo.createTask("C", dueDate = "2026-12-10")
        val undo = repo.updateTasks(listOf(a, b, c).map { repo.task(it.id)!! }) { t ->
            mapOf("due_date" to field("2026-12-10"), "due_time" to field(t.dueTime))
        }
        // C had that date already, so only A and B changed.
        assertEquals(listOf(a.id, b.id), undo.map { it.first })
        assertEquals(listOf("2026-12-10", "2026-12-10", "2026-12-10"), listOf(a, b, c).map { repo.task(it.id)!!.dueDate })
        assertEquals("10:00", repo.task(a.id)!!.dueTime)
        repo.restore(undo)
        assertEquals(listOf("2026-12-09", null, "2026-12-10"), listOf(a, b, c).map { repo.task(it.id)!!.dueDate })
    }

    @Test
    fun quickAddReadsDateTimePriorityAndProject() = runBlocking {
        val topic = repo.createTopic("Garten", emptyList())
        val task = repo.createQuickTask("Rasen mähen morgen 9 Uhr !hoch #garten", today = "2026-12-09")
        assertEquals("Rasen mähen", task.title)
        assertEquals("2026-12-10", task.dueDate)
        assertEquals("09:00", task.dueTime)
        assertEquals(3, task.priority)
        assertEquals(topic.id, task.topicId)
        val kept = repo.createQuickTask("Brot morgen", ignore = setOf(org.familytasks.app.core.QuickPartKind.DATE), today = "2026-12-09")
        assertEquals("Brot morgen" to null, kept.title to kept.dueDate)
    }
}
