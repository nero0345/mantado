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
        val wanted = if (s == null) {
            emptyList()
        } else {
            val now = System.currentTimeMillis()
            val items = repo.allReminders().associate { it.id to it.items }
            remindersBetween(repo.allTasks(), items, s.me.id, reminderPrefsOf(s.me), s.me.timezone, now, now + HORIZON_MS).take(MAX_ALARMS)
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
        val msg = dailySummary(repo.allTasks().filter { it.deletedAt == null }, zonedToday(now, s.me.timezone), s.me.id, now)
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
        val task = repo.task(taskId) ?: return
        val items = repo.reminder(taskId)?.items
        val stillValid = remindersForTask(task, items, s.me.id, reminderPrefsOf(s.me), s.me.timezone).any { it.key == key }
        val device = s.device
        val quiet = isQuietTime(QuietSettings(device.notifyDays, device.quietStart, device.quietEnd), System.currentTimeMillis(), s.me.timezone)
        if (stillValid && device.notificationsEnabled && !quiet) notifications.show(reminderMessage(task, key, fireAt, s.me.timezone))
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
        const val SNOOZE_MIN = 60
        private const val HORIZON_MS = 8 * 86_400_000L
        private const val MAX_ALARMS = 200
    }
}
