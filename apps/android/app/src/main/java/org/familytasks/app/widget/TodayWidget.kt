package org.familytasks.app.widget

// Home screen widget "Heute" (D-122): what is overdue and due today for me, in the colours of the
// chosen scheme. A tap on the circle ticks a task off, a tap on the title opens it, the plus opens
// the quick entry, the microphone "Aufgabe sprechen" (D-128). Nothing left: the dozing manta (D-135). The widget is redrawn whenever tasks or the colour scheme change (MantadoApp).

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.CheckBox
import androidx.glance.appwidget.CheckboxDefaults
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.time.LocalDate
import org.familytasks.app.MainActivity
import org.familytasks.app.MantadoApp
import org.familytasks.app.R
import org.familytasks.app.VoiceActivity
import org.familytasks.app.core.StartScope
import org.familytasks.app.core.Task
import org.familytasks.app.core.TaskStatus
import org.familytasks.app.core.buildStartView
import org.familytasks.app.ui.ColorTheme
import org.familytasks.app.ui.Manta
import org.familytasks.app.ui.MantaVariant
import org.familytasks.app.ui.Themes
import org.familytasks.app.ui.longDate
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.tr

/** At most this many rows; more would only scroll inside a small widget. */
private const val MAX_ROWS = 30

/** Open tasks for the widget: overdue first, then today, like the "Heute" page under "Meine". */
fun widgetTasks(tasks: List<Task>, today: String, me: String): Pair<List<Task>, Set<String>> {
    val view = buildStartView(tasks, today, me, StartScope.MINE)
    val rows = (view.overdue + view.today.filter { !it.isDone }).take(MAX_ROWS)
    return rows to view.overdue.map { it.id }.toSet()
}

class TodayWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as MantadoApp
        // A new session reads the current mode; a running one follows the switch (systemDark).
        app.systemDark.value = org.familytasks.app.isNight(context.resources.configuration)
        val initialTasks = app.repo.allTasks()
        provideContent {
            // Read live: a session stays open for a while and must show changes made meanwhile.
            val tasks by app.repo.tasks.collectAsState(initialTasks)
            val session by app.session.state.collectAsState()
            val choice by app.appearance.theme.collectAsState()
            val mantaId by app.appearance.manta.collectAsState()
            val night by app.systemDark.collectAsState()
            val lang by app.lang.collectAsState()
            val today = LocalDate.now()
            val me = session?.me?.id
            val (rows, overdue) = if (me == null) emptyList<Task>() to emptySet() else widgetTasks(tasks, today.toString(), me)
            // tr() is no state: a new language rebuilds everything instead of skipping unchanged parts.
            key(lang) { Content(Themes.resolve(choice, night), Manta.variant(mantaId), longDate(today), rows, overdue, signedIn = me != null, context, lang) }
        }
    }

    companion object {
        /** Redraws every placed widget; cheap when there is none. */
        suspend fun refresh(context: Context) = runCatching { TodayWidget().updateAll(context) }
    }
}

class TodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = TodayWidget()
}

/** The circle of a row: ticks the task off. */
class TickOff : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val app = context.applicationContext as MantadoApp
        val id = parameters[TASK_ID] ?: return
        app.repo.task(id)?.takeIf { !it.isDone }?.let { app.repo.setStatus(it, TaskStatus.DONE) }
        app.sync.enqueueOnce()
    }

    companion object {
        val TASK_ID = ActionParameters.Key<String>("task_id")
    }
}

private fun color(c: Color) = ColorProvider(c)

@Composable
private fun Content(t: ColorTheme, manta: MantaVariant, date: String, rows: List<Task>, overdue: Set<String>, signedIn: Boolean, context: Context, lang: Lang) {
    val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    Column(GlanceModifier.fillMaxSize().cornerRadius(20.dp).background(color(t["bg"]))) {
        // Header in the scheme's header colour, like the app.
        Row(
            GlanceModifier.fillMaxWidth().background(color(t["header-bg"])).padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp)
                .clickable(actionStartActivity(MainActivity.todayIntent(context).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(GlanceModifier.defaultWeight()) {
                Text(tr("Heute"), style = TextStyle(color = color(t["header-title"]), fontSize = 18.sp, fontWeight = FontWeight.Bold))
                Text(date, style = TextStyle(color = color(t["header-subtitle"]), fontSize = 12.sp))
            }
            // Speak a task straight into the inbox (D-128).
            if (signedIn) Box(
                GlanceModifier.size(40.dp).cornerRadius(20.dp).background(color(t["header-title"].copy(alpha = 0.15f)))
                    .clickable(actionStartActivity(VoiceActivity.intent(context))),
                contentAlignment = Alignment.Center,
            ) {
                Image(ImageProvider(R.drawable.ic_widget_mic), tr("Aufgabe sprechen"), GlanceModifier.size(22.dp), colorFilter = ColorFilter.tint(color(t["header-title"])))
            }
            if (signedIn) Spacer(GlanceModifier.width(8.dp))
            if (signedIn) Box(
                GlanceModifier.size(40.dp).cornerRadius(20.dp).background(color(t["header-title"].copy(alpha = 0.15f)))
                    .clickable(actionStartActivity(MainActivity.newTaskIntent(context).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))),
                contentAlignment = Alignment.Center,
            ) {
                Text("+", style = TextStyle(color = color(t["header-title"]), fontSize = 24.sp, fontWeight = FontWeight.Bold))
            }
        }
        when {
            !signedIn -> Hint(t, tr("In Mantado anmelden"), GlanceModifier.clickable(actionStartActivity(open)))
            // Nothing left: the manta dozes, as under the empty list in the app (D-135).
            rows.isEmpty() -> Column(
                GlanceModifier.fillMaxSize().padding(8.dp).clickable(actionStartActivity(open)),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MantaImage(context, t, manta, androidx.compose.ui.unit.DpSize(96.dp, 60.dp))
                Text(tr("Nichts mehr für heute."), style = TextStyle(color = color(t["text-muted"]), fontSize = 14.sp))
            }
            else -> LazyColumn(GlanceModifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 6.dp)) {
                // The language in the id: the launcher keeps rows whose id it knows, with their old text.
                items(rows, itemId = { "${it.id}/$lang".hashCode().toLong() }) { task -> TaskRow(t, task, task.id in overdue, context) }
            }
        }
    }
}

@Composable
private fun Hint(t: ColorTheme, text: String, modifier: GlanceModifier) {
    Box(modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
        Text(text, style = TextStyle(color = color(t["text-muted"]), fontSize = 14.sp))
    }
}

@Composable
private fun TaskRow(t: ColorTheme, task: Task, overdue: Boolean, context: Context) {
    Column {
        Row(
            GlanceModifier.fillMaxWidth().cornerRadius(12.dp).background(color(t["surface"])).padding(end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CheckBox(
                checked = false,
                onCheckedChange = actionRunCallback<TickOff>(actionParametersOf(TickOff.TASK_ID to task.id)),
                colors = CheckboxDefaults.colors(checkedColor = color(t["primary"]), uncheckedColor = color(if (task.priority == 3) t["danger"] else t["text-muted"])),
            )
            Column(
                GlanceModifier.defaultWeight().padding(vertical = 8.dp)
                    .clickable(actionStartActivity(Intent(context, MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        .setData(android.net.Uri.parse("mantado://task/${task.id}"))
                        .putExtra(MainActivity.EXTRA_TASK_ID, task.id))),
            ) {
                Text(task.title, style = TextStyle(color = color(t["text"]), fontSize = 14.sp), maxLines = 2)
                val due = listOfNotNull(if (overdue) tr("Überfällig") else null, task.dueTime?.take(5)).joinToString(" · ")
                if (due.isNotEmpty()) Text(due, style = TextStyle(color = color(if (overdue) t["danger"] else t["text-muted"]), fontSize = 12.sp))
            }
        }
        Spacer(GlanceModifier.height(4.dp))
    }
}
