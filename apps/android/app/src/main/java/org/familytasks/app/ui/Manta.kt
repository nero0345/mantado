package org.familytasks.app.ui

// The manta easter egg (D-117): holding the title of a main tab lets it glide through the blue
// header, on a quiet day it dozes under the empty list, and after every tenth task ticked off it
// crosses the screen. Shape and colours come from packages/shared/manta/manta.json (a Java resource), the same
// file the web client draws from; the geometry here mirrors packages/shared/src/manta.ts.

import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathNode
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.vector.toPath
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign
import kotlin.math.sin
import kotlin.random.Random
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.familytasks.app.app
import org.familytasks.wearlink.tr

// --- Data (manta.json) -----------------------------------------------------------------------

@Serializable
data class MantaLayer(
    val t: String,
    val d: String? = null,
    val c: List<Float>? = null,
    val r: Float? = null,
    val p: List<List<Float>>? = null,
    val fill: String? = null,
    val stroke: String? = null,
    val w: Float? = null,
    val opacity: Float? = null,
    val cap: String? = null,
    val mirror: Boolean = false,
    val layers: List<MantaLayer>? = null,
)

@Serializable
data class MantaVariant(val id: String, val name: String, val dark: Map<String, String> = emptyMap(), val layers: List<MantaLayer>)

@Serializable
data class MantaTail(val from: List<Float>, val length: Float, val sway: Float)

@Serializable
data class MantaData(
    val viewBox: List<Float>,
    val start: List<Float>,
    val outline: List<List<List<Float>>>,
    val wingFrom: Float,
    val tail: MantaTail,
    val default: String,
    val variants: List<MantaVariant>,
)

object Manta {
    val data: MantaData by lazy {
        val text = Manta::class.java.getResourceAsStream("/manta.json")!!.use { it.readBytes().decodeToString() }
        Json { ignoreUnknownKeys = true }.decodeFromString(MantaData.serializer(), text)
    }
    val variants: List<MantaVariant> get() = data.variants
    val aspect: Float get() = data.viewBox[2] / data.viewBox[3]

    fun variant(id: String?): MantaVariant = variants.firstOrNull { it.id == id } ?: variants.first { it.id == data.default }

    const val FLAP_SECONDS = 3.4f
    const val DOZE_FLAP_SECONDS = 5.5f
    /** Every this many tasks ticked off on this device, the manta crosses the screen once. */
    const val MANTA_AFTER_DONE = 10
    const val SURPRISE_SECONDS = 15f
    const val SURPRISE_OPACITY = 0.4f

    /** How far the wings are spread, 1 = fully open; they close smoothly to 1 - depth. */
    fun wingSpread(seconds: Float, period: Float = FLAP_SECONDS, depth: Float = 0.3f): Float =
        1f - depth * (0.5f - 0.5f * cos(2f * PI.toFloat() * seconds / period))

    fun tailPhase(seconds: Float, period: Float = FLAP_SECONDS): Float = 2f * PI.toFloat() * seconds / period - 1.2f

    /** Body and head stay, only the wings beyond `wingFrom` fold in. */
    fun warpY(y: Float, spread: Float): Float {
        val a = abs(y)
        return if (a <= data.wingFrom) y else sign(y) * (data.wingFrom + (a - data.wingFrom) * spread)
    }

    fun outline(spread: Float): Path {
        val segs = data.outline.map { seg -> seg.map { (x, y) -> Offset(x, warpY(y, spread)) } }
        val ends = listOf(Offset(data.start[0], data.start[1])) + segs.map { it[2] }
        return Path().apply {
            moveTo(ends[0].x, ends[0].y)
            for (s in segs) cubicTo(s[0].x, s[0].y, s[1].x, s[1].y, s[2].x, s[2].y)
            for (i in segs.indices.reversed()) {
                val s = segs[i]
                cubicTo(s[1].x, -s[1].y, s[0].x, -s[0].y, ends[i].x, -ends[i].y)
            }
            close()
        }
    }

    fun tail(phase: Float): Path {
        val (x, y) = data.tail.from
        val a = sin(phase) * data.tail.sway
        return Path().apply {
            moveTo(x, y)
            cubicTo(x - 14f, a, x - 30f, -a, x - data.tail.length, a * 1.3f)
        }
    }

    private val nodes = HashMap<String, List<PathNode>>()

    /** A path from manta.json with folded wings. */
    fun path(d: String, spread: Float): Path {
        val parsed = nodes.getOrPut(d) { PathParser().parsePathString(d).toNodes() }
        return parsed.map { n ->
            when (n) {
                is PathNode.MoveTo -> PathNode.MoveTo(n.x, warpY(n.y, spread))
                is PathNode.LineTo -> PathNode.LineTo(n.x, warpY(n.y, spread))
                is PathNode.CurveTo -> PathNode.CurveTo(n.x1, warpY(n.y1, spread), n.x2, warpY(n.y2, spread), n.x3, warpY(n.y3, spread))
                is PathNode.QuadTo -> PathNode.QuadTo(n.x1, warpY(n.y1, spread), n.x2, warpY(n.y2, spread))
                else -> n
            }
        }.toPath()
    }

    // --- Gliding ---

    /** A cubic Bézier curve the manta glides along. */
    data class Glide(val from: Offset, val c1: Offset, val c2: Offset, val to: Offset) {
        fun at(t: Float): Offset {
            val u = 1 - t
            return from * (u * u * u) + c1 * (3 * u * u * t) + c2 * (3 * u * t * t) + to * (t * t * t)
        }

        /** Heading in degrees, 0 = to the right. */
        fun angle(t: Float): Float {
            val u = 1 - t
            val d = (c1 - from) * (3 * u * u) + (c2 - c1) * (6 * u * t) + (to - c2) * (3 * t * t)
            return Math.toDegrees(atan2(d.y, d.x).toDouble()).toFloat()
        }
    }

    /** Calm start and landing. */
    fun ease(t: Float): Float = 0.5f - 0.5f * cos(PI.toFloat() * t.coerceIn(0f, 1f))

    /**
     * Through the header: in from the left, out at the right, rising and sinking in calm waves whose
     * length follows the height, so it turns by about 15 degrees on any width (packages/shared/src/manta.ts).
     */
    data class HeaderWave(val from: Float, val to: Float, val y: Float, val amplitude: Float, val wavelength: Float) {
        private fun phase(t: Float): Float = 2 * PI.toFloat() / wavelength * (to - from) * t

        fun at(t: Float): Offset = Offset(from + (to - from) * t, y - amplitude * sin(phase(t)))

        /** Heading in degrees, 0 = to the right. */
        fun angle(t: Float): Float =
            Math.toDegrees(atan(-amplitude * 2 * PI / wavelength * cos(phase(t)).toDouble())).toFloat()
    }

    /** Steepest heading of the header wave, in radians. */
    const val HEADER_WAVE_SLOPE = 0.26f

    fun headerGlide(width: Float, height: Float, size: Float, top: Float = 0f): HeaderWave {
        val amplitude = height * 0.18f
        return HeaderWave(-size, width + size, top + height * 0.52f, amplitude, max(200f, 2 * PI.toFloat() * amplitude / HEADER_WAVE_SLOPE))
    }

    fun headerGlideSeconds(widthDp: Float): Float = (widthDp / 70f).coerceIn(7f, 12f)

    /** From a random side to roughly the opposite one, on a slightly bent line. */
    fun randomGlide(width: Float, height: Float, size: Float, random: Random = Random): Glide {
        val center = Offset(width / 2, height / 2)
        val radius = hypot(width, height) / 2 + size
        val a = random.nextFloat() * 2 * PI.toFloat()
        val b = a + PI.toFloat() + (random.nextFloat() - 0.5f) * 0.9f
        val from = center + Offset(cos(a), sin(a)) * radius
        val to = center + Offset(cos(b), sin(b)) * radius
        val dir = to - from
        val len = dir.getDistance().takeIf { it > 0 } ?: 1f
        val bend = (random.nextFloat() - 0.5f) * min(width, height) * 0.45f
        val normal = Offset(-dir.y / len, dir.x / len) * bend
        return Glide(from, from + dir / 3f + normal, from + dir * (2f / 3f) + normal, to)
    }

    fun earnsManta(count: Int): Boolean = count > 0 && count % MANTA_AFTER_DONE == 0

    fun surpriseOpacity(t: Float): Float = when {
        t < 0.08f -> SURPRISE_OPACITY * t / 0.08f
        t > 0.9f -> SURPRISE_OPACITY * max(0f, 1 - t) / 0.1f
        else -> SURPRISE_OPACITY
    }
}

// --- Drawing ---------------------------------------------------------------------------------

/** Colour of the surroundings for "Schatten" and "Linie", and whether the dark header colours apply. */
data class MantaLook(val ink: Color, val darkHeader: Boolean = false)

private fun hex(s: String): Color = Color(("FF" + s.removePrefix("#")).toLong(16))

private fun MantaVariant.color(c: String?, look: MantaLook): Color? = when (c) {
    null -> null
    "ink" -> look.ink
    else -> hex(if (look.darkHeader) dark[c] ?: c else c)
}

/** A dark manta gets a faint light rim on a dark page; the line and shadow kinds need none. */
private val MantaVariant.needsRim get() = id != "schatten" && id != "linie"

/**
 * Draws the manta with its middle at `center`, `width` wide, heading `angle` degrees
 * (0 = head to the right).
 */
fun DrawScope.drawManta(
    variant: MantaVariant,
    center: Offset,
    width: Float,
    angle: Float = 0f,
    spread: Float = 1f,
    phase: Float = 0f,
    look: MantaLook,
    rim: Color? = null,
    alpha: Float = 1f,
    /**
     * Width (in drawing units) and opacity of the rim; the widgets set their own (D-135). Without a
     * width it is 1.3 dp at any size, so the small dozing manta keeps a visible edge (D-172).
     */
    rimWidth: Float? = null,
    rimAlpha: Float = 0.85f,
) {
    val vb = Manta.data.viewBox
    val scale = width / vb[2]
    val height = width / Manta.aspect
    val outline = Manta.outline(spread)
    withTransform({
        rotate(angle, center)
        translate(center.x - width / 2, center.y - height / 2)
        scale(scale, scale, Offset.Zero)
        translate(-vb[0], -vb[1])
    }) {
        fun paint(l: MantaLayer) {
            val a = (l.opacity ?: 1f) * alpha
            val fill = variant.color(l.fill, look)
            val stroke = variant.color(l.stroke, look)
            val style = Stroke(width = l.w ?: 1f, cap = if (l.cap == "round" || l.t == "tail") StrokeCap.Round else StrokeCap.Butt, join = StrokeJoin.Round)
            fun shape(path: Path) {
                fill?.let { drawPath(path, it, a, Fill) }
                stroke?.let { drawPath(path, it, a, style) }
            }
            fun both(block: () -> Unit) {
                block()
                if (l.mirror) withTransform({ scale(1f, -1f, Offset.Zero) }) { block() }
            }
            when (l.t) {
                "tail" -> stroke?.let { drawPath(Manta.tail(phase), it, a, style) }
                "body" -> shape(outline)
                "clip" -> clipPath(outline) { l.layers.orEmpty().forEach(::paint) }
                "path" -> both { shape(Manta.path(l.d ?: "", spread)) }
                "circle" -> both {
                    val c = l.c ?: listOf(0f, 0f)
                    fill?.let { drawCircle(it, l.r ?: 1f, Offset(c[0], Manta.warpY(c[1], spread)), a) }
                }
                "poly" -> both {
                    val pts = l.p.orEmpty()
                    val path = Path().apply {
                        pts.forEachIndexed { i, (x, y) -> if (i == 0) moveTo(x, Manta.warpY(y, spread)) else lineTo(x, Manta.warpY(y, spread)) }
                        close()
                    }
                    // Facets get an outline in their own colour, so no seams show between them.
                    fill?.let {
                        drawPath(path, it, a, Fill)
                        drawPath(path, it, a, Stroke(0.5f, join = StrokeJoin.Round))
                    }
                }
            }
        }
        variant.layers.forEach(::paint)
        if (rim != null && variant.needsRim) {
            drawPath(outline, rim, rimAlpha * alpha, Stroke(rimWidth ?: (1.3.dp.toPx() / scale), join = StrokeJoin.Round))
        }
    }
}

/** Seconds since this started, updated every frame while `running`. */
@Composable
fun rememberSeconds(running: Boolean = true, key: Any? = Unit): State<Float> {
    val seconds = remember(key) { mutableFloatStateOf(0f) }
    LaunchedEffect(running, key) {
        if (!running) return@LaunchedEffect
        val start = withFrameNanos { it }
        while (true) withFrameNanos { seconds.floatValue = (it - start) / 1e9f }
    }
    return seconds
}

/** Animations switched off in the system settings: the manta keeps still. */
@Composable
fun reducedMotion(): Boolean {
    val context = LocalContext.current
    return remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
}

@Composable
fun currentManta(): MantaVariant {
    val id by LocalContext.current.app.appearance.manta.collectAsState()
    return Manta.variant(id)
}

// Colours of the scheme in use (D-118), so "Schatten", "Linie" and the rim match it.
private val HeaderInk: Color @Composable get() = LocalColorTheme.current["header-subtitle"]
private val Rim: Color @Composable get() = LocalColorTheme.current["accent"]

@Composable
private fun pageInk(): Color = LocalColorTheme.current["primary"]

/**
 * Scene 1: one glide through the header behind the title. `top` is where the blue below the status
 * bar starts; `onDone` ends the flight.
 */
@Composable
fun BoxScope.HeaderMantaFlight(flight: Long, top: Float, onDone: () -> Unit) {
    val variant = currentManta()
    val dark = LocalDarkTheme.current
    val headerInk = HeaderInk
    val density = LocalDensity.current.density
    val now by rememberSeconds(key = flight)
    var area by remember { mutableStateOf(IntSize.Zero) }
    val duration = Manta.headerGlideSeconds(area.width / density)
    LaunchedEffect(now >= duration && area != IntSize.Zero) { if (now >= duration && area != IntSize.Zero) onDone() }
    Canvas(Modifier.matchParentSize().onSizeChanged { area = it }) {
        val regionHeight = size.height - top
        val width = min(84.dp.toPx(), regionHeight * 0.95f)
        val glide = Manta.headerGlide(size.width, regionHeight, width, top)
        val e = Manta.ease(now / duration)
        drawManta(
            variant, glide.at(e), width, glide.angle(e),
            Manta.wingSpread(now), Manta.tailPhase(now), MantaLook(headerInk, darkHeader = dark),
        )
    }
}

/** Scene 2: nothing left for today, and the manta dozes under the hint, rising and sinking slowly. */
@Composable
fun DozingManta() {
    val variant = currentManta()
    val still = reducedMotion()
    val now by rememberSeconds(!still)
    val dark = LocalDarkTheme.current
    val ink = pageInk()
    val rim = Rim
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val wave = (2 * PI * now / Manta.DOZE_FLAP_SECONDS).toFloat()
    Box(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.size(width = 96.dp, height = 76.dp)) {
            Canvas(Modifier.fillMaxSize()) {
                val bob = (3.dp.toPx()) * (1 - cos(wave))
                drawManta(
                    variant, Offset(size.width / 2, size.height / 2 - 2.dp.toPx() + bob), size.width,
                    angle = 2f * sin(wave),
                    spread = Manta.wingSpread(now, Manta.DOZE_FLAP_SECONDS, 0.18f),
                    phase = Manta.tailPhase(now, Manta.DOZE_FLAP_SECONDS),
                    look = MantaLook(ink), rim = if (dark) rim else null,
                )
            }
            if (!still) for (i in 0..2) {
                // Three small "z" rising one after another.
                val t = ((now / Manta.DOZE_FLAP_SECONDS) + i / 3f) % 1f
                val a = if (t < 0.3f) t / 0.3f * 0.9f else 0.9f * (1 - (t - 0.3f) / 0.7f)
                Text(
                    "z", Modifier.align(Alignment.TopStart).offset(x = (68 + 16 * t).dp, y = (2 - 30 * t).dp),
                    color = muted.copy(alpha = a), fontSize = 13.sp,
                )
            }
        }
    }
}

/**
 * Scene 3: after every tenth task ticked off, the manta crosses the whole screen once, faint and
 * slow, from a different side each time. It never catches a touch.
 */
@Composable
fun BoxScope.SurpriseManta() {
    val app = LocalContext.current.app
    val still = reducedMotion()
    val pending by app.mantaSurprise.collectAsState()
    var flight by remember { mutableStateOf<Long?>(null) }
    val idle = flight == null
    LaunchedEffect(pending, idle) {
        if (!pending || !idle) return@LaunchedEffect
        // A moment after the tick, so the row has settled first. Taken only afterwards: taking it
        // changes `pending` and would cancel this wait.
        kotlinx.coroutines.delay(1200)
        if (app.takeMantaSurprise() && !still) flight = System.nanoTime()
    }
    val id = flight ?: return
    val variant = currentManta()
    val dark = LocalDarkTheme.current
    val ink = pageInk()
    val rim = Rim
    val now by rememberSeconds(key = id)
    var area by remember { mutableStateOf(IntSize.Zero) }
    val density = LocalDensity.current.density
    // Chosen once the size is known: size and path stay the same for the whole crossing.
    val glide = remember(area, id) {
        if (area == IntSize.Zero) null else {
            val w = area.width.toFloat()
            val h = area.height.toFloat()
            val width = (220f * density).coerceAtMost(max(120f * density, min(w, h) * 0.32f)) * (0.85f + Random.nextFloat() * 0.3f)
            Manta.randomGlide(w, h, width) to width
        }
    }
    LaunchedEffect(now >= Manta.SURPRISE_SECONDS) { if (now >= Manta.SURPRISE_SECONDS) flight = null }
    Canvas(Modifier.matchParentSize().onSizeChanged { if (area != it) area = it }) {
        val g = glide ?: return@Canvas
        val t = (now / Manta.SURPRISE_SECONDS).coerceIn(0f, 1f)
        val e = Manta.ease(t)
        drawManta(
            variant, g.first.at(e), g.second, g.first.angle(e),
            Manta.wingSpread(now), Manta.tailPhase(now), MantaLook(ink), rim = if (dark) rim else null,
            alpha = Manta.surpriseOpacity(t),
        )
    }
}

/** Settings: which manta this device shows, as small tiles with the head up. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MantaPicker(modifier: Modifier = Modifier) {
    val app = LocalContext.current.app
    val chosen = currentManta()
    val now by rememberSeconds(!reducedMotion())
    val dark = LocalDarkTheme.current
    val ink = pageInk()
    val rim = Rim
    val primary = MaterialTheme.colorScheme.primary
    val outline = MaterialTheme.colorScheme.outlineVariant
    FlowRow(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (v in Manta.variants) {
            val active = v.id == chosen.id
            val shape = RoundedCornerShape(10.dp)
            Column(
                Modifier.width(76.dp).clip(shape)
                    .border(if (active) 2.dp else 1.dp, if (active) primary else outline, shape)
                    .clickable { app.appearance.setManta(v.id) }
                    .semantics { role = Role.RadioButton; selected = active; contentDescription = tr(v.name) }
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Canvas(Modifier.size(52.dp)) {
                    drawManta(
                        v, Offset(size.width / 2, size.height / 2), size.width, angle = -90f,
                        spread = Manta.wingSpread(now), phase = Manta.tailPhase(now), look = MantaLook(ink),
                        rim = if (dark) rim else null,
                    )
                }
                Text(
                    tr(v.name), style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center, maxLines = 2,
                    color = if (active) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

