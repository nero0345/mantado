package org.familytasks.app

// Quick view of reminders (D-111): a tap on a notification opens a small card over whatever is on
// the screen, like the reminder pop-up of a calendar app. There each task can be ticked off,
// postponed or snoozed for an hour, and a tap on the title opens the details in the app.

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.outlined.Snooze
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.describeDue
import org.familytasks.app.core.taskIdOfReminderKey
import org.familytasks.app.notify.ReminderScheduler
import org.familytasks.app.ui.AppLockGate
import org.familytasks.app.ui.CardWaveHeader
import org.familytasks.app.ui.LocalExtraColors
import org.familytasks.app.ui.MantadoTheme
import org.familytasks.app.ui.PostponeMenu
import org.familytasks.app.ui.RoundCheck
import org.familytasks.app.ui.cardColor
import org.familytasks.app.ui.longDate
import org.familytasks.app.ui.withAppLanguage
import org.familytasks.wearlink.tr

class QuickActivity : ComponentActivity() {
    /** Tag and task of each reminder shown, the tapped one first. */
    private val entries = MutableStateFlow<List<Pair<String, String>>>(emptyList())

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (app.session.current == null) return openApp(null)
        handle(intent)
        setContent { MantadoTheme { AppLockGate { QuickView(entries.collectAsState().value, ::finish, ::openApp) } } }
    }

    override fun onStart() {
        app.lock.onStart()
        super.onStart()
    }

    override fun onStop() {
        super.onStop()
        app.lock.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    /** The tapped reminder plus all other reminders still shown in the notification shade. */
    private fun handle(intent: Intent) {
        val tapped = intent.getStringExtra(EXTRA_TAG)?.let { tag -> intent.getStringExtra(EXTRA_TASK_ID)?.let { tag to it } }
        val others = app.notifications.activeTags().mapNotNull { tag -> taskIdOfReminderKey(tag)?.let { tag to it } }
        entries.value = (listOfNotNull(tapped) + others).distinctBy { it.second }
    }

    private fun openApp(taskId: String?) {
        startActivity(Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            taskId?.let { putExtra(MainActivity.EXTRA_TASK_ID, it) }
        })
        finish()
    }

    companion object {
        const val EXTRA_TASK_ID = "task_id"
        const val EXTRA_TAG = "tag"
    }
}

/** What happened to a row; a handled row stays visible with a short note until the card closes. */
private enum class Outcome { DONE, POSTPONED, SKIPPED, SNOOZED }

@Composable
private fun QuickView(entries: List<Pair<String, String>>, close: () -> Unit, openDetails: (String?) -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val tasks by app.repo.tasks.collectAsState(initial = null)
    val me = app.session.current?.me
    val zone = me?.timezone ?: "Europe/Berlin"
    val today = LocalDate.now().toString()
    val outcome = remember { mutableStateMapOf<String, Outcome>() }
    val rows = entries.mapNotNull { (tag, id) -> tasks?.firstOrNull { it.id == id }?.let { Triple(tag, it, outcome[it.id]) } }
        .filter { (_, task, done) -> done != null || (!task.isDone && task.deletedAt == null) }

    fun after(change: suspend () -> Unit) = scope.launch { change(); app.sync.enqueueOnce() }

    // Nothing left to show (task gone or finished elsewhere), or everything handled: close.
    LaunchedEffect(tasks, rows.size, outcome.size) {
        if (tasks != null && rows.isEmpty()) close()
        if (rows.isNotEmpty() && rows.all { it.third != null }) { delay(900); close() }
    }

    Box(
        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.45f))
            .clickable(remember { MutableInteractionSource() }, indication = null, onClick = close)
            .systemBarsPadding().padding(20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 480.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(cardColor())
                // Taps on the card must not close it.
                .clickable(remember { MutableInteractionSource() }, indication = null) {},
        ) {
            CardWaveHeader(
                if (rows.size == 1) tr("Erinnerung") else tr("Erinnerungen"),
                longDate(LocalDate.now()),
            )
            Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()).padding(vertical = 4.dp)) {
                rows.forEachIndexed { i, (tag, task, done) ->
                    if (i > 0) HorizontalDivider(Modifier.padding(start = 56.dp))
                    QuickRow(
                        task, done, today, zone,
                        onDone = {
                            outcome[task.id] = Outcome.DONE
                            app.notifications.cancel(tag)
                            after { app.repo.setStatus(task, TaskStatus.DONE) }
                        },
                        onPostpone = { target ->
                            outcome[task.id] = if (target == org.familytasks.app.core.PostponeTarget.Skip) Outcome.SKIPPED else Outcome.POSTPONED
                            app.notifications.cancel(tag)
                            after { app.repo.postpone(task, target) }
                        },
                        onSnooze = {
                            outcome[task.id] = Outcome.SNOOZED
                            scope.launch { app.reminders.snooze(tag, task.id) }
                        },
                        onOpen = { openDetails(task.id) },
                    )
                }
            }
            HorizontalDivider()
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), horizontalArrangement = Arrangement.End) {
                val open = rows.filter { it.third == null }
                if (open.isNotEmpty()) TextButton(onClick = {
                    open.forEach { (tag, task, _) -> outcome[task.id] = Outcome.SNOOZED; scope.launch { app.reminders.snooze(tag, task.id) } }
                }) { Text(tr("Schlummern")) }
                TextButton(onClick = { rows.forEach { app.notifications.cancel(it.first) }; close() }) { Text(tr("Verwerfen")) }
            }
        }
    }
}

@Composable
private fun QuickRow(
    task: Task, done: Outcome?, today: String, zone: String,
    onDone: () -> Unit, onPostpone: (org.familytasks.app.core.PostponeTarget) -> Unit, onSnooze: () -> Unit, onOpen: () -> Unit,
) {
    var postponing by remember { mutableStateOf(false) }
    val overdue = task.dueDate != null && task.dueDate < today
    val note = when (done) {
        Outcome.DONE -> tr("Erledigt")
        Outcome.POSTPONED -> tr("Verschoben auf {date}", "date" to describeDue(task.dueDate, null, System.currentTimeMillis(), zone))
        Outcome.SKIPPED -> tr("Übersprungen, nächster Termin: {date}", "date" to describeDue(task.dueDate, null, System.currentTimeMillis(), zone))
        Outcome.SNOOZED -> tr("Erinnert in {n} Std. wieder", "n" to ReminderScheduler.SNOOZE_MIN / 60)
        null -> listOf(if (overdue) tr("Überfällig") else null, describeDue(task.dueDate, task.dueTime, System.currentTimeMillis(), zone).ifEmpty { null }, task.location)
            .filterNotNull().joinToString(" · ")
    }
    Row(Modifier.fillMaxWidth().padding(end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        RoundCheck(done == Outcome.DONE, { if (done == null) onDone() }, tr("Erledigt"), high = task.priority == 3)
        Column(Modifier.weight(1f).clickable(onClick = onOpen).padding(vertical = 12.dp)) {
            Text(
                task.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis,
                textDecoration = if (done == Outcome.DONE) TextDecoration.LineThrough else null,
                color = if (done != null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
            )
            if (note.isNotEmpty()) Text(
                note, style = MaterialTheme.typography.bodyMedium,
                color = when {
                    done != null -> LocalExtraColors.current.success
                    overdue -> LocalExtraColors.current.danger
                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
        }
        if (done == null) {
            Box {
                IconButton(onClick = { postponing = true }) { Icon(Icons.AutoMirrored.Outlined.Redo, tr("Verschieben"), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                PostponeMenu(task, today, postponing, { postponing = false }, onPostpone)
            }
            IconButton(onClick = onSnooze) { Icon(Icons.Outlined.Snooze, tr("In 1 Std. erinnern"), Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        } else {
            Spacer(Modifier.size(8.dp))
        }
    }
}
