package org.familytasks.wear

// Reminders on the watch (concept: "Eigene Alarme plant sie nur, wenn das Handy nicht verbunden
// ist", D-082). The phone's notifications reach the watch through the system's bridge; the watch
// only shows a reminder itself when, at that moment, no phone is nearby.

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.familytasks.wearlink.WatchReminder
import org.familytasks.wearlink.WatchSnapshot
import org.familytasks.wearlink.tr

object WatchReminders {
    private const val CHANNEL = "reminders"
    private const val KEY_SET = "keys"
    internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private fun prefs(context: Context) = context.getSharedPreferences("watch_alarms", Context.MODE_PRIVATE)

    private fun intent(context: Context, r: WatchReminder?, key: String, flags: Int): PendingIntent? {
        val intent = Intent(context, ReminderReceiver::class.java).setAction(key)
        if (r != null) intent.putExtra("key", r.key).putExtra("task", r.taskId).putExtra("title", r.title).putExtra("time", r.dueTime)
        return PendingIntent.getBroadcast(context, key.hashCode(), intent, flags or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Sets alarms for the snapshot's reminders and cancels those that are gone. */
    fun plan(context: Context, snapshot: WatchSnapshot, now: Long = System.currentTimeMillis()) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val wanted = if (snapshot.loggedIn) snapshot.reminders.filter { it.fireAt > now } else emptyList()
        val keys = wanted.map { it.key }.toSet()
        val before = prefs(context).getStringSet(KEY_SET, emptySet())!!
        for (key in before - keys) intent(context, null, key, PendingIntent.FLAG_NO_CREATE)?.let(alarms::cancel)
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        for (r in wanted) {
            val pi = intent(context, r, r.key, PendingIntent.FLAG_UPDATE_CURRENT)!!
            if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.fireAt, pi)
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.fireAt, pi)
        }
        prefs(context).edit().putStringSet(KEY_SET, keys).apply()
    }

    /** Still worth showing: known to the last snapshot and not done on the watch. */
    fun stillDue(snapshot: WatchSnapshot?, key: String, taskId: String): Boolean {
        if (snapshot == null || !snapshot.loggedIn) return false
        if (snapshot.reminders.none { it.key == key }) return false
        return snapshot.tasks.firstOrNull { it.id == taskId }?.done != true
    }

    fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, tr("Erinnerungen"), NotificationManager.IMPORTANCE_HIGH))
    }

    @SuppressLint("MissingPermission") // Without the permission nothing appears; runCatching covers the rest.
    fun show(context: Context, key: String, taskId: String, title: String, time: String?) {
        createChannel(context)
        val open = PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val done = PendingIntent.getBroadcast(
            context, key.hashCode(),
            Intent(context, DoneReceiver::class.java).setAction("done:$key").putExtra("key", key).putExtra("task", taskId),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(if (time != null) tr("Um {time}", "time" to time) else tr("Heute fällig"))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(open)
            .setAutoCancel(true)
            .addAction(0, tr("Erledigt"), done)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(key, 1, notification) }
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val key = intent.getStringExtra("key") ?: return
        val taskId = intent.getStringExtra("task") ?: return
        val title = intent.getStringExtra("title") ?: return
        val time = intent.getStringExtra("time")
        val result = goAsync()
        WatchReminders.scope.launch {
            try {
                if (!WatchReminders.stillDue(WatchStore.get(context).state.value.shown, key, taskId)) return@launch
                // Phone nearby: its notification arrives here through the bridge, no second one.
                val phone = withTimeoutOrNull(5_000) { PhoneLink.phone(context) }
                if (phone == null) WatchReminders.show(context, key, taskId, title, time)
            } finally {
                result.finish()
            }
        }
    }
}

class DoneReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val key = intent.getStringExtra("key") ?: return
        val taskId = intent.getStringExtra("task") ?: return
        WatchStore.get(context).setDone(taskId, true)
        WatchSurfaces.refresh(context)
        NotificationManagerCompat.from(context).cancel(key, 1)
        val result = goAsync()
        WatchReminders.scope.launch {
            try {
                withTimeoutOrNull(8_000) { PhoneLink.sync(context) }
            } finally {
                result.finish()
            }
        }
    }
}
