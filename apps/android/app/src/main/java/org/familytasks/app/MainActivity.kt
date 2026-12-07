package org.familytasks.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import kotlinx.coroutines.flow.MutableStateFlow
import org.familytasks.app.ui.AppRoot
import org.familytasks.app.ui.MantadoTheme
import org.familytasks.app.ui.withAppLanguage

class MainActivity : ComponentActivity() {
    private val openTask = MutableStateFlow<String?>(null)

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handle(intent)
        setContent { MantadoTheme { AppRoot(openTask) { openTask.value = null } } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        intent?.getStringExtra(EXTRA_TASK_ID)?.let { openTask.value = it }
        // App shortcuts and the quick settings tile (D-121).
        when (intent?.action) {
            ACTION_NEW_TASK -> openTask.value = OPEN_NEW_TASK
            ACTION_TODAY -> openTask.value = OPEN_TODAY
        }
        if (intent?.getBooleanExtra(EXTRA_MANTA, false) == true) app.forceMantaSurprise()
    }

    companion object {
        const val EXTRA_TASK_ID = "task_id"
        const val EXTRA_MANTA = "manta"
        const val ACTION_NEW_TASK = "org.familytasks.app.NEW_TASK"
        const val ACTION_TODAY = "org.familytasks.app.TODAY"
        /** Requests for AppRoot besides a task id. */
        const val OPEN_NEW_TASK = "@new"
        const val OPEN_TODAY = "@today"

        fun newTaskIntent(context: Context): Intent =
            Intent(context, MainActivity::class.java).setAction(ACTION_NEW_TASK).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)

        fun todayIntent(context: Context): Intent =
            Intent(context, MainActivity::class.java).setAction(ACTION_TODAY).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)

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
