package org.familytasks.app.wear

// What the watch gets from the phone (D-080): the phone's own "Heute" (overdue and today, my
// tasks), cut down to what a watch shows, plus the reminders of the next 24 hours.

import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.Me
import org.familytasks.app.core.ReminderItem
import org.familytasks.app.core.StartScope
import org.familytasks.app.core.Task
import org.familytasks.app.core.Topic
import org.familytasks.app.core.buildStartView
import org.familytasks.app.core.isDelegatedByMe
import org.familytasks.app.core.isListable
import org.familytasks.app.core.isRelevantForMe
import org.familytasks.app.core.reminderPrefsOf
import org.familytasks.app.core.remindersBetween
import org.familytasks.app.core.subtaskStats
import org.familytasks.app.core.zonedToday
import org.familytasks.wearlink.WATCH_MAX_TASKS
import org.familytasks.wearlink.WatchReminder
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.WatchTask

const val WATCH_REMINDER_HORIZON_MS = 24 * 60 * 60 * 1000L
private const val WATCH_MAX_REMINDERS = 20

fun buildWatchSnapshot(
    me: Me?,
    tasks: List<Task>,
    topics: List<Topic>,
    attachments: List<Attachment>,
    reminderItems: Map<String, List<ReminderItem>?>,
    now: Long,
    unsynced: Int = 0,
    applied: List<String> = emptyList(),
    watchApp: AppRelease? = null,
): WatchSnapshot {
    if (me == null) return WatchSnapshot(createdAt = now, today = "", loggedIn = false, applied = applied)
    val today = zonedToday(now, me.timezone)
    val view = buildStartView(tasks, today, me.id, StartScope.MINE)
    val topicsById = topics.filter { it.deletedAt == null }.associateBy { it.id }
    val files = attachments.filter { it.deletedAt == null }.groupingBy { it.taskId }.eachCount()
    val stats = subtaskStats(tasks)
    val shown = (view.overdue + view.today).take(WATCH_MAX_TASKS)
    val titles = shown.associate { it.id to it.title }
    val reminders = remindersBetween(tasks, reminderItems, me.id, reminderPrefsOf(me), me.timezone, now, now + WATCH_REMINDER_HORIZON_MS)
        .take(WATCH_MAX_REMINDERS)
        .mapNotNull { r ->
            val task = tasks.firstOrNull { it.id == r.taskId } ?: return@mapNotNull null
            WatchReminder(r.key, r.taskId, titles[r.taskId] ?: task.title, r.fireAt, task.dueTime)
        }
    return WatchSnapshot(
        createdAt = now,
        today = today,
        userName = me.displayName,
        tasks = shown.map { t ->
            val topic = t.topicId?.let(topicsById::get)
            WatchTask(
                id = t.id,
                title = t.title,
                dueDate = t.dueDate!!,
                dueTime = t.dueTime,
                done = t.isDone,
                priority = t.priority,
                topic = topic?.name,
                topicColor = topic?.let { it.color ?: org.familytasks.app.ui.colorForId(it.id) },
                topicIcon = topic?.icon,
                subtasksDone = stats[t.id]?.done ?: 0,
                subtasksTotal = stats[t.id]?.total ?: 0,
                attachments = files[t.id] ?: 0,
            )
        },
        reminders = reminders,
        unsynced = unsynced,
        applied = applied,
        watchAppCode = watchApp?.versionCode ?: 0,
        watchAppName = watchApp?.versionName,
        doneEarlier = tasks.count { t ->
            val due = t.dueDate
            val at = t.doneAt
            isListable(t) && t.isDone && at != null && due != null && due < today && !isDelegatedByMe(t, me.id) &&
                isRelevantForMe(t, me.id) && runCatching { zonedToday(java.time.Instant.parse(at).toEpochMilli(), me.timezone) }.getOrNull() == today
        },
    )
}
