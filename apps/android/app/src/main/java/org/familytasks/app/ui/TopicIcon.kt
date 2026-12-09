package org.familytasks.app.ui

// Project symbols (D-166): lucide drawings (LucideIcons.kt) for the keys in core/TopicIcons, the mark shown
// wherever a project appears, and the picker in the project dialog.

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.Topic
import org.familytasks.app.core.TopicIcons
import org.familytasks.wearlink.tr

/** The drawing for a symbol key, the same as in the web app (lucide, D-171). */
fun topicIconVector(key: String?): ImageVector? = LucideIcons.forKey(key)

/** Name of a symbol for screen readers. */
fun topicIconLabel(key: String): String = when (key) {
    "home" -> tr("Zuhause")
    "cart" -> tr("Einkauf")
    "work" -> tr("Arbeit")
    "travel" -> tr("Reisen")
    "garden" -> tr("Garten")
    "school" -> tr("Schule")
    "book" -> tr("Lesen")
    "heart" -> tr("Herz")
    "health" -> tr("Gesundheit")
    "car" -> tr("Auto")
    "tools" -> tr("Werkzeug")
    "gift" -> tr("Geschenk")
    "pet" -> tr("Haustier")
    "baby" -> tr("Kinder")
    "sport" -> tr("Sport")
    "money" -> tr("Finanzen")
    "food" -> tr("Essen")
    "party" -> tr("Feier")
    "music" -> tr("Musik")
    "camera" -> tr("Fotos")
    "computer" -> tr("Computer")
    "cleaning" -> tr("Putzen")
    "sun" -> tr("Sonne")
    "star" -> tr("Stern")
    else -> key
}

/** The project's symbol in its colour, or its colour dot. [size] is the size of the dot; the symbol is a bit larger. */
@Composable
fun TopicMark(topic: Topic, size: Int = 12) {
    val vector = topicIconVector(topic.icon)
    if (vector == null) ColorDot(topic.color ?: colorForId(topic.id), size)
    else Icon(vector, null, Modifier.size((size + 6).dp), tint = topicColor(topic) ?: MaterialTheme.colorScheme.primary)
}

/** Grid of symbols, the first entry "none" (only the dot). */
@Composable
fun TopicIconPicker(selected: String?, color: Color, onSelect: (String?) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        (listOf<String?>(null) + TopicIcons.KEYS).forEach { key ->
            val active = key == selected
            Box(
                Modifier.size(40.dp)
                    .background(if (active) color else Color.Transparent, CircleShape)
                    .border(1.dp, if (active) color else MaterialTheme.colorScheme.outlineVariant, CircleShape)
                    .clickable(role = Role.RadioButton) { onSelect(key) }
                    .semantics { contentDescription = key?.let(::topicIconLabel) ?: tr("Kein Symbol"); this.selected = active },
                contentAlignment = Alignment.Center,
            ) {
                val tint = if (active) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
                val vector = topicIconVector(key)
                if (vector != null) Icon(vector, null, Modifier.size(22.dp), tint = tint)
                else Box(Modifier.size(12.dp).background(if (active) Color.White else color, CircleShape))
            }
        }
    }
}
