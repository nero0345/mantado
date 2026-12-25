package org.familytasks.app.widget

// Which shopping list a widget shows (D-213): opened by the launcher when the widget is placed or
// reconfigured, and by a tap on a widget without a list.

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.familytasks.app.app
import org.familytasks.app.core.Topic
import org.familytasks.app.ui.AppLockGate
import org.familytasks.app.ui.MantadoTheme
import org.familytasks.app.ui.TopicMark
import org.familytasks.app.ui.withAppLanguage
import org.familytasks.wearlink.tr

class ShoppingWidgetConfigActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val widgetId = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        // Leaving without a choice: the launcher does not place the widget.
        setResult(Activity.RESULT_CANCELED, result(widgetId))
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return finish()
        setContent {
            val topics by app.repo.topics.collectAsState(initial = null)
            MantadoTheme { AppLockGate { topics?.let { Choice(shoppingLists(it), ::finish) { topic -> choose(widgetId, topic) } } } }
        }
    }

    override fun onStart() {
        app.lock.onStart()
        super.onStart()
    }

    override fun onStop() {
        super.onStop()
        app.lock.onStop()
    }

    private fun choose(widgetId: Int, topic: Topic) {
        ShoppingWidgetChoice.set(this, widgetId, topic.id)
        val app = app
        app.scope.launch { ShoppingWidget.refresh(app) }
        setResult(Activity.RESULT_OK, result(widgetId))
        finish()
    }

    private fun result(widgetId: Int) = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)

    companion object {
        /** One intent per widget: the data keeps them apart. */
        fun intent(context: Context, widgetId: Int): Intent =
            Intent(context, ShoppingWidgetConfigActivity::class.java)
                .setData(android.net.Uri.parse("mantado://widget/$widgetId"))
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}

@Composable
private fun Choice(lists: List<Topic>, close: () -> Unit, choose: (Topic) -> Unit) {
    AlertDialog(
        onDismissRequest = close,
        title = { Text(tr("Welche Liste zeigt das Widget?")) },
        text = {
            if (lists.isEmpty()) Text(tr("Es gibt noch keine Einkaufsliste. Schalte in einem Projekt „Als Einkaufsliste anzeigen“ ein."))
            else Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                lists.forEach { topic ->
                    ListItem(
                        leadingContent = { TopicMark(topic, 14) },
                        headlineContent = { Text(topic.name) },
                        colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                        modifier = Modifier.fillMaxWidth().clickable { choose(topic) },
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = close) { Text(tr("Abbrechen")) } },
    )
}
