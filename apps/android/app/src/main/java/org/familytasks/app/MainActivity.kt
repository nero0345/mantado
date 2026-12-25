package org.familytasks.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import org.familytasks.app.ui.AppLockGate
import org.familytasks.app.ui.AppRoot
import org.familytasks.app.ui.MantadoTheme
import org.familytasks.app.ui.withAppLanguage

class MainActivity : ComponentActivity() {
    private val openTask = MutableStateFlow<String?>(null)

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // The start screen (Theme.Mantado.Launch, D-160) ends here.
        setTheme(R.style.Theme_Mantado)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // After rotating, or when Android brings the app back from the recents list, onCreate
        // gets the old intent again; it was handled the first time.
        if (isFreshIntent(savedInstanceState != null, intent?.flags ?: 0)) handle(intent)
        setContent { MantadoTheme { AppLockGate { AppRoot(openTask) { openTask.value = null } } } }
    }

    override fun onStart() {
        app.lock.onStart()
        super.onStart()
    }

    override fun onStop() {
        super.onStop()
        app.lock.onStop()
        // Out of sight, "Rückgängig" is gone too: delete now (D-154).
        app.scope.launch { app.pendingDeletes.flush() }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        intent?.getStringExtra(EXTRA_TASK_ID)?.takeIf(::isTaskId)?.let { openTask.value = it }
        // The shopping list widget (D-213); a "+" at the end puts the cursor into the field.
        intent?.getStringExtra(EXTRA_TOPIC_ID)?.takeIf(::isTaskId)?.let {
            openTask.value = OPEN_TOPIC + it + if (intent.getBooleanExtra(EXTRA_ADD, false)) "+" else ""
        }
        // App shortcuts and the quick settings tile (D-121).
        when (intent?.action) {
            ACTION_NEW_TASK -> openTask.value = OPEN_NEW_TASK
            ACTION_TODAY -> openTask.value = OPEN_TODAY
            ACTION_SUMMARY -> openTask.value = OPEN_SUMMARY
        }
        if (intent?.getBooleanExtra(EXTRA_MANTA, false) == true) app.forceMantaSurprise()
    }

    companion object {
        /** Whether onCreate should act on its intent: not when recreated, not when relaunched from recents. */
        fun isFreshIntent(recreated: Boolean, flags: Int): Boolean =
            !recreated && flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0

        /** Any app can start this activity; anything but an id would not match a screen and crash (D-201). */
        fun isTaskId(id: String): Boolean = runCatching { java.util.UUID.fromString(id) }.isSuccess

        const val EXTRA_TASK_ID = "task_id"
        const val EXTRA_TOPIC_ID = "topic_id"
        const val EXTRA_ADD = "add"
        const val EXTRA_MANTA = "manta"
        const val ACTION_NEW_TASK = "org.familytasks.app.NEW_TASK"
        const val ACTION_TODAY = "org.familytasks.app.TODAY"
        const val ACTION_SUMMARY = "org.familytasks.app.SUMMARY"
        /** Requests for AppRoot besides a task id. */
        const val OPEN_NEW_TASK = "@new"
        const val OPEN_TODAY = "@today"
        const val OPEN_SUMMARY = "@summary"
        const val OPEN_TOPIC = "@topic:"

        /** A project from a widget; [add] puts the cursor into the field of a shopping list. */
        fun topicIntent(context: Context, topicId: String, add: Boolean = false): Intent =
            Intent(context, MainActivity::class.java)
                .setData(android.net.Uri.parse("mantado://topic/$topicId${if (add) "/add" else ""}"))
                .putExtra(EXTRA_TOPIC_ID, topicId).putExtra(EXTRA_ADD, add)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

        fun newTaskIntent(context: Context): Intent =
            Intent(context, MainActivity::class.java).setAction(ACTION_NEW_TASK).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)

        fun todayIntent(context: Context): Intent =
            Intent(context, MainActivity::class.java).setAction(ACTION_TODAY).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)

        /** Tap on the morning summary (D-187): "Heute" with "Meine", where today's tasks and the overdue ones are. */
        fun summaryIntent(context: Context): Intent =
            Intent(context, MainActivity::class.java).setAction(ACTION_SUMMARY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

        /** Long press on the app icon: "Neue Aufgabe", "Aufgabe sprechen" (D-128) and "Heute", in the app's language. */
        fun publishShortcuts(context: Context) {
            fun shortcut(id: String, label: String, icon: Int, intent: Intent) =
                androidx.core.content.pm.ShortcutInfoCompat.Builder(context, id)
                    .setShortLabel(label)
                    .setIcon(androidx.core.graphics.drawable.IconCompat.createWithResource(context, icon))
                    .setIntent(intent)
                    .build()
            runCatching {
                androidx.core.content.pm.ShortcutManagerCompat.setDynamicShortcuts(
                    context,
                    listOf(
                        shortcut("new_task", org.familytasks.wearlink.tr("Neue Aufgabe"), R.drawable.ic_shortcut_add, newTaskIntent(context)),
                        shortcut("voice", org.familytasks.wearlink.tr("Aufgabe sprechen"), R.drawable.ic_shortcut_mic, VoiceActivity.intent(context)),
                        shortcut("today", org.familytasks.wearlink.tr("Heute"), R.drawable.ic_shortcut_today, todayIntent(context)),
                    ),
                )
            }
        }
    }
}
