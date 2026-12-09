package org.familytasks.wear

// Short texts for the small screen. Pure functions, tested in WatchTextTest.

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.N_
import org.familytasks.wearlink.WEAR_PROTOCOL
import org.familytasks.wearlink.WatchTask
import org.familytasks.wearlink.tr

private val WEEKDAYS = listOf(N_("Mo"), N_("Di"), N_("Mi"), N_("Do"), N_("Fr"), N_("Sa"), N_("So"))
private val CLOCK = DateTimeFormatter.ofPattern("HH:mm", Locale.GERMAN)

fun isOverdue(task: WatchTask, today: String) = task.dueDate < today

/** Second line of a task: overdue date or time, topic, subtasks, attachments. */
fun watchMeta(task: WatchTask, today: String): String? {
    val parts = buildList {
        if (isOverdue(task, today)) add(tr("Überfällig, {date}", "date" to shortDay(task.dueDate)))
        task.dueTime?.let(::add)
        task.topic?.let(::add)
        if (task.subtasksTotal > 0) add("${task.subtasksDone}/${task.subtasksTotal}")
        if (task.attachments == 1) add(tr("1 Anhang")) else if (task.attachments > 1) add(tr("{n} Anhänge", "n" to task.attachments))
    }
    return parts.takeIf { it.isNotEmpty() }?.joinToString(" · ")
}

/** "Mi 18.11." or "Wed 18/11" (fixed names: the CLDR short forms differ between Android versions). */
fun shortDay(date: String): String {
    val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: return date // broken synced date (D-129)
    val day = if (I18n.lang == Lang.DE) "${d.dayOfMonth}.${d.monthValue}." else "${d.dayOfMonth}/${d.monthValue}"
    return "${tr(WEEKDAYS[d.dayOfWeek.value - 1])} $day"
}

/** Hint below the list, or null when everything is current. */
fun statusLine(state: WatchState, zone: ZoneId = ZoneId.systemDefault()): String? {
    val s = state.snapshot
    val waiting = state.pendingCaptures
    val offline = state.phoneReachable == false
    return when {
        s == null && offline -> tr("Handy nicht erreichbar. Mantado braucht die Handy-App in der Nähe.")
        s == null -> tr("Verbinde mit dem Handy …")
        s.protocol > WEAR_PROTOCOL -> tr("Bitte Mantado auf der Uhr aktualisieren.")
        !s.loggedIn -> tr("Bitte zuerst auf dem Handy in Mantado anmelden.")
        offline && waiting > 0 -> tr("Handy nicht erreichbar.") + " " + (if (waiting == 1) tr("1 neue Aufgabe wartet.") else tr("{n} neue Aufgaben warten.", "n" to waiting)) + since(state, zone)
        offline -> tr("Handy nicht erreichbar.") + since(state, zone)
        waiting > 0 -> if (waiting == 1) tr("1 neue Aufgabe wird übertragen …") else tr("{n} neue Aufgaben werden übertragen …", "n" to waiting)
        else -> null
    }
}

private fun since(state: WatchState, zone: ZoneId): String =
    if (state.receivedAt > 0) " " + tr("Stand {time}", "time" to Instant.ofEpochMilli(state.receivedAt).atZone(zone).format(CLOCK)) else ""

/** Below the title after a capture. */
fun capturedStatus(sent: Boolean?): String = when (sent) {
    null -> tr("Wird übertragen …")
    true -> tr("In der Inbox")
    false -> tr("Wartet aufs Handy")
}

/** Text and button label for a received watch update (D-144), or null when there is none. */
fun updateText(state: UpdateState): Pair<String, String>? = when (state) {
    UpdateState.None -> null
    is UpdateState.NeedsPermission ->
        tr("Uhr-App {version} ist vom Handy da. Erlaube Mantado einmalig, Apps zu installieren.", "version" to state.versionName) to tr("Erlauben")
    is UpdateState.Ready ->
        tr("Uhr-App {version} wird installiert, sobald du Mantado schließt.", "version" to state.versionName) to tr("Jetzt installieren")
    is UpdateState.NeedsConfirm ->
        tr("Uhr-App {version} wartet auf deine Bestätigung.", "version" to state.versionName) to tr("Installieren")
}

/** Result of "Nach Update suchen" on the info screen (D-176). */
enum class UpdateCheck { ASKING, NO_PHONE, NO_ANSWER, ANSWERED }

/**
 * What the info screen says about updates. [received] is an update already on the watch;
 * otherwise the newest version the phone reported decides.
 */
fun updateCheckText(check: UpdateCheck?, installedCode: Long, snapshot: WatchSnapshot?, received: UpdateState): String? = when {
    received !is UpdateState.None -> null // the update card says it
    check == UpdateCheck.ASKING -> tr("Frage beim Handy nach …")
    check == UpdateCheck.NO_PHONE -> tr("Ohne Handy in der Nähe geht das nicht.")
    check == UpdateCheck.NO_ANSWER -> tr("Das Handy hat nicht geantwortet.")
    snapshot == null || snapshot.watchAppCode <= 0L -> if (check == UpdateCheck.ANSWERED) tr("Das Handy kennt keine Uhr-App auf dem Server.") else null
    snapshot.watchAppCode > installedCode -> tr("Version {version} kommt vom Handy …", "version" to (snapshot.watchAppName ?: snapshot.watchAppCode.toString()))
    else -> tr("Du hast die neueste Version.")
}

/** The phone link for the info screen: reachable or not, and when the last list came. */
fun phoneText(state: WatchState, zone: ZoneId = ZoneId.systemDefault()): String {
    val at = state.receivedAt.takeIf { it > 0 }?.let {
        java.time.Instant.ofEpochMilli(it).atZone(zone).toLocalTime().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
    }
    val link = if (state.phoneReachable == false) tr("Handy nicht erreichbar.") else tr("Mit dem Handy verbunden.")
    return if (at != null) link + " " + tr("Liste von {time} Uhr.", "time" to at) else link
}
