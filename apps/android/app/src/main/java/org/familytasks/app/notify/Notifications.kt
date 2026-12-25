package org.familytasks.app.notify

// Android notifications for reminders and change messages. The tag of a message is the
// notification tag, the same on every device (reminder:<task>:<time>, task:<task>), so a newer
// message replaces an older one and a "dismiss" closes exactly the right notifications.

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.ForegroundInfo
import org.familytasks.app.MainActivity
import org.familytasks.app.QuickActivity
import org.familytasks.app.R
import org.familytasks.app.core.NotificationMessage
import org.familytasks.wearlink.tr

class Notifications(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun createChannels() {
        manager.createNotificationChannels(
            listOf(
                NotificationChannel(CHANNEL_REMINDERS, tr("Erinnerungen"), NotificationManager.IMPORTANCE_HIGH).apply {
                    description = tr("Erinnerungen an deine Aufgaben")
                },
                NotificationChannel(CHANNEL_CHANGES, tr("Änderungen"), NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = tr("Zuweisungen und Änderungen durch andere")
                },
                NotificationChannel(CHANNEL_SYNC, tr("Abgleich"), NotificationManager.IMPORTANCE_MIN).apply {
                    description = tr("Kurzer Hinweis während eines Abgleichs im Hintergrund")
                },
                NotificationChannel(CHANNEL_UPDATES, tr("Updates"), NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = tr("Hinweis, wenn eine neue Version installiert ist")
                },
            ),
        )
    }

    fun permitted(): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun enabled(): Boolean = permitted() && manager.areNotificationsEnabled()

    fun show(msg: NotificationMessage) {
        if (!permitted()) return
        val channel = if (msg.type == "reminder") CHANNEL_REMINDERS else CHANNEL_CHANGES
        // A tap on a notification about a task opens the quick view over the current app (D-111);
        // from there one tap leads to the details.
        val open = if (msg.taskId != null) {
            Intent(context, QuickActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                putExtra(QuickActivity.EXTRA_TASK_ID, msg.taskId)
                putExtra(QuickActivity.EXTRA_TAG, msg.tag)
            }
        } else if (msg.type == "summary") {
            // The morning summary lists today and what is overdue: open exactly that (D-187),
            // not the app where it was left.
            MainActivity.summaryIntent(context)
        } else {
            Intent(context, MainActivity::class.java).apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP }
        }
        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(msg.title)
            .setContentText(msg.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(msg.body))
            .setAutoCancel(true)
            .setOnlyAlertOnce(!msg.repeat) // a repeat (D-218) replaces the one before and is heard
            .setCategory(if (msg.type == "reminder") NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(if (msg.type == "reminder") NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(PendingIntent.getActivity(context, msg.tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        if (msg.timestamp > 0) builder.setWhen(msg.timestamp).setShowWhen(true)
        if (msg.actions && msg.taskId != null) {
            builder.addAction(0, tr("Erledigt"), ActionReceiver.pending(context, ActionReceiver.ACTION_DONE, msg))
            builder.addAction(0, msg.postponeTitle ?: tr("Morgen"), ActionReceiver.pending(context, ActionReceiver.ACTION_TOMORROW, msg))
            if (msg.type == "reminder") builder.addAction(0, tr("1 Std. später"), ActionReceiver.pending(context, ActionReceiver.ACTION_SNOOZE, msg))
        }
        try {
            manager.notify(msg.tag, NOTIFICATION_ID, builder.build())
        } catch (_: SecurityException) {
            // Permission revoked in the meantime.
        }
    }

    fun cancel(tag: String) = manager.cancel(tag, NOTIFICATION_ID)

    /** After an update from the settings (D-156): a tap opens the new version. */
    fun showUpdated(versionName: String) {
        if (!permitted()) return
        createChannels()
        val open = Intent(context, MainActivity::class.java).apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP }
        val notification = NotificationCompat.Builder(context, CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(tr("Mantado {version} ist installiert", "version" to versionName))
            .setContentText(tr("Zum Öffnen tippen."))
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, UPDATED_ID, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .build()
        try {
            manager.notify(UPDATED_ID, notification)
        } catch (_: SecurityException) {
            // Permission revoked in the meantime.
        }
    }

    /** Tags of the notifications currently shown by this app. */
    fun activeTags(): List<String> = manager.activeNotifications.mapNotNull { it.tag }

    fun syncForegroundInfo(): ForegroundInfo {
        val notification = NotificationCompat.Builder(context, CHANNEL_SYNC)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(tr("Mantado gleicht ab"))
            .setSilent(true)
            .build()
        return if (Build.VERSION.SDK_INT >= 34) ForegroundInfo(SYNC_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else ForegroundInfo(SYNC_ID, notification)
    }

    companion object {
        const val CHANNEL_REMINDERS = "reminders"
        const val CHANNEL_CHANGES = "changes"
        const val CHANNEL_SYNC = "sync"
        const val CHANNEL_UPDATES = "updates"
        private const val NOTIFICATION_ID = 1
        private const val SYNC_ID = 2
        private const val UPDATED_ID = 3
    }
}
