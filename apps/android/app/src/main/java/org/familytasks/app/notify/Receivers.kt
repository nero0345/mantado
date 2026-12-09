package org.familytasks.app.notify

// Broadcast receivers: alarm of a reminder, actions in a notification, reboot and clock changes.

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.core.NotificationMessage
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.postponeDate
import org.familytasks.app.core.PostponeTarget
import org.familytasks.app.data.field

private fun BroadcastReceiver.async(block: suspend () -> Unit) {
    val pending = goAsync()
    CoroutineScope(Dispatchers.Default).launch {
        try {
            block()
        } catch (e: Exception) {
            android.util.Log.e("Mantado", "receiver task failed", e) // never crash the app from a broadcast (D-129)
        } finally {
            pending.finish()
        }
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_SUMMARY) {
            async { context.app.reminders.fireSummary() }
            return
        }
        val key = intent.getStringExtra(EXTRA_KEY) ?: return
        val task = intent.getStringExtra(EXTRA_TASK) ?: return
        val fireAt = intent.getLongExtra(EXTRA_FIRE_AT, 0)
        async {
            if (intent.action == ACTION_SNOOZED) context.app.reminders.fireSnoozed(key, task)
            else context.app.reminders.fire(key, task, fireAt)
        }
    }

    companion object {
        const val ACTION = "org.familytasks.app.REMINDER"
        const val ACTION_SNOOZED = "org.familytasks.app.SNOOZED"
        const val ACTION_SUMMARY = "org.familytasks.app.SUMMARY"
        const val EXTRA_KEY = "key"
        const val EXTRA_TASK = "task"
        const val EXTRA_FIRE_AT = "fire_at"
    }
}

/** "Erledigt", "Morgen" and "1 Std. später" straight from the notification, offline first (outbox). */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val taskId = intent.getStringExtra(EXTRA_TASK) ?: return
        val tag = intent.getStringExtra(EXTRA_TAG)
        val due = intent.getStringExtra(EXTRA_DUE)
        val app = context.app
        tag?.let(app.notifications::cancel)
        if (intent.action == ACTION_SNOOZE) {
            if (tag != null) async { app.reminders.snooze(tag, taskId) }
            return
        }
        async {
            val task = app.repo.task(taskId) ?: return@async
            when (intent.action) {
                ACTION_DONE -> app.repo.setStatus(task, TaskStatus.DONE)
                // Relative to the due date the notification was made for (D-053).
                ACTION_TOMORROW -> app.repo.updateTask(task.id, mapOf("due_date" to field(postponeDate(PostponeTarget.Tomorrow, due, LocalDate.now().toString()))))
            }
            app.sync.enqueueOnce()
        }
    }

    companion object {
        const val ACTION_DONE = "org.familytasks.app.DONE"
        const val ACTION_TOMORROW = "org.familytasks.app.TOMORROW"
        const val ACTION_SNOOZE = "org.familytasks.app.SNOOZE"
        private const val EXTRA_TASK = "task"
        private const val EXTRA_TAG = "tag"
        private const val EXTRA_DUE = "due"

        fun pending(context: Context, action: String, msg: NotificationMessage): PendingIntent {
            val intent = Intent(context, ActionReceiver::class.java).apply {
                this.action = action
                data = android.net.Uri.parse("mantado://action/${msg.tag}")
                putExtra(EXTRA_TASK, msg.taskId)
                putExtra(EXTRA_TAG, msg.tag)
                putExtra(EXTRA_DUE, msg.dueDate)
            }
            return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }
}

/** Alarms are lost on reboot and must follow clock or time zone changes. */
class RescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // An update started in the app ends it; Android does not start it again, a notification does (D-156).
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) context.app.updates.takeInstalled()?.let { context.app.notifications.showUpdated(it) }
        async { context.app.reminders.replan() }
    }
}
