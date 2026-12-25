package org.familytasks.app.core

// "Aufgaben" view (D-100), port of packages/shared/src/search.ts: every task I can see, narrowed
// by a quick filter (preset), finer filters and a text search. The Inbox is one of the presets.

import java.text.Normalizer
import java.util.Locale

/**
 * INBOX: open, without project and without date. ALL: open and done.
 * OVERDUE / MINE: open tasks only. IN_PROGRESS: status in progress. DONE: only done ones.
 */
enum class TaskPreset(val wire: String) {
    INBOX("inbox"), ALL("all"), OVERDUE("overdue"), MINE("mine"), IN_PROGRESS("in_progress"), DONE("done");

    companion object {
        fun of(wire: String) = entries.first { it.wire == wire }
    }
}

/** ANY; NONE = without date; TODAY; NEXT7 = today and the 6 days after; RANGE = from..to. */
enum class DueFilter(val wire: String) {
    ANY("any"), NONE("none"), TODAY("today"), NEXT7("next7"), RANGE("range");

    companion object {
        fun of(wire: String) = entries.first { it.wire == wire }
    }
}

data class TaskSearch(
    val preset: TaskPreset = TaskPreset.INBOX,
    /** Words that all have to appear in title, description, place or a subtask. */
    val text: String = "",
    /** null = every project, NO_TOPIC = without project, otherwise a topic id. */
    val topic: String? = null,
    val label: String? = null,
    /** null = everyone, ME, NOBODY or a user id. */
    val assignee: String? = null,
    val due: DueFilter = DueFilter.ANY,
    val from: String? = null,
    val to: String? = null,
) {
    /** How many of the finer filters (not preset and text) are set; for the badge on the button. */
    val activeFilters: Int get() = listOf(topic != null, label != null, assignee != null, due != DueFilter.ANY).count { it }

    companion object {
        const val NO_TOPIC = "none"
        const val ME = "me"
        const val NOBODY = "nobody"
    }
}

data class SearchResult(val open: List<Task>, val done: List<Task>)

private val MARKS = Regex("\\p{M}+")

/** Lower case without accents, ß as ss: "Fußübung" is found by "fussubung" and "FUSS". */
fun normalizeSearchText(value: String): String =
    MARKS.replace(Normalizer.normalize(value, Normalizer.Form.NFKD), "").lowercase(Locale.GERMAN).replace("ß", "ss")

fun searchWords(text: String): List<String> = normalizeSearchText(text).split(Regex("\\s+")).filter { it.isNotEmpty() }

/** Inbox preset: like D-031, but only without a date (D-100). */
fun isInInbox(task: Task, visibleTopicIds: Set<String>, me: String): Boolean {
    if (!isListable(task) || task.isDone || task.dueDate != null) return false
    val topic = task.topicId ?: return isRelevantForMe(task, me)
    return task.assigneeId == me && topic !in visibleTopicIds
}

fun countInbox(tasks: Iterable<Task>, visibleTopicIds: Set<String>, me: String): Int = tasks.count { isInInbox(it, visibleTopicIds, me) }

private fun matchesPreset(task: Task, s: TaskSearch, visibleTopicIds: Set<String>, me: String, today: String): Boolean = when (s.preset) {
    TaskPreset.INBOX -> isInInbox(task, visibleTopicIds, me)
    TaskPreset.ALL -> true
    TaskPreset.OVERDUE -> !task.isDone && task.dueDate != null && task.dueDate < today
    TaskPreset.MINE -> !task.isDone && task.assigneeId == me
    TaskPreset.IN_PROGRESS -> task.status == TaskStatus.IN_PROGRESS
    TaskPreset.DONE -> task.isDone
}

private fun matchesFilters(task: Task, s: TaskSearch, me: String, today: String): Boolean {
    when (s.topic) {
        null -> Unit
        TaskSearch.NO_TOPIC -> if (task.topicId != null) return false
        else -> if (task.topicId != s.topic) return false
    }
    if (s.label != null && s.label !in task.labelIds) return false
    when (s.assignee) {
        null -> Unit
        TaskSearch.ME -> if (task.assigneeId != me) return false
        TaskSearch.NOBODY -> if (task.assigneeId != null) return false
        else -> if (task.assigneeId != s.assignee) return false
    }
    val due = task.dueDate
    return when (s.due) {
        DueFilter.ANY -> true
        DueFilter.NONE -> due == null
        DueFilter.TODAY -> due == today
        DueFilter.NEXT7 -> due != null && due >= today && due <= addDays(today, 6)
        DueFilter.RANGE -> due != null && (s.from == null || due >= s.from) && (s.to == null || due <= s.to)
    }
}

/** Most recently done first, then manual order. */
private val compareDoneFirst: Comparator<Task> = compareByDescending<Task> { it.doneAt ?: "" }.then(compareManual)

/**
 * The "Aufgaben" list: top-level tasks matching preset, filters and text, split into open and
 * done. A match in a subtask finds its parent, one in a comment its task (D-212). Inbox in manual order, other open tasks by date,
 * done ones newest first.
 */
fun searchTasks(tasks: List<Task>, s: TaskSearch, visibleTopicIds: Set<String>, me: String, today: String, comments: List<Comment> = emptyList()): SearchResult {
    val words = searchWords(s.text)
    val haystack = HashMap<String, StringBuilder>()
    if (words.isNotEmpty()) {
        fun add(id: String, value: String?) {
            if (!value.isNullOrEmpty()) haystack.getOrPut(id) { StringBuilder() }.append(' ').append(normalizeSearchText(value))
        }
        for (t in tasks) {
            if (t.deletedAt != null) continue
            val owner = t.parentId ?: t.id
            add(owner, t.title)
            if (t.parentId == null) {
                add(owner, t.description)
                add(owner, t.location)
            }
        }
        val owners = tasks.associate { it.id to (it.parentId ?: it.id) }
        for (c in comments) if (c.deletedAt == null) owners[c.taskId]?.let { add(it, c.body) }
    }
    val open = mutableListOf<Task>()
    val done = mutableListOf<Task>()
    for (t in tasks) {
        if (!isListable(t)) continue
        if (!matchesPreset(t, s, visibleTopicIds, me, today) || !matchesFilters(t, s, me, today)) continue
        if (words.isNotEmpty()) {
            val text = haystack[t.id]?.toString() ?: ""
            if (!words.all { text.contains(it) }) continue
        }
        (if (t.isDone) done else open) += t
    }
    return SearchResult(open.sortedWith(if (s.preset == TaskPreset.INBOX) compareManual else compareByDate), done.sortedWith(compareDoneFirst))
}
