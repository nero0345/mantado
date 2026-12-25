package org.familytasks.app.notify

// Local reminders with exact alarms (concept: "lokal am Gerät geplant", D-047, D-059).
// The next reminders of the coming week are set as alarms; after every change, sync, reboot or
// time zone change they are planned again. When an alarm fires, the reminder is checked against
// the current data and the quiet hours of this device before it is shown.

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.familytasks.app.core.QuietSettings
import org.familytasks.app.core.dailySummary
import org.familytasks.app.core.nextSummaryAt
import org.familytasks.app.core.zonedToday
import org.familytasks.app.core.isQuietTime
import org.familytasks.app.core.missedReminders
import org.familytasks.app.core.pruneHandled
import org.familytasks.app.core.reminderMessage
import org.familytasks.app.core.reminderPrefsOf
import org.familytasks.app.core.remindersBetween
import org.familytasks.app.core.remindersForTask
import org.familytasks.app.core.taskIdOfReminderKey
import org.familytasks.app.data.Repository
import org.familytasks.app.data.Session

class ReminderScheduler(
    private val context: Context,
    private val repo: Repository,
    private val session: Session,
    private val notifications: Notifications,
) {
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val prefs = context.getSharedPreferences("alarms", Context.MODE_PRIVATE)
    private val lock = Mutex()

    /** Exact alarms allowed (Android 12: user setting; Android 13+: USE_EXACT_ALARM). */
    fun canScheduleExact(): Boolean = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()

    suspend fun replan() = lock.withLock {
        val s = session.current
        val scheduled = prefs.getStringSet(KEY_SET, emptySet())!!.toMutableSet()
        val now = System.currentTimeMillis()
        val wanted = if (s == null) {
            emptyList()
        } else {
            val tasks = repo.allActiveTasks()
            val mine = repo.allReminders()
            val items = mine.associate { it.id to it.items }
            catchUp(s, tasks, items, now)
            remindersBetween(tasks, items, s.me.id, reminderPrefsOf(s.me), s.me.timezone, now, now + HORIZON_MS, mine.associate { it.id to it.repeatMin })
                .take(MAX_ALARMS)
        }
        val wantedKeys = wanted.map { it.key }.toSet()
        for (key in scheduled - wantedKeys) alarms.cancel(pending(key, null, 0, PendingIntent.FLAG_NO_CREATE) ?: continue)
        for (r in wanted) {
            val intent = pending(r.key, r.taskId, r.fireAt, 0)!!
            if (canScheduleExact()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.fireAt, intent)
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.fireAt, intent)
        }
        prefs.edit().putStringSet(KEY_SET, wantedKeys).apply()
        // Snoozed reminders (D-111) live outside the plan; after a reboot their alarms are set again.
        val kept = snoozes().filter { z -> s != null && repo.task(z.taskId)?.let { !it.isDone && it.deletedAt == null } == true }
        kept.forEach(::arm)
        saveSnoozes(kept)
        planSummary(s?.me)
    }

    /**
     * Reminders of the last half hour that never came (D-177): the task reached this phone only after
     * the reminder time, or the system dropped the alarm. They come now, late but not lost. The very
     * first run only takes note, so an update does not repeat reminders that were already shown.
     */
    private fun catchUp(s: org.familytasks.app.data.SessionState, tasks: List<org.familytasks.app.core.Task>, items: Map<String, List<org.familytasks.app.core.ReminderItem>?>, now: Long) {
        val first = !prefs.contains(KEY_HANDLED)
        val handled = handled() + notifications.activeTags()
        val missed = missedReminders(tasks, items, s.me.id, reminderPrefsOf(s.me), s.me.timezone, now, handled)
        if (missed.isNotEmpty() && !first) {
            val device = s.device
            val quiet = isQuietTime(QuietSettings(device.notifyDays, device.quietStart, device.quietEnd), now, s.me.timezone)
            val byId = tasks.associateBy { it.id }
            if (device.notificationsEnabled && !quiet) {
                for (r in missed) byId[r.taskId]?.let { notifications.show(reminderMessage(it, r.key, r.fireAt, s.me.timezone)) }
            }
        }
        saveHandled(pruneHandled(handled() + missed.map { it.key }, now))
    }

    private fun handled(): Set<String> = prefs.getStringSet(KEY_HANDLED, emptySet())!!.toSet()

    private fun saveHandled(keys: Set<String>) = prefs.edit().putStringSet(KEY_HANDLED, keys).apply()

    /** The next morning summary (D-164): one alarm at the chosen time, today or tomorrow. */
    private fun planSummary(me: org.familytasks.app.core.Me?) {
        val intent = summaryIntent()
        val next = me?.let { nextSummaryAt(it, System.currentTimeMillis()) }
        if (next == null) {
            alarms.cancel(intent)
            return
        }
        if (canScheduleExact()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, intent)
    }

    /** The summary alarm went off: built from the data on this device, not in quiet hours. */
    suspend fun fireSummary() {
        val s = session.current ?: return
        val now = System.currentTimeMillis()
        val device = s.device
        val quiet = isQuietTime(QuietSettings(device.notifyDays, device.quietStart, device.quietEnd), now, s.me.timezone)
        val msg = dailySummary(repo.allActiveTasks().filter { it.deletedAt == null }, zonedToday(now, s.me.timezone), s.me.id, now)
        if (msg != null && device.notificationsEnabled && !quiet) notifications.show(msg)
        lock.withLock { planSummary(s.me) }
    }

    private fun summaryIntent(): PendingIntent {
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_SUMMARY
            data = android.net.Uri.parse("mantado://summary")
        }
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /**
     * "Schlummern" (D-111): the notification goes away and comes back in [minutes], with the same
     * tag, so it replaces itself. Survives a reboot; is dropped when the task is done meanwhile.
     */
    suspend fun snooze(tag: String, taskId: String, minutes: Int = SNOOZE_MIN) = lock.withLock {
        notifications.cancel(tag)
        val z = Snoozed(tag, taskId, System.currentTimeMillis() + minutes * 60_000L)
        saveSnoozes(snoozes().filter { it.tag != tag } + z)
        arm(z)
    }

    /** The alarm of a snoozed reminder went off. */
    suspend fun fireSnoozed(tag: String, taskId: String) {
        lock.withLock { saveSnoozes(snoozes().filter { it.tag != tag }) }
        val s = session.current ?: return
        val task = repo.task(taskId) ?: return
        if (task.isDone || task.deletedAt != null) return
        val device = s.device
        val now = System.currentTimeMillis()
        val quiet = isQuietTime(QuietSettings(device.notifyDays, device.quietStart, device.quietEnd), now, s.me.timezone)
        if (device.notificationsEnabled && !quiet) notifications.show(reminderMessage(task, tag, now, s.me.timezone))
    }

    private data class Snoozed(val tag: String, val taskId: String, val at: Long)

    private fun snoozes(): List<Snoozed> = prefs.getStringSet(KEY_SNOOZED, emptySet())!!.mapNotNull { line ->
        val parts = line.split('|', limit = 3)
        if (parts.size == 3) parts[0].toLongOrNull()?.let { Snoozed(parts[2], parts[1], it) } else null
    }

    private fun saveSnoozes(list: List<Snoozed>) =
        prefs.edit().putStringSet(KEY_SNOOZED, list.map { "${it.at}|${it.taskId}|${it.tag}" }.toSet()).apply()

    private fun arm(z: Snoozed) {
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_SNOOZED
            data = android.net.Uri.parse("mantado://snooze/${z.tag}")
            putExtra(AlarmReceiver.EXTRA_KEY, z.tag)
            putExtra(AlarmReceiver.EXTRA_TASK, z.taskId)
        }
        val pending = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        if (canScheduleExact()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, z.at, pending)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, z.at, pending)
    }

    /** The alarm of a reminder went off. */
    suspend fun fire(key: String, taskId: String, fireAt: Long) {
        val s = session.current ?: return
        // Already caught up by a sync just before the (late) alarm: shown once is enough.
        val seen = lock.withLock {
            val handled = handled()
            if (key !in handled) saveHandled(pruneHandled(handled + key, System.currentTimeMillis()))
            key in handled
        }
        if (seen) return replan()
        val task = repo.task(taskId) ?: return
        val mine = repo.reminder(taskId)
        val now = System.currentTimeMillis()
        val planned = remindersForTask(task, mine?.items, s.me.id, reminderPrefsOf(s.me), s.me.timezone, mine?.repeatMin)
        val due = planned.firstOrNull { it.key == key }
        // Repeats (D-218): of several late ones only the newest comes, and none while this one is snoozed.
        val late = planned.filter { it.tag == due?.tag && it.fireAt <= now }
        val newest = late.lastOrNull() ?: due
        lock.withLock { saveHandled(pruneHandled(handled() + late.map { it.key }, now)) }
        val snoozed = newest?.isRepeat == true && snoozes().any { it.tag == newest.tag && it.at > now }
        val device = s.device
        val quiet = isQuietTime(QuietSettings(device.notifyDays, device.quietStart, device.quietEnd), now, s.me.timezone)
        if (newest != null && !snoozed && device.notificationsEnabled && !quiet) {
            notifications.show(reminderMessage(task, newest.tag, if (newest.isRepeat) newest.fireAt else fireAt, s.me.timezone, repeat = newest.isRepeat))
        }
        replan()
    }

    /** A reminder whose task was done, deleted or moved disappears (concept, D-057). */
    suspend fun closeStale() {
        val s = session.current
        for (tag in notifications.activeTags()) {
            val taskId = taskIdOfReminderKey(tag) ?: continue
            val task = repo.task(taskId)
            val valid = s != null && task != null &&
                remindersForTask(task, repo.reminder(taskId)?.items, s.me.id, reminderPrefsOf(s.me), s.me.timezone).any { it.key == tag }
            if (!valid) notifications.cancel(tag)
        }
    }

    private fun pending(key: String, taskId: String?, fireAt: Long, flags: Int): PendingIntent? {
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION
            data = android.net.Uri.parse("mantado://alarm/$key")
            putExtra(AlarmReceiver.EXTRA_KEY, key)
            taskId?.let { putExtra(AlarmReceiver.EXTRA_TASK, it) }
            putExtra(AlarmReceiver.EXTRA_FIRE_AT, fireAt)
        }
        return PendingIntent.getBroadcast(context, 0, intent, flags or PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    companion object {
        private const val KEY_SET = "scheduled"
        private const val KEY_SNOOZED = "snoozed"
        private const val KEY_HANDLED = "handled"
        const val SNOOZE_MIN = 60
        private const val HORIZON_MS = 8 * 86_400_000L
        private const val MAX_ALARMS = 200
    }
}
