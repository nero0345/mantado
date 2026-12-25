package org.familytasks.app.ui

// The week in review (D-219). Computed on the phone from the local tasks; nothing is sent anywhere.

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import org.familytasks.app.core.Me
import org.familytasks.app.core.Task
import org.familytasks.app.core.addDays
import org.familytasks.app.core.describeDay
import org.familytasks.app.core.subtaskStats
import org.familytasks.app.core.weekReview
import org.familytasks.app.core.weekStart
import org.familytasks.wearlink.tr

@Composable
fun ReviewScreen(vm: AppViewModel, data: AppData, me: Me, openTask: (String) -> Unit) {
    val local = vm.app.session.current?.isLocal == true
    val thisWeek = weekStart(data.today)
    var mine by rememberSaveable { mutableStateOf(true) }
    var start by rememberSaveable { mutableStateOf(thisWeek) }
    var showDone by rememberSaveable { mutableStateOf(false) }
    val review = remember(data.tasks, data.topics, mine, start, data.today, me) { weekReview(data.tasks, data.topics, me.id, mine, start, data.today, me.timezone) }
    val stats = remember(data.tasks) { subtaskStats(data.tasks) }

    fun LazyListScope.rows(prefix: String, tasks: List<Task>) =
        itemsIndexed(tasks, key = { _, t -> "$prefix-${t.id}" }) { i, t -> TaskItem(t, vm, data, me.id, stats, showDate = true, openTask, index = i, count = tasks.size) }

    LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 48.dp)) {
        item { TopSpacer() }
        item(key = "week") {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { start = addDays(start, -7) }) { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, tr("Woche davor")) }
                Text(
                    when (start) {
                        thisWeek -> tr("Diese Woche")
                        addDays(thisWeek, -7) -> tr("Letzte Woche")
                        else -> tr("{from} bis {to}", "from" to describeDay(start, data.today), "to" to describeDay(review.end, data.today))
                    },
                    Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center,
                )
                IconButton(onClick = { start = addDays(start, 7) }, enabled = start < thisWeek) { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, tr("Woche danach")) }
            }
        }
        if (!local) item(key = "scope") { Segmented(listOf(true to tr("Meine"), false to tr("Alle")), mine, { mine = it }, Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) }
        item(key = "card") {
            CardGroup {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Text("${review.done.size}", style = MaterialTheme.typography.displaySmall, color = MaterialTheme.colorScheme.primary)
                        Text(tr("erledigt"))
                        Text(tr("In der Woche davor: {n}", "n" to review.before), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    DayBars(review.days, start)
                }
            }
        }
        item(key = "h-left") { SectionHeader(tr("Liegen geblieben"), review.left.size) }
        if (review.left.isEmpty()) item(key = "e-left") { EmptyHint(tr("Nichts liegen geblieben.")) }
        rows("left", review.left)
        if (review.postponed.isNotEmpty()) {
            item(key = "h-postponed") {
                Column {
                    SectionHeader(tr("Oft verschoben"), review.postponed.size)
                    Text(tr("dreimal oder öfter"), Modifier.padding(start = 16.dp, bottom = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            rows("postponed", review.postponed)
        }
        if (review.done.isNotEmpty()) {
            item(key = "h-done") {
                Row(Modifier.fillMaxWidth().clickable { showDone = !showDone }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${tr("Erledigt")} (${review.done.size})", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    Icon(if (showDone) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                }
            }
            if (showDone) rows("done", review.done)
        }
    }
}

/** How many tasks were done on each day of the week. */
@Composable
private fun DayBars(days: List<Int>, start: String) {
    val most = days.max().coerceAtLeast(1)
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom) {
        days.forEachIndexed { i, count ->
            val date = LocalDate.parse(addDays(start, i))
            val description = "${longDate(date)}: $count"
            Column(Modifier.width(22.dp).clearAndSetSemantics { contentDescription = description }, horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (count > 0) "$count" else "", style = MaterialTheme.typography.labelSmall)
                Box(
                    Modifier.width(16.dp).height((3 + 56 * count / most).dp).clip(RoundedCornerShape(3.dp))
                        .background(if (count > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant),
                )
                Text(date.format(datePattern("EE", "EE")).take(2), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
