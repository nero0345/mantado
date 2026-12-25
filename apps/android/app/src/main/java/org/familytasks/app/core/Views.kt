package org.familytasks.app.core

// View logic shared with the web client (packages/shared/src/views.ts).

data class StartView(val overdue: List<Task>, val today: List<Task>, val tomorrow: List<Task>)

enum class StartScope { MINE, DELEGATED }

/** Without the tasks of archived projects (D-211), which only show in the project itself. */
fun withoutArchived(tasks: List<Task>, topics: Iterable<Topic>): List<Task> {
    val archived = topics.filter { it.archived && it.deletedAt == null }.map { it.id }.toSet()
    return if (archived.isEmpty()) tasks else tasks.filter { it.topicId !in archived }
}

/** Top-level, not deleted. */
fun isListable(task: Task): Boolean = task.parentId == null && task.deletedAt == null

/** Created by me and assigned to someone else. */
fun isDelegatedByMe(task: Task, me: String): Boolean =
    task.creatorId == me && task.assigneeId != null && task.assigneeId != me

/** Everything I can see except tasks someone else assigned to a third person. */
fun isRelevantForMe(task: Task, me: String): Boolean =
    task.assigneeId == null || task.assigneeId == me || task.creatorId == me

val compareManual: Comparator<Task> = Comparator { a, b ->
    when {
        a.sortKey != b.sortKey -> if (a.sortKey < b.sortKey) -1 else 1
        a.createdAt != b.createdAt -> if (a.createdAt < b.createdAt) -1 else 1
        else -> if (a.id < b.id) -1 else 1
    }
}

/** All-day before timed; all-day by priority then manual order; timed by time; done last. */
val compareWithinDay: Comparator<Task> = Comparator { a, b ->
    val aDone = if (a.isDone) 1 else 0
    val bDone = if (b.isDone) 1 else 0
    when {
        aDone != bDone -> aDone - bDone
        a.dueTime == null && b.dueTime != null -> -1
        a.dueTime != null && b.dueTime == null -> 1
        a.dueTime != null && b.dueTime != null && a.dueTime != b.dueTime -> if (a.dueTime < b.dueTime) -1 else 1
        a.priority != b.priority -> b.priority - a.priority
        else -> compareManual.compare(a, b)
    }
}

val compareByDate: Comparator<Task> = Comparator { a, b ->
    val ad = a.dueDate ?: "9999-99-99"
    val bd = b.dueDate ?: "9999-99-99"
    if (ad != bd) (if (ad < bd) -1 else 1) else compareWithinDay.compare(a, b)
}

val compareByPriority: Comparator<Task> = Comparator { a, b ->
    if (a.priority != b.priority) b.priority - a.priority else compareByDate.compare(a, b)
}

fun buildStartView(tasks: Iterable<Task>, today: String, me: String, scope: StartScope = StartScope.MINE): StartView {
    val tomorrow = addDays(today, 1)
    val overdue = mutableListOf<Task>()
    val todayList = mutableListOf<Task>()
    val tomorrowList = mutableListOf<Task>()
    for (t in tasks) {
        val due = t.dueDate
        if (!isListable(t) || due == null) continue
        val delegated = isDelegatedByMe(t, me)
        val skip = if (scope == StartScope.DELEGATED) !delegated else delegated || !isRelevantForMe(t, me)
        if (skip) continue
        when {
            due < today -> if (!t.isDone) overdue += t
            due == today -> todayList += t
            due == tomorrow -> tomorrowList += t
        }
    }
    return StartView(overdue.sortedWith(compareByDate), todayList.sortedWith(compareWithinDay), tomorrowList.sortedWith(compareWithinDay))
}

/** Progress of the day (widget), as dayProgress in views.ts: open = today's open plus overdue; done = ticked off today. */
data class DayProgress(val open: Int, val overdue: Int, val done: Int)

fun dayProgress(tasks: List<Task>, today: String, me: String, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): DayProgress {
    val view = buildStartView(tasks, today, me)
    val done = tasks.count { t ->
        val due = t.dueDate
        val at = t.doneAt
        isListable(t) && t.isDone && at != null && due != null && due <= today && !isDelegatedByMe(t, me) && isRelevantForMe(t, me) &&
            runCatching { java.time.Instant.parse(at).atZone(zone).toLocalDate().toString() }.getOrNull() == today
    }
    return DayProgress(view.overdue.size + view.today.count { !it.isDone }, view.overdue.size, done)
}

/** My tasks without topic, plus tasks assigned to me from topics I cannot see. */
fun buildInbox(tasks: Iterable<Task>, visibleTopicIds: Set<String>, me: String): List<Task> =
    tasks.filter { t ->
        isListable(t) && !t.isDone && when {
            t.topicId == null -> isRelevantForMe(t, me)
            else -> t.assigneeId == me && t.topicId !in visibleTopicIds
        }
    }.sortedWith(compareManual)

enum class TopicSort { MANUAL, DATE, PRIORITY }

data class TopicList(val open: List<Task>, val done: List<Task>)

/** Filter for a topic's list and board. assignee: null = everyone, ME, NOBODY or a user id. */
data class TopicFilter(val assignee: String? = null, val label: String? = null) {
    val active: Boolean get() = assignee != null || label != null

    companion object {
        const val ME = "me"
        const val NOBODY = "nobody"
    }
}

fun matchesTopicFilter(task: Task, filter: TopicFilter, me: String): Boolean {
    if (filter.label != null && filter.label !in task.labelIds) return false
    return when (filter.assignee) {
        null -> true
        TopicFilter.ME -> task.assigneeId == me
        TopicFilter.NOBODY -> task.assigneeId == null
        else -> task.assigneeId == filter.assignee
    }
}

/** Most recently done first, then manual order (same comparison as the web client). */
private val compareDoneAt: Comparator<Task> =
    compareByDescending<Task> { it.doneAt ?: "" }.then(compareManual)

fun buildTopicList(
    tasks: Iterable<Task>,
    topicId: String,
    sort: TopicSort = TopicSort.MANUAL,
    filter: TopicFilter = TopicFilter(),
    me: String = "",
): TopicList {
    val all = tasks.filter { isListable(it) && it.topicId == topicId && matchesTopicFilter(it, filter, me) }
    val cmp = when (sort) {
        TopicSort.DATE -> compareByDate
        TopicSort.PRIORITY -> compareByPriority
        TopicSort.MANUAL -> compareManual
    }
    return TopicList(all.filter { !it.isDone }.sortedWith(cmp), all.filter { it.isDone }.sortedWith(compareDoneAt))
}

/** Kanban: one column per status. Open and in progress in manual order, done newest first. */
data class KanbanBoard(val open: List<Task>, val inProgress: List<Task>, val done: List<Task>) {
    fun column(status: String) = when (status) {
        TaskStatus.IN_PROGRESS -> inProgress
        TaskStatus.DONE -> done
        else -> open
    }
}

fun buildKanban(tasks: Iterable<Task>, topicId: String, filter: TopicFilter = TopicFilter(), me: String = ""): KanbanBoard {
    val all = tasks.filter { isListable(it) && it.topicId == topicId && matchesTopicFilter(it, filter, me) }
    return KanbanBoard(
        open = all.filter { it.status == TaskStatus.OPEN }.sortedWith(compareManual),
        inProgress = all.filter { it.status == TaskStatus.IN_PROGRESS }.sortedWith(compareManual),
        done = all.filter { it.status == TaskStatus.DONE }.sortedWith(compareDoneAt),
    )
}

/** What a Kanban move changes: the status and/or the position. */
data class KanbanMove(val status: String? = null, val sortKey: String? = null)

/**
 * Moves a card to [index] in column [to] (index counted without the card itself). Done is sorted
 * by completion time, so a card dropped there only changes its status. Null when nothing changes.
 * Same rules as kanbanMove in packages/shared/src/views.ts.
 */
fun kanbanMove(board: KanbanBoard, task: Task, to: String, index: Int): KanbanMove? {
    val statusChanged = task.status != to
    if (to == TaskStatus.DONE) return if (statusChanged) KanbanMove(status = to) else null
    val column = board.column(to).filter { it.id != task.id }
    val at = index.coerceIn(0, column.size)
    if (!statusChanged && board.column(to).indexOfFirst { it.id == task.id } == at) return null
    val key = sortKeyBetween(column.getOrNull(at - 1)?.sortKey, column.getOrNull(at)?.sortKey)
    return KanbanMove(status = if (statusChanged) to else null, sortKey = key)
}

data class SubtaskStats(val done: Int, val total: Int)

fun subtaskStats(tasks: Iterable<Task>): Map<String, SubtaskStats> {
    val map = mutableMapOf<String, SubtaskStats>()
    for (t in tasks) {
        val parent = t.parentId ?: continue
        if (t.deletedAt != null) continue
        val s = map[parent] ?: SubtaskStats(0, 0)
        map[parent] = SubtaskStats(s.done + if (t.isDone) 1 else 0, s.total + 1)
    }
    return map
}

fun subtasksOf(tasks: Iterable<Task>, parentId: String): List<Task> =
    tasks.filter { it.parentId == parentId && it.deletedAt == null }.sortedWith(compareManual)
