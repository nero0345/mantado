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
import org.familytasks.app.core.Template
import org.familytasks.app.core.TemplateItem
import org.familytasks.app.core.TemplateSubtask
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
    fun duplicatingCopiesFieldsSubtasksAndRemindersOnly() = runBlocking {
        db.records().put(RecordRow(Entity.USER, "ben", """{"id":"ben","username":"ben","display_name":"Ben"}"""))
        val task = repo.createTask("Geburtstag", dueDate = "2026-12-01", dueTime = "15:00", assigneeId = "ben", priority = 2)
        repo.updateTask(task.id, mapOf("description" to field("Kuchen"), "location" to field("Garten"), "recurrence" to field("FREQ=DAILY")))
        val invite = repo.createTask("Einladen", parentId = task.id)
        repo.createTask("Backen", parentId = task.id)
        repo.setStatus(invite, "done")
        repo.setReminders(task.id, listOf(ReminderItem.Offset(60)))
        repo.addComment(task.id, "Nur am Original")
        repo.setStatus(repo.task(task.id)!!.copy(recurrence = null), "in_progress")

        val copy = repo.task(repo.duplicateTask(repo.task(task.id)!!).id)!!
        assertEquals(listOf("Geburtstag", "Kuchen", "Garten", "2026-12-01", "15:00", "ben", "FREQ=DAILY", "open"),
            listOf(copy.title, copy.description, copy.location, copy.dueDate, copy.dueTime, copy.assigneeId, copy.recurrence, copy.status))
        assertEquals(2, copy.priority)
        val children = repo.allTasks().filter { it.parentId == copy.id }.sortedBy { it.sortKey }
        assertEquals(listOf("Einladen" to "open", "Backen" to "open"), children.map { it.title to it.status })
        assertEquals(listOf(ReminderItem.Offset(60)), repo.reminder(copy.id)!!.items)
        assertTrue(repo.comments.first().none { it.taskId == copy.id })

        // A disabled account cannot be given a new task: the server would refuse the copy.
        db.records().put(RecordRow(Entity.USER, "ben", """{"id":"ben","username":"ben","display_name":"Ben","disabled":true}"""))
        assertNull(repo.duplicateTask(repo.task(task.id)!!).assigneeId)
    }

    @Test
    fun editingSomethingDeletedElsewhereDoesNothing() = runBlocking<Unit> {
        val task = repo.createTask("Hecke")
        repo.addComment(task.id, "Schere?")
        val comment = repo.comments.first().single()
        val label = repo.createLabel("Garten", "#3B7DBF")
        val topic = repo.createTopic("Haus", emptyList())
        db.records().clear()
        val waiting = repo.pendingChanges.first()
        repo.editComment(comment, "Neu")
        repo.updateLabel(label.id, mapOf("name" to field("Neu")))
        repo.updateTopic(topic.id, mapOf("name" to field("Neu")))
        assertEquals(waiting, repo.pendingChanges.first())
    }

    @Test
    fun aFileThatCannotBeReadDoesNotStopTheOthers() = runBlocking<Unit> {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val good = java.io.File(context.cacheDir, "gut.txt").apply { writeText("Hallo") }
        val gone = java.io.File(context.cacheDir, "weg.txt")
        val files = AttachmentStore(context, db, Api({ null }, { null }, okhttp3.OkHttpClient())) {}
        assertEquals(1, files.add("t", listOf(android.net.Uri.fromFile(gone), android.net.Uri.fromFile(good))))
        assertEquals(listOf(5L), files.pending.first().map { it.sizeBytes })
        assertEquals(1, files.uploadsDir.listFiles()!!.size)
        files.clear()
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
    fun aSkippedDateDoesNotCountAsPostponedAndCanBeTakenBack() = runBlocking<Unit> {
        val task = repo.createTask("Müll", dueDate = "2026-11-23")
        repo.updateTask(task.id, mapOf("recurrence" to field("FREQ=WEEKLY;BYDAY=MO")))
        val sub = repo.createTask("Tonne", parentId = task.id, dueDate = "2026-11-22")
        repo.setStatus(sub, "done")
        repo.setReminders(task.id, listOf(ReminderItem.Offset(60)))

        val skipped = repo.skip(task.id, today = "2026-11-21")!!
        assertEquals("2026-11-30", skipped.date)
        val moved = repo.task(task.id)!!
        assertEquals(listOf<Any?>("2026-11-30", 0, 1), listOf(moved.dueDate, moved.postponeCount, moved.skipCount))
        assertEquals("2026-11-29" to "open", repo.task(sub.id)!!.let { it.dueDate to it.status })

        skipped.undo()
        val back = repo.task(task.id)!!
        assertEquals(listOf<Any?>("2026-11-23", 0, 0), listOf(back.dueDate, back.postponeCount, back.skipCount))
        assertEquals("2026-11-22" to "done", repo.task(sub.id)!!.let { it.dueDate to it.status })
        assertNull(repo.skip(repo.createTask("Einmal", dueDate = "2026-11-23").id, today = "2026-11-21"))
    }

    @Test
    fun theNextTaskOfASeriesGoesToTheNextPerson() = runBlocking<Unit> {
        for ((id, off) in listOf("ben" to true, "cleo" to false)) {
            db.records().put(RecordRow(Entity.USER, id, """{"id":"$id","username":"$id","display_name":"$id","disabled":$off}"""))
        }
        val task = repo.createTask("Müll", dueDate = "2026-11-23", assigneeId = "me")
        repo.updateTask(task.id, mapOf("recurrence" to field("FREQ=WEEKLY;BYDAY=MO"), "rotation_ids" to field(listOf("me", "ben", "cleo"))))
        repo.setStatus(repo.task(task.id)!!, "done")
        val next = repo.allTasks().single { !it.isDone }
        assertEquals("cleo" to listOf("me", "ben", "cleo"), next.assigneeId to next.rotationIds)
    }

    @Test
    fun aNewTaskLeavesOutWhatOlderServersDoNotKnow() = runBlocking<Unit> {
        repo.createTask("Hecke")
        repo.createTopic("Haus", emptyList())
        client.sync()
        val sentFields = sent.single().changes.flatMap { it.fields.keys }
        assertTrue(sentFields.none { it in setOf("rotation_ids", "skip_count", "archived", "shopping_known") })
    }

    @Test
    fun clearedItemsAreRememberedAndArchivedProjectsHidden() = runBlocking<Unit> {
        val list = repo.createTopic("Einkauf", emptyList(), shopping = true)
        repo.rememberShoppingItems(list, listOf("2× Milch", "Brot"))
        assertEquals(listOf("Milch", "Brot"), repo.allTopics().single().shoppingKnown)
        repo.createTask("Eier", topicId = list.id)
        repo.updateTopic(list.id, mapOf("archived" to field(true)))
        assertTrue(repo.allActiveTasks().isEmpty())
        assertTrue(repo.activeTasks.first().isEmpty())
        assertNull(repo.createQuickTask("Salz #Einkauf").topicId)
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

    @Test
    fun repeatingReminderIsSentAloneAndCopied() = runBlocking {
        val task = repo.createTask("Tablette", dueDate = "2026-12-01", dueTime = "08:00")
        // Without a choice of its own the field stays out: a server from before D-218 would refuse it.
        repo.setReminders(task.id, listOf(ReminderItem.Offset(5)))
        repo.setReminderRepeat(task.id, 15)
        val changes = db.records().outbox().filter { it.entity == Entity.REMINDER }.map { it.fields }
        assertEquals(listOf("""{"items":[{"offset_min":5}]}""", """{"repeat_min":15}"""), changes)
        assertEquals(15, repo.reminder(repo.duplicateTask(task).id)!!.repeatMin)

        val other = repo.createTask("Müll", dueDate = "2026-12-01")
        repo.setReminderRepeat(other.id, 30)
        assertNull(repo.reminder(other.id)!!.items)
        assertEquals(30, repo.reminder(repo.duplicateTask(other).id)!!.repeatMin)
    }

    @Test
    fun startingATemplateCreatesItsTasksInOrder() = runBlocking {
        db.records().put(RecordRow(Entity.USER, "ben", """{"id":"ben","username":"ben","display_name":"Ben","disabled":true}"""))
        val label = repo.createLabel("Reise")
        val topic = repo.createTopic("Urlaub", emptyList())
        val template = Template(
            "t", "me", "Urlaub", items = listOf(
                TemplateItem("Packen", day = -1, priority = 2, labelIds = listOf(label.id, "gone"), assigneeId = "ben", subtasks = listOf(TemplateSubtask("Pass", "liegt oben", -1), TemplateSubtask("Zahnbürste"))),
                TemplateItem("Losfahren", day = 0, dueTime = "09:00"),
            ),
        )
        assertEquals(2, repo.startTemplate(template, "2026-12-20", topic.id, today = "2026-12-01"))
        val roots = repo.allTasks().filter { it.parentId == null }.sortedBy { it.sortKey }
        assertEquals(listOf("Packen" to "2026-12-19", "Losfahren" to "2026-12-20"), roots.map { it.title to it.dueDate })
        assertEquals(listOf(label.id), roots[0].labelIds)
        assertEquals(listOf(null, 2, topic.id), listOf(roots[0].assigneeId, roots[0].priority, roots[0].topicId))
        assertEquals("09:00", roots[1].dueTime)
        val subs = repo.allTasks().filter { it.parentId == roots[0].id }.sortedBy { it.sortKey }
        assertEquals(listOf(Triple("Pass", "liegt oben", "2026-12-19"), Triple("Zahnbürste", null, null)), subs.map { Triple(it.title, it.description, it.dueDate) })
    }

    @Test
    fun onlyChangedRecordsAreDecodedAgain() = runBlocking {
        val a = repo.createTask("A")
        val b = repo.createTask("B")
        val before = repo.allTasks().associateBy { it.id }
        repo.updateTask(b.id, mapOf("title" to field("B2")))
        val after = repo.allTasks().associateBy { it.id }
        assertTrue(before[a.id] === after[a.id])
        assertEquals("B2", after[b.id]!!.title)
    }
}
