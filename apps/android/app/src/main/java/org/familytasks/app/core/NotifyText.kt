package org.familytasks.app.core

import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.N_

// Texts (German or English, D-115) shared with the server and the web client (packages/shared/src/notify-text.ts).

private val WEEKDAYS_SHORT = mapOf(
    Lang.DE to listOf("Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa.", "So."),
    Lang.EN to listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"),
)

/** "Heute", "Morgen", "Gestern" or "Fr., 28.11." ("Fri 28/11"), with the year if not this year. */
fun describeDay(date: String, today: String, lang: Lang = I18n.lang): String {
    if (date == today) return I18n.translate(lang, N_("Heute"))
    if (date == addDays(today, 1)) return I18n.translate(lang, N_("Morgen"))
    if (date == addDays(today, -1)) return I18n.translate(lang, N_("Gestern"))
    val d = parseDateOrNull(date) ?: return date // a broken synced date is shown as it is (D-129)
    val weekday = WEEKDAYS_SHORT.getValue(lang)[d.dayOfWeek.value - 1]
    val sameYear = date.substring(0, 4) == today.substring(0, 4)
    return if (lang == Lang.DE) "$weekday, ${d.dayOfMonth}.${d.monthValue}.${if (sameYear) "" else d.year}"
    else "$weekday ${d.dayOfMonth}/${d.monthValue}${if (sameYear) "" else "/${d.year}"}"
}

/** "Heute, 10:00", "Morgen" or "" without a date. */
fun describeDue(dueDate: String?, dueTime: String?, now: Long, timeZone: String, lang: Lang = I18n.lang): String {
    if (dueDate == null) return ""
    val day = describeDay(dueDate, epochToZoned(now, timeZone).date, lang)
    return if (dueTime != null) "$day, $dueTime" else day
}

/** [tag] is PlannedReminder.tag; [repeat]: not the first time (D-218). */
fun reminderMessage(task: Task, tag: String, fireAt: Long, timeZone: String, lang: Lang = I18n.lang, repeat: Boolean = false): NotificationMessage {
    val due = describeDue(task.dueDate, task.dueTime, fireAt, timeZone, lang)
    val body = listOf(due.ifEmpty { I18n.translate(lang, "Erinnerung") }, task.location).filter { !it.isNullOrEmpty() }.joinToString(" · ")
    return NotificationMessage(
        type = "reminder",
        tag = tag,
        title = task.title,
        body = body,
        taskId = task.id,
        dueDate = task.dueDate,
        postponeTitle = postponeLabels(task.dueDate, epochToZoned(fireAt, timeZone).date, lang).tomorrow,
        url = "/?task=${task.id}",
        actions = true,
        timestamp = fireAt,
        repeat = repeat,
    )
}
