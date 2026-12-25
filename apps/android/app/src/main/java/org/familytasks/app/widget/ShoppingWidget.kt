package org.familytasks.app.widget

// Home screen widget with one shopping list (D-213): a tap on an item ticks it off, the plus opens
// the list with the cursor in the field, the title opens the list. The list is picked when the
// widget is placed (ShoppingWidgetConfigActivity) and can be changed with a long press.

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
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
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import org.familytasks.app.MainActivity
import org.familytasks.app.MantadoApp
import org.familytasks.app.R
import org.familytasks.app.core.Shopping
import org.familytasks.app.core.Task
import org.familytasks.app.core.Topic
import org.familytasks.app.core.buildTopicList
import org.familytasks.app.ui.ColorTheme
import org.familytasks.app.ui.Themes
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.tr

/** At most this many items; a longer list is read in the app. */
private const val MAX_ITEMS = 60

/** The lists a widget can show, in their order. */
fun shoppingLists(topics: List<Topic>): List<Topic> =
    topics.filter { it.shopping && !it.archived && it.deletedAt == null }.sortedBy { it.sortKey }

/** The list of a widget: the chosen one; without a choice the only one there is. */
fun widgetList(topics: List<Topic>, chosen: String?): Topic? {
    val lists = shoppingLists(topics)
    return if (chosen == null) lists.singleOrNull() else lists.firstOrNull { it.id == chosen }
}

/** Open items in the order of the app: by department in store order, or as they were added. */
fun widgetItems(tasks: List<Task>, topic: Topic): List<Task> {
    val open = buildTopicList(tasks, topic.id).open
    val sorted = if (topic.shoppingSorted) Shopping.group(open, topic.shoppingSections) { it.title }.flatMap { it.items } else open
    return sorted.take(MAX_ITEMS)
}

/** Which list each placed widget shows; on this device only. */
object ShoppingWidgetChoice {
    /** Raised on every change, so a running widget session reads the choice again. */
    val changes = MutableStateFlow(0)

    private fun prefs(context: Context) = context.getSharedPreferences("shopping_widgets", Context.MODE_PRIVATE)

    fun of(context: Context, widgetId: Int): String? = prefs(context).getString("$widgetId", null)

    fun set(context: Context, widgetId: Int, topicId: String) {
        prefs(context).edit().putString("$widgetId", topicId).apply()
        changes.update { it + 1 }
    }

    fun remove(context: Context, widgetIds: IntArray) =
        prefs(context).edit().apply { widgetIds.forEach { remove("$it") } }.apply()
}

class ShoppingWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as MantadoApp
        app.systemDark.value = org.familytasks.app.isNight(context.resources.configuration)
        val widgetId = GlanceAppWidgetManager(context).getAppWidgetId(id)
        val initialTasks = app.repo.allActiveTasks()
        val initialTopics = app.repo.allTopics()
        provideContent {
            // Read live: a session stays open for a while and must show changes made meanwhile.
            val tasks by app.repo.activeTasks.collectAsState(initialTasks)
            val topics by app.repo.topics.collectAsState(initialTopics)
            val changes by ShoppingWidgetChoice.changes.collectAsState()
            val session by app.session.state.collectAsState()
            val choice by app.appearance.theme.collectAsState()
            val night by app.systemDark.collectAsState()
            val lang by app.lang.collectAsState()
            val chosen = androidx.compose.runtime.remember(changes) { ShoppingWidgetChoice.of(context, widgetId) }
            val topic = if (session == null) null else widgetList(topics, chosen)
            // tr() is no state: a new language rebuilds everything instead of skipping unchanged parts.
            key(lang) {
                Content(context, Themes.resolve(choice, night), widgetId, topic, topic?.let { widgetItems(tasks, it) }.orEmpty(), session != null, lang)
            }
        }
    }

    companion object {
        /** Redraws every placed widget; cheap when there is none. */
        suspend fun refresh(context: Context) = runCatching { ShoppingWidget().updateAll(context) }
    }
}

class ShoppingWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = ShoppingWidget()

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        ShoppingWidgetChoice.remove(context, appWidgetIds)
    }
}

private fun color(c: Color) = ColorProvider(c)

@Composable
private fun Content(context: Context, t: ColorTheme, widgetId: Int, topic: Topic?, items: List<Task>, signedIn: Boolean, lang: Lang) {
    val open = when {
        topic != null -> MainActivity.topicIntent(context, topic.id)
        signedIn -> ShoppingWidgetConfigActivity.intent(context, widgetId)
        else -> MainActivity.todayIntent(context).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    Column(GlanceModifier.fillMaxSize().cornerRadius(20.dp).background(color(t["bg"]))) {
        Row(
            GlanceModifier.fillMaxWidth().background(color(t["header-bg"])).padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)
                .clickable(actionStartActivity(open)),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                topic?.name ?: tr("Einkaufsliste"), GlanceModifier.defaultWeight(), maxLines = 1,
                style = TextStyle(color = color(t["header-title"]), fontSize = 18.sp, fontWeight = FontWeight.Bold),
            )
            if (topic != null) Box(
                GlanceModifier.size(40.dp).cornerRadius(20.dp).background(color(t["header-title"].copy(alpha = 0.15f)))
                    .clickable(actionStartActivity(MainActivity.topicIntent(context, topic.id, add = true))),
                contentAlignment = Alignment.Center,
            ) {
                Text("+", style = TextStyle(color = color(t["header-title"]), fontSize = 24.sp, fontWeight = FontWeight.Bold))
            }
        }
        val hint = when {
            !signedIn -> tr("In Mantado anmelden")
            topic == null -> tr("Tippen und eine Einkaufsliste wählen")
            items.isEmpty() -> tr("Nichts mehr auf der Liste.")
            else -> null
        }
        if (hint != null) Box(GlanceModifier.fillMaxSize().padding(16.dp).clickable(actionStartActivity(open)), contentAlignment = Alignment.Center) {
            Text(hint, style = TextStyle(color = color(t["text-muted"]), fontSize = 14.sp))
        } else LazyColumn(GlanceModifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 6.dp)) {
            // The language in the id: the launcher keeps rows whose id it knows, with their old text.
            items(items, itemId = { "${it.id}/$lang".hashCode().toLong() }) { item -> ItemRow(context, t, item) }
        }
    }
}

/** The whole row ticks off, as in the list itself; an activity start like in "Heute" (D-181). */
@Composable
private fun ItemRow(context: Context, t: ColorTheme, item: Task) {
    Column {
        Row(
            GlanceModifier.fillMaxWidth().cornerRadius(12.dp).background(color(t["surface"])).padding(end = 12.dp)
                .clickable(actionStartActivity(TickOffActivity.intent(context, item.id))),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(GlanceModifier.size(48.dp), contentAlignment = Alignment.Center) {
                Image(ImageProvider(R.drawable.ic_widget_circle), tr("Abhaken"), GlanceModifier.size(24.dp), colorFilter = ColorFilter.tint(color(t["text-muted"])))
            }
            Text(item.title, GlanceModifier.defaultWeight(), style = TextStyle(color = color(t["text"]), fontSize = 16.sp), maxLines = 2)
        }
        Spacer(GlanceModifier.height(4.dp))
    }
}
