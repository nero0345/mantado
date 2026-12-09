package org.familytasks.app.ui

// "Wusstest du?" (D-180): a card on the start page with one tip at a time, from the section "tips"
// of help.json. Each device shows a tip once; a tip for a new feature shows up after the update.
// All of them stay in the help under "Tipps".

import android.content.SharedPreferences
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.tr

data class Tip(val id: String, val title: String, val body: String, val more: String?)

object Tips {
    const val SECTION = "tips"

    /** Preference in "ui": the ids of the tips this device has shown. */
    const val SEEN = "tips_seen"

    /** What the introduction already shows (D-179): seen once it was opened, so it does not come twice. */
    val IN_INTRO = setOf("tip-quick-add", "tip-swipe", "tip-select-android", "tip-app-icon", "tip-share", "tip-watch-comma")

    fun unseen(tips: List<Tip>, seen: Set<String>): List<Tip> = tips.filter { it.id !in seen }

    fun seen(prefs: SharedPreferences): Set<String> = prefs.getStringSet(SEEN, null).orEmpty().toSet()

    fun markSeen(prefs: SharedPreferences, ids: Collection<String>) {
        if (ids.isEmpty()) return
        prefs.edit().putStringSet(SEEN, seen(prefs) + ids).apply()
    }
}

/** The card above "Heute"; nothing once every tip was seen. */
@Composable
fun TipCard(prefs: SharedPreferences, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val openHelp = LocalOpenHelp.current
    val all = remember(I18n.lang) { Help.tips() }
    var seen by remember { mutableStateOf(Tips.seen(prefs)) }
    val unseen = Tips.unseen(all, seen)
    // How many there were when the card appeared, for "2 von 5".
    val total = remember(all) { unseen.size }
    val tip = unseen.firstOrNull() ?: return
    val position = (total - unseen.size + 1).coerceAtLeast(1)
    val last = unseen.size == 1
    fun done(ids: Collection<String>) {
        Tips.markSeen(prefs, ids)
        seen = seen + ids
        if (Tips.unseen(all, seen).isEmpty()) Toast.makeText(context, tr("Alle Tipps stehen in der Hilfe unter „Tipps“."), Toast.LENGTH_LONG).show()
    }
    Surface(
        modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
    ) {
        Column(Modifier.padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Lightbulb, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(8.dp))
                Text(tr("Wusstest du?"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                if (total > 1) {
                    Spacer(Modifier.width(8.dp))
                    Text(tr("{n} von {total}", "n" to position, "total" to total), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { done(unseen.map { it.id }) }) {
                    Icon(Icons.Outlined.Close, tr("Tipps ausblenden"), Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Text(tip.title, Modifier.padding(end = 12.dp), style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.size(2.dp))
            Text(tip.body, Modifier.padding(end = 12.dp), style = MaterialTheme.typography.bodyMedium)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                val more = tip.more
                if (more != null && openHelp != null) TextButton(onClick = { openHelp(more) }) { Text(tr("Mehr dazu")) }
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { done(listOf(tip.id)) }) { Text(if (last) tr("Fertig") else tr("Nächster Tipp")) }
            }
        }
    }
}
