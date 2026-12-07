package org.familytasks.app.ui

// Choice of the colour scheme (D-118): "like the system" and one small preview per scheme, the
// same as in the web client's settings.

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.familytasks.app.app
import org.familytasks.wearlink.tr

@Composable
fun ThemePicker(modifier: Modifier = Modifier) {
    val app = LocalContext.current.app
    val chosen by app.appearance.theme.collectAsState()
    FlowRow(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ThemeTile(Themes.SYSTEM, tr("Wie System"), chosen) {
            preview(Themes.byId("light")!!)
            // The dark half on a slant, like the web tile.
            val half = Path().apply {
                moveTo(size.width * 0.6f, 0f); lineTo(size.width, 0f); lineTo(size.width, size.height); lineTo(size.width * 0.4f, size.height); close()
            }
            clipPath(half) { preview(Themes.byId("dark")!!) }
        }
        for (theme in Themes.all) ThemeTile(theme.id, tr(theme.name), chosen) { preview(theme) }
    }
}

@Composable
private fun ThemeTile(value: String, label: String, chosen: String, draw: DrawScope.() -> Unit) {
    val app = LocalContext.current.app
    val active = value == chosen
    val shape = RoundedCornerShape(10.dp)
    val primary = MaterialTheme.colorScheme.primary
    val outline = MaterialTheme.colorScheme.outlineVariant
    Column(
        Modifier.width(92.dp).clip(shape)
            .border(if (active) 2.dp else 1.dp, if (active) primary else outline, shape)
            .clickable { app.appearance.setTheme(value) }
            .semantics { role = Role.RadioButton; selected = active; contentDescription = label }
            .padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Canvas(Modifier.size(80.dp, 56.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, outline, RoundedCornerShape(6.dp)), onDraw = draw)
        Text(
            label, Modifier.padding(top = 4.dp), style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, maxLines = 1,
            color = if (active) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** A tiny page in the scheme's colours: header with wave, a card with a ticked and an open task. */
private fun DrawScope.preview(t: ColorTheme) {
    val u = size.width / 80f
    fun r(x: Float, y: Float, w: Float, h: Float, color: androidx.compose.ui.graphics.Color, radius: Float = 0f) =
        drawRoundRect(color, Offset(x * u, y * u), Size(w * u, h * u), CornerRadius(radius * u))
    r(0f, 0f, 80f, 56f, t["bg"])
    val header = Path().apply {
        moveTo(0f, 0f); lineTo(80 * u, 0f); lineTo(80 * u, 15 * u)
        cubicTo(62 * u, 20 * u, 46 * u, 13 * u, 30 * u, 17 * u)
        cubicTo(14 * u, 21 * u, 8 * u, 19 * u, 0f, 16 * u)
        close()
    }
    drawPath(header, t["header-bg"])
    r(7f, 5f, 26f, 4f, t["header-title"], 2f)
    r(7f, 24f, 66f, 24f, t["surface"], 4f)
    drawCircle(t["primary"], 3.2f * u, Offset(15 * u, 32 * u))
    r(22f, 30.5f, 40f, 3f, t["text"], 1.5f)
    drawCircle(t["text-muted"], 3f * u, Offset(15 * u, 41 * u), style = Stroke(1.2f * u))
    r(22f, 39.5f, 30f, 3f, t["text-muted"], 1.5f)
}
