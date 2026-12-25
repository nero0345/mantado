package org.familytasks.app.core

import java.time.temporal.ChronoUnit

// Templates (D-217), port of packages/shared/src/templates.ts: tasks kept to be created again
// later, with their dates as a distance to the day it is about. The shared fixtures ("templates")
// keep both the same.

const val MAX_TEMPLATE_ITEMS = 200
const val MAX_TEMPLATE_SUBTASKS = 100

/** Days between two dates, limited to what the server takes (ten years). */
private fun distance(from: java.time.LocalDate, to: java.time.LocalDate): Int =
    ChronoUnit.DAYS.between(from, to).coerceIn(-3660, 3660).toInt()

/**
 * The tasks as template items, in manual order with their subtasks. The day everything counts from
 * is the latest date among them. Series, reminders, comments and attachments are not part of it.
 */
fun templateItems(tasks: List<Task>, all: Iterable<Task>): List<TemplateItem> {
    val roots = tasks.filter(::isListable).sortedWith(compareManual).take(MAX_TEMPLATE_ITEMS)
    val wanted = roots.map { it.id }.toSet()
    val children = all.filter { it.parentId in wanted && it.deletedAt == null }.groupBy { it.parentId }
    val day0 = roots.mapNotNull { parseDateOrNull(it.dueDate) }.maxOrNull()
    fun day(t: Task): Int? = parseDateOrNull(t.dueDate)?.let { due -> day0?.let { distance(it, due) } }
    return roots.map { t ->
        TemplateItem(
            title = t.title,
            description = t.description,
            day = day(t),
            dueTime = if (day(t) == null) null else t.dueTime,
            location = t.location,
            priority = t.priority,
            labelIds = t.labelIds,
            assigneeId = t.assigneeId,
            subtasks = children[t.id].orEmpty().sortedWith(compareManual).take(MAX_TEMPLATE_SUBTASKS).map { TemplateSubtask(it.title, it.description, day(it)) },
        )
    }
}

/** The open tasks of a project, for a template of the whole project. */
fun templateTasksOfTopic(tasks: Iterable<Task>, topicId: String): List<Task> =
    tasks.filter { isListable(it) && it.topicId == topicId && !it.isDone }

/** Whether the template knows dates, so that starting it needs a day. */
fun templateHasDates(items: List<TemplateItem>): Boolean = items.any { i -> i.day != null || i.subtasks.any { it.day != null } }

data class PlannedSubtask(val title: String, val description: String?, val dueDate: String?)

/** A task to create; [item] has everything but the date, the time and who does it. */
data class PlannedTemplateTask(val item: TemplateItem, val dueDate: String?, val dueTime: String?, val assigneeId: String?, val subtasks: List<PlannedSubtask>)

/**
 * What starting a template for [date] creates (null = without dates). A day that is already over
 * becomes today. A single task that had no date gets the chosen one.
 */
fun planTemplate(items: List<TemplateItem>, date: String?, today: String, isActive: (String) -> Boolean = { true }): List<PlannedTemplateTask> {
    fun on(day: Int?): String? {
        if (date == null || day == null) return null
        val due = addDays(date, day)
        return if (due < today && date >= today) today else due
    }
    val single = items.size == 1 && !templateHasDates(items)
    return items.map { i ->
        val due = if (single) date else on(i.day)
        PlannedTemplateTask(i, due, if (due == null) null else i.dueTime, i.assigneeId?.takeIf(isActive), i.subtasks.map { PlannedSubtask(it.title, it.description, on(it.day)) })
    }
}
