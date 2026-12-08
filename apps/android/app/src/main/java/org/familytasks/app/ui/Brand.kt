package org.familytasks.app.ui

// Look of design B (D-106): a blue header that ends in an uneven wave like the manta's wing,
// task rows on cards with a stripe in the project colour, and round ticks like the web client.

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

/** Header colours of the scheme in use: Mantado blue in "Hell", a deep blue in "Dunkel" (D-118). */
private data class HeaderColors(val bg: Color, val title: Color, val subtitle: Color, val line: Color)

@Composable
private fun headerColors(): HeaderColors = LocalColorTheme.current.let {
    HeaderColors(it["header-bg"], it["header-title"], it["header-subtitle"], it["header-line"])
}

/**
 * Header of the main tabs: title, an optional line under it and actions on the right, on blue that
 * reaches under the status bar and ends in a wave. The wave is uneven on purpose (D-106), so it
 * looks drawn rather than computed.
 */
@Composable
fun WaveHeader(title: String, subtitle: String? = null, actions: @Composable RowScope.() -> Unit = {}) {
    val c = headerColors()
    LightStatusBarIcons(light = true)
    // Holding the title lets the manta glide through once, behind the title (D-117).
    var flight by remember { mutableStateOf<Long?>(null) }
    val haptic = LocalHapticFeedback.current
    val statusBar = WindowInsets.statusBars.getTop(LocalDensity.current).toFloat()
    Column(Modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().background(c.bg).clipToBounds()) {
            flight?.let { id -> HeaderMantaFlight(id, statusBar) { flight = null } }
            Row(
                Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars)
                    .padding(start = 20.dp, end = 8.dp, top = 14.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        title,
                        Modifier.pointerInput(Unit) {
                            detectTapGestures(onLongPress = {
                                if (flight == null) {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    flight = System.nanoTime()
                                }
                            })
                        },
                        style = TextStyle(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold), color = c.title,
                    )
                    if (subtitle != null) Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = c.subtitle)
                }
                CompositionLocalProvider(LocalContentColor provides c.title) { actions() }
            }
        }
        Wave(c, WAVE_HEIGHT)
    }
}

/** Head of the reminder quick view (D-111): the header of the main tabs in small, with its wave. */
@Composable
fun CardWaveHeader(title: String, subtitle: String? = null) {
    val c = headerColors()
    Column(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().background(c.bg).padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 2.dp)) {
            Text(title, style = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold), color = c.title)
            if (subtitle != null) Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = c.subtitle)
        }
        Wave(c, 22.dp)
    }
}

/**
 * Sub screens (project, task, settings pages): only a blue strip under the status bar that ends in
 * a very flat wave above the title (D-107), so the main tabs' header is just hinted at.
 */
@Composable
fun FlatWaveBand() {
    val c = headerColors()
    LightStatusBarIcons(light = true)
    Column(Modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().background(c.bg).windowInsetsPadding(WindowInsets.statusBars).height(2.dp))
        Wave(c, 12.dp, line = false)
    }
}

/**
 * The uneven wave under a header (D-106), drawn from right to left: steep rise at the right edge,
 * deep trough at two thirds, a long swell on the left and a gentle drop to the left edge.
 */
@Composable
private fun Wave(c: HeaderColors, height: Dp, line: Boolean = true) {
    Canvas(Modifier.fillMaxWidth().height(height)) {
        val w = size.width
        val h = size.height
        fun edge(path: Path, dy: Float) = path.apply {
            cubicTo(w * 0.90f, h * 0.55f + dy, w * 0.80f, h * 0.95f + dy, w * 0.66f, h * 0.84f + dy)
            cubicTo(w * 0.50f, h * 0.72f + dy, w * 0.36f, h * 0.16f + dy, w * 0.20f, h * 0.22f + dy)
            cubicTo(w * 0.10f, h * 0.26f + dy, w * 0.04f, h * 0.40f + dy, 0f, h * 0.52f + dy)
        }
        val fill = Path().apply { moveTo(0f, 0f); lineTo(w, 0f); lineTo(w, h * 0.12f) }
        edge(fill, 0f).close()
        drawPath(fill, c.bg)
        if (line) {
            // The light line under the edge fades in from the left, like the bright wing tip.
            val dy = 4.dp.toPx()
            drawPath(
                edge(Path().apply { moveTo(w, h * 0.12f + dy) }, dy),
                Brush.horizontalGradient(0.15f to Color.Transparent, 0.55f to c.line, startX = 0f, endX = w),
                style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
            )
        }
    }
}

/**
 * Settings and similar pages: one section on one card. Inside, the surface colour is the card's,
 * so list items and switches blend in.
 */
@Composable
fun CardGroup(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val card = cardColor()
    Column(modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 2.dp).clip(RoundedCornerShape(14.dp)).background(card).padding(vertical = 4.dp)) {
        MaterialTheme(colorScheme = MaterialTheme.colorScheme.copy(surface = card)) { content() }
    }
}

/** Height of the wave under the main header; content scrolls under it (D-108). */
val WAVE_HEIGHT = 34.dp

/** Height of the soft fade under a sub screen's bar; content scrolls under it (D-108). */
val FADE_HEIGHT = 16.dp

/**
 * How far the header reaches down over the content: the screens start this much lower, so at rest
 * nothing is hidden, and while scrolling the content slides under the wave or the fade.
 */
val LocalTopOverlap = androidx.compose.runtime.compositionLocalOf { 0.dp }

/** First element of every screen: room for the part of the header that lies over the content. */
@Composable
fun TopSpacer() = androidx.compose.foundation.layout.Spacer(Modifier.height(LocalTopOverlap.current))

/** Under a sub screen's bar: the page colour fades out, so content glides under the bar. */
@Composable
fun BarFade() {
    val bg = MaterialTheme.colorScheme.background
    Box(Modifier.fillMaxWidth().height(FADE_HEIGHT).background(Brush.verticalGradient(listOf(bg, bg.copy(alpha = 0f)))))
}

/** White status bar icons while a blue header is shown, dark ones otherwise (light mode only). */
@Composable
fun LightStatusBarIcons(light: Boolean) {
    val view = LocalView.current
    val dark = LocalDarkTheme.current
    if (view.isInEditMode) return
    SideEffect {
        view.context.findActivity()?.window?.let { WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = !light && !dark }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/** How long a tick shows its pop before the task changes (as TICK_MS in the web client). */
const val TICK_MS = 280L

/**
 * Ticking off with a short pop: the circle fills and bounces, the phone taps lightly, and only
 * then is [onToggle] called, so the task does not vanish before you see it was done. Reopening
 * calls [onToggle] at once. Returns whether the circle shows as checked, its scale, and the
 * action to run on tap.
 */
class Tick(val shown: Boolean, val scale: Float, val toggle: () -> Unit)

@Composable
fun rememberTick(checked: Boolean, onToggle: () -> Unit): Tick {
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val currentToggle by rememberUpdatedState(onToggle)
    var popping by remember { mutableStateOf(false) }
    val scale = remember { Animatable(1f) }
    val toggle: () -> Unit = {
        if (checked) currentToggle()
        else if (!popping) {
            popping = true
            haptic.performHapticFeedback(HapticFeedbackType.ToggleOn)
            scope.launch {
                launch {
                    scale.animateTo(1.18f, tween(160))
                    scale.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = Spring.StiffnessMedium))
                }
                // Leaving the screen during the pop must not swallow the tick.
                withContext(NonCancellable) {
                    delay(TICK_MS)
                    currentToggle()
                }
                popping = false
            }
        }
    }
    return Tick(checked || popping, scale.value, toggle)
}

/** The circle alone: an empty ring, filled blue with a check when done, a red ring for priority 3. */
@Composable
fun CheckCircle(checked: Boolean, size: Dp = 22.dp, high: Boolean = false, scale: Float = 1f) {
    val ring = when {
        checked -> MaterialTheme.colorScheme.primary
        high -> LocalExtraColors.current.danger
        else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
    }
    Box(
        Modifier.size(size).graphicsLayer { scaleX = scale; scaleY = scale }.clip(CircleShape)
            .background(if (checked) MaterialTheme.colorScheme.primary else Color.Transparent)
            .border(2.dp, ring, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (checked) Icon(Icons.Outlined.Check, null, Modifier.size(size * 0.7f), tint = MaterialTheme.colorScheme.onPrimary)
    }
}

/**
 * Round tick like in the web client, with the pop from [rememberTick]. The touch area stays 48 dp.
 */
@Composable
fun RoundCheck(checked: Boolean, onToggle: () -> Unit, description: String, size: Dp = 22.dp, high: Boolean = false) {
    val tick = rememberTick(checked, onToggle)
    Box(
        Modifier.size(48.dp)
            .toggleable(value = tick.shown, role = Role.Checkbox, onValueChange = { tick.toggle() })
            .semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        CheckCircle(tick.shown, size, high, tick.scale)
    }
}

/** Card colour for task rows: white in light mode, a lifted blue-grey in dark mode. */
@Composable
fun cardColor(): Color = MaterialTheme.colorScheme.surfaceContainerLowest

/**
 * Rows of one section share one card: the first row rounds the top corners, the last the bottom
 * ones, and every row after the first has a hairline above it.
 */
@Composable
fun Modifier.cardSlot(index: Int, count: Int): Modifier {
    val r = 14.dp
    val shape = RoundedCornerShape(
        topStart = if (index == 0) r else 0.dp, topEnd = if (index == 0) r else 0.dp,
        bottomStart = if (index == count - 1) r else 0.dp, bottomEnd = if (index == count - 1) r else 0.dp,
    )
    return this.padding(horizontal = 12.dp).clip(shape).background(cardColor())
}
