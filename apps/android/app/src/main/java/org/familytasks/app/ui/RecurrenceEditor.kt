package org.familytasks.app.ui

// Repeat rule of a task (D-089). Weekday, day or month always come from the due date and are
// stored with the rule, so a series does not drift (same as apps/web RecurrenceEditor).

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import org.familytasks.app.core.Frequency
import org.familytasks.app.core.MAX_ROTATION
import org.familytasks.app.core.nextInRotation
import org.familytasks.app.core.NthWeekday
import org.familytasks.app.core.RecurrenceRule
import org.familytasks.app.core.Task
import org.familytasks.app.core.WEEKDAY_LONG
import org.familytasks.app.core.WEEKDAY_SHORT
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.describeRule
import org.familytasks.app.core.formatRule
import org.familytasks.app.core.nextDueDate
import org.familytasks.app.core.ordinal
import org.familytasks.app.core.parseRule
import org.familytasks.app.core.ruleForDate
import org.familytasks.app.data.Fields
import org.familytasks.app.data.field
import org.familytasks.wearlink.N_
import org.familytasks.wearlink.tr

private val FREQUENCIES = listOf(null to N_("Nie"), Frequency.DAILY to N_("Täglich"), Frequency.WEEKLY to N_("Wöchentlich"), Frequency.MONTHLY to N_("Monatlich"), Frequency.YEARLY to N_("Jährlich"))

/** "jeden Tag" or "alle 3 Tage". */
private fun intervalText(freq: Frequency, n: Int): String = when (freq) {
    Frequency.DAILY -> if (n == 1) tr("jeden Tag") else tr("alle {n} Tage", "n" to n)
    Frequency.WEEKLY -> if (n == 1) tr("jede Woche") else tr("alle {n} Wochen", "n" to n)
    Frequency.MONTHLY -> if (n == 1) tr("jeden Monat") else tr("alle {n} Monate", "n" to n)
    Frequency.YEARLY -> if (n == 1) tr("jedes Jahr") else tr("alle {n} Jahre", "n" to n)
}

/** Ways a monthly rule can follow a date: same day, same weekday of the month, last day. */
internal fun monthlyChoices(date: String): List<Pair<RecurrenceRule.() -> RecurrenceRule, String>> {
    val d = LocalDate.parse(date)
    val day = d.dayOfMonth
    val weekday = d.dayOfWeek.value
    val nth = (day + 6) / 7
    val last = d.lengthOfMonth()
    return buildList {
        add({ r: RecurrenceRule -> r.copy(monthDay = day, nthWeekday = null) } to tr("am {day}", "day" to ordinal(day)))
        if (nth <= 4) add({ r: RecurrenceRule -> r.copy(monthDay = null, nthWeekday = NthWeekday(nth, weekday)) } to tr("am {n} {weekday}", "n" to ordinal(nth), "weekday" to tr(WEEKDAY_LONG[weekday - 1])))
        if (day + 7 > last) add({ r: RecurrenceRule -> r.copy(monthDay = null, nthWeekday = NthWeekday(-1, weekday)) } to tr("am letzten {weekday}", "weekday" to tr(WEEKDAY_LONG[weekday - 1])))
        if (day == last) add({ r: RecurrenceRule -> r.copy(monthDay = -1, nthWeekday = null) } to tr("am letzten Tag"))
    }
}

@Composable
fun RecurrenceEditor(task: Task, data: AppData, me: String, enabled: Boolean, update: (Fields) -> Unit) {
    val today = data.today
    val rule = parseRule(task.recurrence)
    val unknown = task.recurrence != null && rule == null
    val date = task.dueDate ?: today
    var pickUntil by remember { mutableStateOf(false) }

    val save: (RecurrenceRule?) -> Unit = { next ->
        val fields = mutableMapOf("recurrence" to field(next?.let(::formatRule)))
        // A series needs a start; without a date it starts today.
        if (next != null && task.dueDate == null) fields["due_date"] = field(today)
        if (next == null && task.rotationIds.isNotEmpty()) fields["rotation_ids"] = field(emptyList())
        update(fields)
    }

    ChoiceRow(tr("Wiederholung"), FREQUENCIES.map { (f, label) -> f to (if (unknown && f == null) tr("Unbekannte Regel") else tr(label)) }, rule?.freq, enabled, help = Help.RECURRENCE) { freq ->
        if (freq == null) save(null)
        else {
            val interval = rule?.interval ?: 1
            val until = rule?.until
            save(
                if (rule?.fromDone == true) RecurrenceRule(freq, interval = interval, until = until, fromDone = true)
                else ruleForDate(freq, date).copy(interval = interval, until = until),
            )
        }
    }
    if (rule == null) return

    val intervals = ((1..12).toList() + rule.interval).distinct().sorted()
    ChoiceRow(tr("Abstand"), intervals.map { it to intervalText(rule.freq, it) }, rule.interval, enabled) {
        save(rule.copy(interval = it))
    }

    if (rule.freq == Frequency.WEEKLY && !rule.fromDone) {
        FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            WEEKDAY_SHORT.forEachIndexed { i, label ->
                val day = i + 1
                val on = day in rule.weekdays
                FilterChip(on, enabled = enabled && !(on && rule.weekdays.size == 1), onClick = {
                    save(rule.copy(weekdays = if (on) rule.weekdays - day else (rule.weekdays + day).sorted()))
                }, label = { Text(tr(label)) })
            }
        }
    }

    if (rule.freq == Frequency.MONTHLY && !rule.fromDone) {
        val choices = monthlyChoices(date).map { (apply, label) -> apply(rule) to label }
        val current = choices.firstOrNull { it.first == rule }?.first ?: rule
        val options = if (choices.any { it.first == rule }) choices else listOf(rule to describeRule(rule)) + choices
        if (options.size > 1) ChoiceRow(tr("Tag im Monat"), options, current, enabled) { save(it) }
    }

    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(rule.fromDone, enabled = enabled, onCheckedChange = { fromDone ->
            save(
                if (fromDone) RecurrenceRule(rule.freq, interval = rule.interval, until = rule.until, fromDone = true)
                else ruleForDate(rule.freq, date).copy(interval = rule.interval, until = rule.until),
            )
        })
        Text(tr("ab dem Tag des Erledigens zählen"))
    }
    ValueRow(tr("Endet"), rule.until?.let { describeDay(it, today) } ?: tr("Nie"), enabled, onClick = { pickUntil = true })

    val next = nextDueDate(rule, task.dueDate, today)
    Text(
        describeRule(rule) + " · " + (next?.let { tr("nach dem Erledigen wieder {date}", "date" to describeDay(it, today)) } ?: tr("danach endet die Serie")),
        Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    RotationEditor(task, data, me, enabled, update)

    if (pickUntil) DatePickDialog(rule.until ?: task.dueDate, { pickUntil = false }, allowClear = true) { until ->
        pickUntil = false
        save(rule.copy(until = until))
    }
}

/** People as chips in the order they take turns (D-208); the same rules as the web client's RotationEditor. */
@Composable
private fun RotationEditor(task: Task, data: AppData, me: String, enabled: Boolean, update: (Fields) -> Unit) {
    val ids = task.rotationIds
    val people = data.users.filter { !it.disabled || it.id in ids }.sortedBy { it.displayName.lowercase() }
    if (if (enabled) people.size < 2 else ids.size < 2) return
    val upcoming = nextInRotation(ids, task.assigneeId) { data.usersById[it]?.disabled != true }

    Row(Modifier.padding(start = 16.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(tr("Reihum zuweisen"), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        HelpHint(Help.ROTATION)
    }
    FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        people.forEach { u ->
            val at = ids.indexOf(u.id)
            FilterChip(at >= 0, enabled = enabled, onClick = { rotationFields(task, u.id)?.let(update) }, label = {
                val name = if (u.id == me) tr("Ich") else u.displayName
                Text(if (at >= 0) "${at + 1}. $name" else name)
            })
        }
    }
    Text(
        when {
            ids.isEmpty() -> tr("Tippe die Personen in der Reihenfolge an, in der sie dran sind.")
            ids.size == 1 -> tr("Wähle noch jemanden aus, damit gewechselt wird.")
            upcoming == task.assigneeId -> tr("Als Nächstes wieder {name}.", "name" to data.userName(upcoming))
            else -> tr("Als Nächstes ist {name} an der Reihe.", "name" to data.userName(upcoming))
        },
        Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/** What a tap on a person changes; null when nobody more fits in. */
internal fun rotationFields(task: Task, id: String): Fields? {
    val ids = task.rotationIds
    val next = when {
        id in ids -> ids - id
        // The first tap on someone else: whoever has the task now starts.
        ids.isEmpty() && task.assigneeId != null && task.assigneeId != id -> listOf(task.assigneeId, id)
        else -> ids + id
    }
    if (next.size > MAX_ROTATION) return null
    return buildMap {
        put("rotation_ids", field(next))
        if (next.size >= 2 && task.assigneeId !in next) put("assignee_id", field(next[0]))
    }
}
