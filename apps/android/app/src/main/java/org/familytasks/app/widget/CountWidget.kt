package org.familytasks.app.widget

// Small home screen widget "Offene Aufgaben" (D-135, look D-136). It wears the blue header of the
// app with its waves: a ring fills with what is done today, the number of open tasks sits inside,
// next to it "2 von 5 geschafft" and, if needed, a red "1 überfällig". When all is done the ring
// closes and the manta (D-117) glides through it. A tap opens "Heute". Redrawn together with the
// "Heute" widget.

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.time.LocalDate
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.sin
import org.familytasks.app.MainActivity
import org.familytasks.app.MantadoApp
import org.familytasks.app.core.StartScope
import org.familytasks.app.core.Task
import org.familytasks.app.core.buildStartView
import org.familytasks.app.ui.ColorTheme
import org.familytasks.app.ui.Manta
import org.familytasks.app.ui.MantaLook
import org.familytasks.app.ui.MantaVariant
import org.familytasks.app.ui.Themes
import org.familytasks.app.ui.drawManta
import org.familytasks.wearlink.tr

/**
 * What the small widget shows: my open tasks of today (overdue included), how many of them are
 * overdue, and how many of today's are done already.
 */
data class WidgetCount(val open: Int, val overdue: Int, val done: Int = 0) {
    val total get() = open + done
    /** Share of the ring that is filled; an empty day counts as done. */
    val progress get() = if (total == 0) 1f else done.toFloat() / total
}

fun widgetCount(tasks: List<Task>, today: String, me: String): WidgetCount {
    val view = buildStartView(tasks, today, me, StartScope.MINE)
    return WidgetCount(
        open = view.overdue.size + view.today.count { !it.isDone },
        overdue = view.overdue.size,
        done = view.today.count { it.isDone },
    )
}

private fun picture(widthPx: Int, heightPx: Int, density: Float, draw: DrawScope.() -> Unit): Bitmap {
    val image = ImageBitmap(widthPx.coerceAtLeast(1), heightPx.coerceAtLeast(1))
    CanvasDrawScope().draw(Density(density), LayoutDirection.Ltr, androidx.compose.ui.graphics.Canvas(image), Size(widthPx.toFloat(), heightPx.toFloat()), draw)
    return image.asAndroidBitmap()
}

/**
 * The dozing manta as a picture, because a widget cannot draw by itself: the same drawing as under
 * the empty list in the app (D-117), wings slightly folded, with three small "z" above the head.
 */
fun mantaPicture(variant: MantaVariant, theme: ColorTheme, widthPx: Int, heightPx: Int, density: Float): Bitmap =
    picture(widthPx, heightPx, density) {
        // Room for the "z" at the top right.
        val mantaWidth = min(size.width * 0.8f, size.height * 0.95f * Manta.aspect)
        val center = Offset(size.width * 0.46f, size.height * 0.54f)
        drawManta(
            variant, center, mantaWidth, angle = -3f,
            spread = Manta.wingSpread(0.6f, Manta.DOZE_FLAP_SECONDS, 0.18f),
            phase = Manta.tailPhase(0.6f, Manta.DOZE_FLAP_SECONDS),
            look = MantaLook(theme["primary"]), rim = if (theme.dark) theme["accent"] else null,
            rimWidth = 2.6f, rimAlpha = 0.9f,
        )
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT_BOLD }
        val sizes = List(3) { mantaWidth * (0.13f + 0.04f * it) }
        val head = Offset(center.x + mantaWidth * 0.3f, center.y - mantaWidth / Manta.aspect * 0.25f)
        // Lower all three if the top one would stick out of the picture.
        val topOfLast = head.y - mantaWidth * 0.2f - sizes[2] * 0.75f
        val shift = if (topOfLast < 2f) 2f - topOfLast else 0f
        for (i in 0..2) {
            paint.color = theme["text-muted"].copy(alpha = 0.9f - 0.25f * i).toArgb()
            paint.textSize = sizes[i]
            drawContext.canvas.nativeCanvas.drawText("z", head.x + mantaWidth * 0.11f * i, head.y + shift - mantaWidth * 0.1f * i, paint)
        }
    }

/** Two soft waves along the bottom, like the edge of the app's header (D-106). */
fun wavesPicture(theme: ColorTheme, widthPx: Int, heightPx: Int, density: Float): Bitmap =
    picture(widthPx, heightPx, density) {
        fun wave(base: Float, amplitude: Float, wavelength: Float, shift: Float): Path = Path().apply {
            moveTo(0f, size.height)
            var x = 0f
            while (x <= size.width + 4f) {
                lineTo(x, base + amplitude * sin(2 * PI.toFloat() * (x / wavelength + shift)))
                x += 4f
            }
            lineTo(size.width, size.height)
            close()
        }
        val wavelength = size.width * 0.9f
        val ink = theme["header-title"]
        drawPath(wave(size.height * 0.64f, size.height * 0.05f, wavelength, 0.1f), ink.copy(alpha = 0.035f))
        val front = wave(size.height * 0.8f, size.height * 0.05f, wavelength * 1.3f, 0.55f)
        drawPath(front, ink.copy(alpha = 0.045f))
        drawPath(front, theme["header-line"].copy(alpha = 0.45f), style = Stroke(1f * density))
    }

/** The ring: a faint track, the done part as an arc from the top; closed and with the manta when all is done. */
fun ringPicture(count: WidgetCount, theme: ColorTheme, variant: MantaVariant, sizePx: Int, density: Float): Bitmap =
    picture(sizePx, sizePx, density) {
        val strokeWidth = size.width * 0.085f
        val inset = strokeWidth / 2 + 1f
        val arcSize = Size(size.width - 2 * inset, size.height - 2 * inset)
        val topLeft = Offset(inset, inset)
        drawArc(theme["header-title"].copy(alpha = 0.16f), 0f, 360f, false, topLeft, arcSize, style = Stroke(strokeWidth))
        val sweep = 360f * count.progress
        if (sweep > 0f) drawArc(theme["header-line"].copy(alpha = 1f), -90f, sweep, false, topLeft, arcSize, style = Stroke(strokeWidth, cap = StrokeCap.Round))
        if (count.open == 0) {
            // Gliding up out of the ring, a little bigger than its inside.
            val width = size.width * 0.74f
            drawManta(
                variant, Offset(size.width * 0.5f, size.height * 0.52f), width, angle = -18f,
                spread = Manta.wingSpread(0.9f), phase = Manta.tailPhase(0.9f),
                look = MantaLook(theme["header-subtitle"], darkHeader = theme.dark),
                rim = theme["header-line"], rimWidth = 2.2f, rimAlpha = 0.7f,
            )
        }
    }

class CountWidget : GlanceAppWidget() {
    // Exact: the layout follows the size the user drags the widget to.
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as MantadoApp
        // A new session reads the current mode; a running one follows the switch (systemDark).
        app.systemDark.value = org.familytasks.app.isNight(context.resources.configuration)
        val initialTasks = app.repo.allTasks()
        provideContent {
            val tasks by app.repo.tasks.collectAsState(initialTasks)
            val session by app.session.state.collectAsState()
            val choice by app.appearance.theme.collectAsState()
            val mantaId by app.appearance.manta.collectAsState()
            val night by app.systemDark.collectAsState()
            val lang by app.lang.collectAsState()
            val me = session?.me?.id
            val count = me?.let { widgetCount(tasks, LocalDate.now().toString(), it) }
            // tr() is no state: a new language rebuilds everything instead of skipping unchanged parts.
            key(lang) { CountContent(context, Themes.resolve(choice, night), Manta.variant(mantaId), count) }
        }
    }

    companion object {
        suspend fun refresh(context: Context) = runCatching { CountWidget().updateAll(context) }
    }
}

class CountWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = CountWidget()
}

private fun color(c: Color) = ColorProvider(c)

private fun px(dp: Dp, density: Float) = (dp.value * density).toInt()

@Composable
private fun CountContent(context: Context, t: ColorTheme, variant: MantaVariant, count: WidgetCount?) {
    val size = LocalSize.current
    val density = context.resources.displayMetrics.density
    val open = MainActivity.todayIntent(context).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val waves = remember(t.id, size) { wavesPicture(t, px(size.width, density), px(size.height, density), density) }
    Box(
        GlanceModifier.fillMaxSize().cornerRadius(22.dp).background(color(t["header-bg"])).clickable(actionStartActivity(open)),
        contentAlignment = Alignment.Center,
    ) {
        Image(ImageProvider(waves), null, GlanceModifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
        if (count == null) {
            Text(tr("In Mantado anmelden"), GlanceModifier.padding(10.dp), style = TextStyle(color = color(t["header-title"]), fontSize = 13.sp, textAlign = TextAlign.Center))
            return@Box
        }
        val compact = size.width < 120.dp || size.height < 64.dp
        val wide = size.width >= size.height * 1.45f
        when {
            compact -> Ring(context, t, variant, count, min(size.width.value, size.height.value).dp - 18.dp, density)
            wide -> Row(GlanceModifier.fillMaxSize().padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Ring(context, t, variant, count, (size.height * 0.66f).coerceAtMost(size.width * 0.34f), density)
                Spacer(GlanceModifier.width(10.dp))
                Lines(t, count, TextAlign.Start)
            }
            else -> Column(GlanceModifier.fillMaxSize().padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalAlignment = Alignment.CenterVertically) {
                Ring(context, t, variant, count, (size.height * 0.52f).coerceAtMost(size.width - 40.dp), density)
                Spacer(GlanceModifier.height(8.dp))
                Lines(t, count, TextAlign.Center)
            }
        }
    }
}

@Composable
private fun Ring(context: Context, t: ColorTheme, variant: MantaVariant, count: WidgetCount, ring: Dp, density: Float) {
    val side = ring.coerceAtLeast(36.dp)
    val bitmap = remember(t.id, variant.id, count, side) { ringPicture(count, t, variant, px(side, density), density) }
    val description = if (count.open == 0) tr("Alles geschafft") else tr("{n} offen heute", "n" to count.open)
    Box(GlanceModifier.size(side), contentAlignment = Alignment.Center) {
        Image(ImageProvider(bitmap), description, GlanceModifier.size(side))
        if (count.open > 0) Text(
            count.open.toString(),
            style = TextStyle(color = color(t["header-title"]), fontSize = (side.value * 0.4f).sp, fontWeight = FontWeight.Bold),
        )
    }
}

@Composable
private fun Lines(t: ColorTheme, count: WidgetCount, align: TextAlign) {
    val small = TextStyle(color = color(t["header-subtitle"]), fontSize = 12.sp, textAlign = align)
    val main = TextStyle(color = color(t["header-title"]), fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = align)
    Column(horizontalAlignment = if (align == TextAlign.Center) Alignment.CenterHorizontally else Alignment.Start) {
        Text(tr("Heute"), style = small.copy(fontWeight = FontWeight.Bold), maxLines = 1)
        when {
            count.total == 0 -> Text(tr("Nichts für heute."), style = main, maxLines = 2)
            count.open == 0 -> {
                Text(tr("Alles geschafft"), style = main, maxLines = 1)
                Text(tr("Zeit zum Ausruhen."), style = small, maxLines = 1)
            }
            else -> Text(tr("{done} von {total} geschafft", "done" to count.done, "total" to count.total), style = main, maxLines = 2)
        }
        if (count.overdue > 0) {
            Spacer(GlanceModifier.height(4.dp))
            // A tag, because red text would hardly show on the blue.
            Text(
                tr("{n} überfällig", "n" to count.overdue),
                GlanceModifier.background(color(t["danger"])).cornerRadius(9.dp).padding(horizontal = 8.dp, vertical = 2.dp),
                style = TextStyle(color = color(if (t.dark) t["bg"] else Color.White), fontSize = 11.sp, fontWeight = FontWeight.Bold),
                maxLines = 1,
            )
        }
    }
}

@Composable
internal fun MantaImage(context: Context, t: ColorTheme, variant: MantaVariant, area: DpSize) {
    val density = context.resources.displayMetrics.density
    val w = area.width.coerceAtLeast(24.dp)
    val h = area.height.coerceAtLeast(20.dp)
    // Drawn again only when manta, scheme or size change.
    val bitmap = remember(variant.id, t.id, w, h) { mantaPicture(variant, t, px(w, density), px(h, density), density) }
    Image(ImageProvider(bitmap), tr("Manta: alles geschafft"), GlanceModifier.size(w, h))
}
