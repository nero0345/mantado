package org.familytasks.app.data

// Local reads (as Flows) and all local mutations: write locally + outbox, then sync soon
// (same as apps/web/src/lib/actions.ts).

import org.familytasks.app.core.QuickParser
import org.familytasks.app.core.QuickPartKind
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import androidx.room.withTransaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.Comment
import org.familytasks.app.core.Entity
import org.familytasks.app.core.KanbanMove
import org.familytasks.app.core.Label
import org.familytasks.app.core.PostponeTarget
import org.familytasks.app.core.Reminder
import org.familytasks.app.core.ReminderItem
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.Template
import org.familytasks.app.core.Topic
import org.familytasks.app.core.WireJson
import org.familytasks.app.core.buildFollowUp
import org.familytasks.app.core.shiftReminderItems
import org.familytasks.app.core.decode
import org.familytasks.app.core.isoTimestamp
import org.familytasks.app.core.planTemplate
import org.familytasks.app.core.postponeDate
import org.familytasks.app.core.sortKeyAfterAll
import org.familytasks.app.core.shiftDate
import org.familytasks.app.core.skipDate
import org.familytasks.app.core.withoutArchived
import org.familytasks.app.core.toJsonObject

/** Field changes of a task, as JSON (snake_case keys). Use the helpers below to build them. */
typealias Fields = Map<String, JsonElement>

fun field(value: String?): JsonElement = value?.let(::JsonPrimitive) ?: JsonNull
fun field(value: Int?): JsonElement = value?.let(::JsonPrimitive) ?: JsonNull
fun field(value: Boolean): JsonElement = JsonPrimitive(value)
fun field(values: List<String>): JsonElement = Json.encodeToJsonElement(ListSerializer(kotlinx.serialization.serializer<String>()), values)

class Repository(
    private val db: MantadoDatabase,
    val client: SyncClient,
    private val me: () -> String,
    private val onLocalChange: () -> Unit,
) {
    private val dao = db.records()

    /** Setting "Neue Aufgaben zuweisen: Mich" (D-097); set by the app from the session. */
    var assignSelf: () -> Boolean = { false }

    /** A task was ticked off on this device (counts towards the manta, D-117). */
    var onTaskDone: () -> Unit = {}

    /** The last read records per entity by their JSON: after a change only what changed is decoded again (D-215). */
    private val decoded = java.util.concurrent.ConcurrentHashMap<String, Map<String, Any>>()

    private inline fun <reified T : Any> decodeAll(entity: String, rows: List<String>): List<T> {
        val before = decoded[entity].orEmpty()
        val now = HashMap<String, Any>(rows.size * 2)
        val records = rows.mapNotNull { json ->
            (before[json] as? T ?: runCatching { Json.parseToJsonElement(json).jsonObject.decode<T>() }.getOrNull())?.also { now[json] = it }
        }
        decoded[entity] = now
        return records
    }

    // Room reports every write to any record: lists that stayed the same go no further.
    private inline fun <reified T : Any> observe(entity: String): Flow<List<T>> =
        dao.observe(entity).distinctUntilChanged().map { rows -> decodeAll<T>(entity, rows) }.flowOn(Dispatchers.Default)

    private suspend inline fun <reified T : Any> all(entity: String): List<T> = decodeAll(entity, dao.all(entity))

    val tasks: Flow<List<Task>> = observe(Entity.TASK)
    val topics: Flow<List<Topic>> = observe(Entity.TOPIC)
    val labels: Flow<List<Label>> = observe(Entity.LABEL)
    val users: Flow<List<SyncUser>> = observe(Entity.USER)
    val reminders: Flow<List<Reminder>> = observe(Entity.REMINDER)
    val attachments: Flow<List<Attachment>> = observe(Entity.ATTACHMENT)
    val comments: Flow<List<Comment>> = observe(Entity.COMMENT)
    val pendingChanges: Flow<Int> = dao.observeOutboxSize()

    suspend fun allTasks(): List<Task> = all(Entity.TASK)
    suspend fun allReminders(): List<Reminder> = all(Entity.REMINDER)
    suspend fun allTopics(): List<Topic> = all(Entity.TOPIC)
    suspend fun allAttachments(): List<Attachment> = all(Entity.ATTACHMENT)
    /** Without archived projects (D-211): for widgets, reminders and the watch. */
    val activeTasks: Flow<List<Task>> = kotlinx.coroutines.flow.combine(tasks, topics) { all, projects -> withoutArchived(all, projects) }
    suspend fun allActiveTasks(): List<Task> = withoutArchived(allTasks(), allTopics())
    suspend fun pendingCount(): Int = pendingChanges.first()
    suspend fun task(id: String): Task? = dao.get(Entity.TASK, id)?.let { Json.parseToJsonElement(it).jsonObject.decode<Task>() }
    suspend fun reminder(id: String): Reminder? = dao.get(Entity.REMINDER, id)?.let { Json.parseToJsonElement(it).jsonObject.decode<Reminder>() }

    private fun nowIso() = isoTimestamp(Instant.now().toEpochMilli())

    // ------------------------------------------------------------------ tasks

    suspend fun createTask(
        title: String,
        topicId: String? = null,
        parentId: String? = null,
        dueDate: String? = null,
        dueTime: String? = null,
        assigneeId: String? = null,
        id: String = UUID.randomUUID().toString(),
        priority: Int = 0,
    ): Task {
        val siblings = allTasks().filter { if (parentId != null) it.parentId == parentId else true }
        val parent = parentId?.let { task(it) }
        val task = Task(
            id = id,
            title = title.trim(),
            topicId = parent?.topicId ?: topicId,
            parentId = parentId,
            dueDate = dueDate,
            dueTime = dueTime,
            priority = priority,
            creatorId = me(),
            // Subtasks get no assignee; an explicit one wins (D-097).
            assigneeId = assigneeId ?: if (parentId == null && assignSelf()) me() else null,
            sortKey = sortKeyAfterAll(siblings.map { it.sortKey }),
            createdAt = nowIso(),
        )
        client.create(Entity.TASK, task.id, taskJson(task))
        onLocalChange()
        return task
    }

    /** Without an empty rotation, so servers from before D-208 still accept a new task. */
    private fun taskJson(task: Task) = JsonObject(if (task.rotationIds.isEmpty()) task.toJsonObject() - "rotation_ids" else task.toJsonObject())

    /**
     * A copy of a task with its subtasks and my own reminders, open again (D-203). Comments,
     * attachments and the history stay with the original.
     */
    suspend fun duplicateTask(task: Task): Task {
        val all = allTasks()
        // The server refuses a new task for a disabled account, and the copy would be lost.
        val assignee = task.assigneeId?.takeIf { id -> id == me() || users.first().any { it.id == id && !it.disabled } }
        val copy = Task(
            id = UUID.randomUUID().toString(),
            title = task.title,
            description = task.description,
            topicId = task.topicId,
            labelIds = task.labelIds,
            dueDate = task.dueDate,
            dueTime = task.dueTime,
            durationMin = task.durationMin,
            location = task.location,
            priority = task.priority,
            creatorId = me(),
            assigneeId = assignee,
            recurrence = task.recurrence,
            rotationIds = task.rotationIds,
            sortKey = sortKeyAfterAll(all.map { it.sortKey }),
            createdAt = nowIso(),
        )
        client.create(Entity.TASK, copy.id, taskJson(copy))
        for (sub in all.filter { it.parentId == task.id && it.deletedAt == null }.sortedBy { it.sortKey }) {
            val created = createTask(sub.title, parentId = copy.id)
            if (sub.description != null) updateTask(created.id, mapOf("description" to field(sub.description)))
        }
        reminder(task.id)?.let { mine ->
            mine.items?.let { setReminders(copy.id, it) }
            mine.repeatMin?.let { setReminderRepeat(copy.id, it) }
        }
        onLocalChange()
        return copy
    }

    /**
     * Quick add, voice and watch: date, time, priority and "#project" in the text win over the
     * given defaults (D-162). [ignore]: parts the user kept as text.
     */
    suspend fun createQuickTask(
        text: String,
        topicId: String? = null,
        dueDate: String? = null,
        ignore: Set<QuickPartKind> = emptySet(),
        id: String = UUID.randomUUID().toString(),
        today: String = java.time.LocalDate.now().toString(),
    ): Task {
        val topics = allTopics().filter { it.deletedAt == null && !it.archived }.map { it.id to it.name }
        val p = QuickParser.parse(text, today, topics, ignore)
        return createTask(
            p.title, topicId = p.topicId ?: topicId, dueDate = p.dueDate ?: dueDate, dueTime = p.dueTime.takeIf { p.dueDate != null },
            id = id, priority = p.priority ?: 0,
        )
    }

    suspend fun updateTask(id: String, fields: Fields) {
        val existing = task(id) ?: return
        val newDue = (fields["due_date"] as? JsonPrimitive)?.takeIf { it.isString }?.content
        // Optimistic copy of what the server derives, so the list is right immediately.
        val skipping = ((fields["skip_count"] as? JsonPrimitive)?.content?.toIntOrNull() ?: 0) > existing.skipCount
        if (!skipping && newDue != null && existing.dueDate != null && newDue > existing.dueDate) {
            dao.put(RecordRow(Entity.TASK, id, existing.copy(postponeCount = existing.postponeCount + 1).toJsonObject().toString()))
        }
        client.update(Entity.TASK, id, JsonObject(fields))
        if (fields["status"] == field(TaskStatus.DONE) && !existing.isDone) {
            previewFollowUp(existing)
            onTaskDone()
        }
        onLocalChange()
    }

    /**
     * A recurring task was done: show its follow-up right away, also offline. The server creates
     * the same one with the same id and replaces this preview (D-091, D-092).
     */
    private suspend fun previewFollowUp(done: Task) {
        val children = allTasks().filter { it.parentId == done.id }
        val disabled = users.first().filter { it.disabled }.map { it.id }.toSet()
        val (next, subtasks) = buildFollowUp(done, children, LocalDate.now().toString(), nowIso()) { it !in disabled } ?: return
        if (!client.putProvisional(Entity.TASK, next.id, next.toJsonObject())) return
        subtasks.forEach { client.putProvisional(Entity.TASK, it.id, it.toJsonObject()) }
        reminder(done.id)?.let {
            val items = shiftReminderItems(it.items, done.dueDate, next.dueDate!!)
            client.putProvisional(Entity.REMINDER, next.id, Reminder(next.id, items, it.repeatMin).toJsonObject())
        }
    }

    suspend fun setStatus(task: Task, status: String) =
        updateTask(task.id, mapOf("status" to field(status), "done_at" to field(if (status == TaskStatus.DONE) nowIso() else null)))

    /** Kanban: new status and/or position (see kanbanMove). */
    suspend fun moveCard(task: Task, move: KanbanMove) {
        val fields = buildMap {
            move.sortKey?.let { put("sort_key", field(it)) }
            move.status?.let {
                put("status", field(it))
                put("done_at", field(if (it == TaskStatus.DONE) nowIso() else null))
            }
        }
        if (fields.isNotEmpty()) updateTask(task.id, fields)
    }

    /**
     * Several selected tasks at once (D-163). Returns, per changed task, the fields that put it
     * back; [restore] does that for "Rückgängig".
     */
    suspend fun updateTasks(tasks: List<Task>, fields: (Task) -> Fields): List<Pair<String, Fields>> {
        val undo = mutableListOf<Pair<String, Fields>>()
        for (task in tasks) {
            val next = fields(task)
            val json = task.toJsonObject()
            val before = next.keys.associateWith { json[it] ?: JsonNull }
            if (before == next) continue
            updateTask(task.id, next)
            undo += task.id to before
        }
        return undo
    }

    suspend fun restore(undo: List<Pair<String, Fields>>) = undo.forEach { (id, fields) -> updateTask(id, fields) }

    suspend fun toggleDone(task: Task) = setStatus(task, if (task.isDone) TaskStatus.OPEN else TaskStatus.DONE)

    /** What [skip] did: the new date and the way back. */
    class Skipped(val date: String, val undo: suspend () -> Unit)

    /**
     * Leaves out the current date of a series (D-209): it moves to the next one without counting as
     * done or postponed, its subtasks start over, and my fixed reminder times move along. null if
     * there is no further date.
     */
    suspend fun skip(id: String, today: String = LocalDate.now().toString()): Skipped? {
        val task = task(id)?.takeIf { !it.isDone && it.deletedAt == null } ?: return null
        val date = skipDate(task, today) ?: return null
        val undo = mutableListOf<Pair<String, Fields>>()
        suspend fun change(of: Task, fields: Fields) {
            val before = of.toJsonObject()
            undo += of.id to fields.keys.associateWith { before[it] ?: JsonNull }
            updateTask(of.id, fields)
        }
        change(task, buildMap {
            put("due_date", field(date))
            put("skip_count", field(task.skipCount + 1))
            if (task.status == TaskStatus.IN_PROGRESS) put("status", field(TaskStatus.OPEN))
        })
        for (sub in allTasks().filter { it.parentId == id && it.deletedAt == null }) {
            val moved = shiftDate(sub.dueDate, task.dueDate, date)
            val fields = buildMap {
                if (moved != sub.dueDate) put("due_date", field(moved))
                if (sub.status != TaskStatus.OPEN) { put("status", field(TaskStatus.OPEN)); put("done_at", field(null as String?)) }
            }
            if (fields.isNotEmpty()) change(sub, fields)
        }
        val items = reminder(id)?.items
        val shifted = shiftReminderItems(items, task.dueDate, date)
        if (shifted != items) setReminders(id, shifted)
        return Skipped(date) {
            restore(undo)
            if (shifted != items) setReminders(id, items)
        }
    }

    /** One tap to tomorrow, next week or a date; the server counts it. */
    suspend fun postpone(task: Task, target: PostponeTarget) =
        if (target == PostponeTarget.Skip) { skip(task.id); Unit }
        else updateTask(task.id, mapOf("due_date" to field(postponeDate(target, task.dueDate, LocalDate.now().toString()))))

    suspend fun deleteTask(id: String) {
        val children = allTasks().filter { it.parentId == id }
        client.remove(Entity.TASK, id)
        // Subtasks disappear locally right away; the server deletes them as well.
        children.forEach { dao.delete(Entity.TASK, it.id) }
        onLocalChange()
    }

    /** My reminders for a task: null = my defaults, empty = none. */
    suspend fun setReminders(taskId: String, items: List<ReminderItem>?) {
        writeReminder(taskId, "items", items?.let { WireJson.encodeToJsonElement(ListSerializer(ReminderItem.serializer()), it) } ?: JsonNull)
    }

    /** Remind again every so many minutes until the task is done (D-218); null = once. */
    suspend fun setReminderRepeat(taskId: String, minutes: Int?) = writeReminder(taskId, "repeat_min", field(minutes))

    /** Only the field that changes: a server from before D-218 does not know repeat_min. */
    private suspend fun writeReminder(taskId: String, name: String, value: JsonElement) {
        if (reminder(taskId) != null) client.update(Entity.REMINDER, taskId, JsonObject(mapOf(name to value)))
        else client.create(Entity.REMINDER, taskId, JsonObject(mapOf("id" to JsonPrimitive(taskId), "items" to JsonNull, "seq" to JsonPrimitive(0), name to value)))
        onLocalChange()
    }

    /**
     * Creates the tasks of a template (D-217) for [date] in a project (null = Inbox); returns how
     * many. Nobody set, or an account that is gone: the setting "Neue Aufgaben zuweisen" decides.
     */
    suspend fun startTemplate(template: Template, date: String?, topicId: String?, today: String = LocalDate.now().toString()): Int {
        val active = users.first().filter { !it.disabled }.map { it.id }.toSet()
        val known = labels.first().filter { it.deletedAt == null }.map { it.id }.toSet()
        var key = sortKeyAfterAll(allTasks().map { it.sortKey })
        val plan = planTemplate(template.items, date, today) { it == me() || it in active }
        for (p in plan) {
            val task = Task(
                id = UUID.randomUUID().toString(), title = p.item.title, description = p.item.description, topicId = topicId,
                labelIds = p.item.labelIds.filter { it in known }, dueDate = p.dueDate, dueTime = p.dueTime, location = p.item.location,
                priority = p.item.priority, creatorId = me(), assigneeId = p.assigneeId ?: if (assignSelf()) me() else null,
                sortKey = key, createdAt = nowIso(),
            )
            client.create(Entity.TASK, task.id, taskJson(task))
            key = sortKeyAfterAll(listOf(key))
            var subKey = sortKeyAfterAll(emptyList())
            for (s in p.subtasks) {
                val sub = Task(
                    id = UUID.randomUUID().toString(), title = s.title, description = s.description, topicId = topicId, parentId = task.id,
                    dueDate = s.dueDate, creatorId = me(), sortKey = subKey, createdAt = nowIso(),
                )
                client.create(Entity.TASK, sub.id, taskJson(sub))
                subKey = sortKeyAfterAll(listOf(subKey))
            }
        }
        onLocalChange()
        return plan.size
    }

    // ------------------------------------------------------------------ comments (D-123)

    suspend fun addComment(taskId: String, body: String): Comment {
        val comment = Comment(UUID.randomUUID().toString(), taskId, me(), body.trim(), nowIso())
        client.create(Entity.COMMENT, comment.id, comment.toJsonObject())
        onLocalChange()
        return comment
    }

    suspend fun editComment(comment: Comment, body: String) {
        // Deleted elsewhere while the dialog was open.
        if (dao.get(Entity.COMMENT, comment.id) == null) return
        client.update(Entity.COMMENT, comment.id, buildJsonObject { put("body", JsonPrimitive(body.trim())) })
        // Shown right away; the server sets the real time.
        dao.get(Entity.COMMENT, comment.id)?.let { json ->
            val current = Json.parseToJsonElement(json).jsonObject.decode<Comment>()
            dao.put(RecordRow(Entity.COMMENT, comment.id, current.copy(editedAt = nowIso()).toJsonObject().toString()))
        }
        onLocalChange()
    }

    suspend fun deleteComment(id: String) {
        client.remove(Entity.COMMENT, id)
        onLocalChange()
    }

    // ------------------------------------------------------------------ topics and labels

    suspend fun createTopic(name: String, memberIds: List<String>, color: String? = null, shopping: Boolean = false, sorted: Boolean = true, icon: String? = null): Topic {
        val topic = Topic(
            id = UUID.randomUUID().toString(),
            name = name.trim(),
            color = color,
            ownerId = me(),
            shared = memberIds.isNotEmpty(),
            memberIds = memberIds,
            shopping = shopping,
            shoppingSorted = sorted,
            icon = icon,
            sortKey = sortKeyAfterAll(all<Topic>(Entity.TOPIC).map { it.sortKey }),
            createdAt = nowIso(),
            access = "owner",
        )
        // Defaults are left out, so servers from before D-157 and D-159 still accept a new project.
        // The symbol follows as a change of its own: a server from before D-166 rejects only that.
        val defaults = listOf("shopping_sections", "shopping_known", "archived", "icon") + if (sorted) listOf("shopping_sorted") else emptyList()
        client.create(Entity.TOPIC, topic.id, JsonObject(topic.toJsonObject() - defaults.toSet()))
        if (icon != null) client.update(Entity.TOPIC, topic.id, JsonObject(mapOf("icon" to JsonPrimitive(icon))))
        onLocalChange()
        return topic
    }

    suspend fun updateTopic(id: String, fields: Fields) {
        if (dao.get(Entity.TOPIC, id) == null) return
        client.update(Entity.TOPIC, id, JsonObject(fields))
        onLocalChange()
    }

    /**
     * Adds an item to a shopping list (D-157). The same item open already gets a higher count
     * ("Milch" + "Milch" = "2× Milch") instead of a second line; returns its new title then.
     * [hidden]: items waiting for "Rückgängig" (D-154), which must not take the count.
     */
    suspend fun addShoppingItem(topicId: String, title: String, hidden: Set<String> = emptySet()): String? {
        val open = allTasks().filter { it.topicId == topicId && it.parentId == null && it.deletedAt == null && !it.isDone && it.id !in hidden }
        val merged = org.familytasks.app.core.Shopping.merge(open.map { it.id to it.title }, title)
        if (merged != null) {
            updateTask(merged.first, mapOf("title" to field(merged.second)))
            return merged.second
        }
        createTask(title, topicId = topicId)
        return null
    }

    /** Items leave a shopping list: their names stay as suggestions for the next time (D-210). */
    suspend fun rememberShoppingItems(topic: Topic, titles: List<String>) {
        val known = org.familytasks.app.core.Shopping.remember(topic.shoppingKnown, titles)
        if (known != topic.shoppingKnown) updateTopic(topic.id, mapOf("shopping_known" to field(known)))
    }

    /** Puts an item into another department of its list, also for later items of that name; null = automatic. */
    suspend fun setShoppingSection(topic: Topic, title: String, section: String?) {
        val next = org.familytasks.app.core.Shopping.withOverride(topic.shoppingSections, title, section)
        updateTopic(topic.id, mapOf("shopping_sections" to JsonObject(next.mapValues { JsonPrimitive(it.value) })))
    }

    /** D-040: tasks move to their creator's Inbox; mirrored locally until the next sync. */
    suspend fun deleteTopic(id: String) {
        val myId = me()
        val shopping = allTopics().firstOrNull { it.id == id }?.shopping == true
        val tasks = allTasks().filter { it.topicId == id }
        val byId = tasks.associateBy { it.id }
        client.remove(Entity.TOPIC, id)
        db.withTransaction {
            for (t in tasks) {
                // A shopping list takes its items with it (D-149).
                if (shopping) { dao.delete(Entity.TASK, t.id); continue }
                val root = t.parentId?.let(byId::get) ?: t
                if (root.creatorId != myId && root.assigneeId != myId) dao.delete(Entity.TASK, t.id)
                else {
                    val access = if (t.parentId != null || root.creatorId == myId) "full" else "assignee"
                    dao.put(RecordRow(Entity.TASK, t.id, t.copy(topicId = null, access = access).toJsonObject().toString()))
                }
            }
        }
        onLocalChange()
    }

    suspend fun createLabel(name: String, color: String? = null): Label {
        val label = Label(id = UUID.randomUUID().toString(), name = name.trim(), color = color, createdAt = nowIso())
        client.create(Entity.LABEL, label.id, label.toJsonObject())
        onLocalChange()
        return label
    }

    suspend fun updateLabel(id: String, fields: Fields) {
        if (dao.get(Entity.LABEL, id) == null) return
        client.update(Entity.LABEL, id, JsonObject(fields))
        onLocalChange()
    }

    /** Labels belong to all users. Tasks that still carry the id just stop showing it (like the web client). */
    suspend fun deleteLabel(id: String) {
        client.remove(Entity.LABEL, id)
        onLocalChange()
    }
}
