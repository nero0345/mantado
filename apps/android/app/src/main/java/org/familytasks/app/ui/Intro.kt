package org.familytasks.app.ui

// Introduction on the first start (D-137): short pages before the login that say what Mantado is
// for and what sets it apart, and since D-179 the handy things nobody finds alone: what the quick
// add understands, the gestures, the ways in without opening the app. Each page has a small moving
// drawing on the blue of the header. With animations switched off everything stands still. Shown
// once; "Mehr › Einführung ansehen" brings it back.

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlinx.coroutines.launch
import org.familytasks.wearlink.N_
import org.familytasks.wearlink.tr

data class IntroPage(val title: String, val text: String)

object Intro {
    /** In the "ui" preferences: true once the introduction was seen or skipped. */
    const val SEEN = "intro_seen"

    val pages = listOf(
        IntroPage(
            N_("Willkommen bei Mantado"),
            N_("Alle Aufgaben an einem Ort, für dich allein oder gemeinsam mit anderen. Wer macht was, bis wann, und was ist schon erledigt?"),
        ),
        IntroPage(
            N_("Gemeinsam geschafft"),
            N_("Verteilt Aufgaben, plant Projekte und schreibt zusammen die Einkaufsliste. Jeder wird rechtzeitig an seine Sachen erinnert."),
        ),
        IntroPage(
            N_("Immer dabei"),
            N_("Handy, Uhr, Browser und Linux-Rechner zeigen dieselbe Liste. Aufgaben kannst du diktieren, auch ohne Netz: Mantado gleicht ab, sobald du wieder online bist."),
        ),
        IntroPage(
            N_("Einfach hinschreiben"),
            N_("„Zahnarzt morgen 10 Uhr #Haushalt !hoch“ wird zu einer Aufgabe mit Datum, Uhrzeit, Projekt und Priorität. Das klappt auch beim Diktieren und auf der Uhr."),
        ),
        IntroPage(
            N_("Wischen und halten"),
            N_("Nach rechts wischen hakt eine Aufgabe ab, nach links verschiebt sie. Langes Drücken wählt mehrere auf einmal aus, etwa um sie zusammen zu verschieben."),
        ),
        IntroPage(
            N_("Ohne Umweg"),
            N_("Langes Drücken aufs App-Symbol bietet „Aufgabe sprechen“, und aus anderen Apps teilst du Text direkt in Mantado. Auf der Uhr trennt ein gesprochenes „Komma“ mehrere Aufgaben."),
        ),
        IntroPage(
            N_("Deine Daten bleiben bei dir"),
            N_("Mantado läuft auf eurem eigenen Server oder ganz ohne Server nur auf diesem Handy. Keine Werbung, kein fremder Anbieter dazwischen."),
        ),
    )

    /** Only before the first login: whoever already uses the app is not stopped by it after an update. */
    fun pending(seen: Boolean, loggedIn: Boolean): Boolean = !seen && !loggedIn
}

/** The colours of the drawings, taken from the scheme in use (D-118). */
data class IntroColors(
    val bg: Color,
    val ink: Color,
    val soft: Color,
    val line: Color,
    val card: Color,
    val check: Color,
    val muted: Color,
    val dark: Boolean,
) {
    companion object {
        fun of(t: ColorTheme) = IntroColors(
            bg = t["header-bg"], ink = t["header-title"], soft = t["header-subtitle"],
            // Opaque: in the dark schemes the line colour is half transparent.
            line = t["header-line"].copy(alpha = 1f),
            card = t["surface"], check = t["primary"], muted = t["text-muted"], dark = t.dark,
        )
    }
}

@Composable
fun IntroScreen(onDone: () -> Unit) {
    val theme = LocalColorTheme.current
    val c = remember(theme) { IntroColors.of(theme) }
    val variant = currentManta()
    val still = reducedMotion()
    // Read only while drawing, so the frames redraw the pictures and nothing else.
    val seconds = rememberSeconds(!still)
    val pager = rememberPagerState { Intro.pages.size }
    val scope = rememberCoroutineScope()
    val last = pager.currentPage == Intro.pages.lastIndex
    LightStatusBarIcons(true)
    BackHandler { if (pager.currentPage > 0) scope.launch { pager.animateScrollToPage(pager.currentPage - 1) } else onDone() }
    Box(
        Modifier.fillMaxSize().background(c.bg)
            // Nothing below may catch a tap while this lies on top of the app.
            .clickable(remember { MutableInteractionSource() }, indication = null) {},
    ) {
        Canvas(Modifier.fillMaxWidth().fillMaxHeight(0.3f).align(Alignment.BottomCenter)) {
            introWaves(if (still) 0f else seconds.value, c)
        }
        Column(Modifier.fillMaxSize().systemBarsPadding()) {
            Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                if (!last) TextButton(onClick = onDone) { Text(tr("Überspringen"), color = c.soft) }
            }
            HorizontalPager(pager, Modifier.weight(1f)) { page ->
                val p = Intro.pages[page]
                Column(Modifier.fillMaxSize().padding(horizontal = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Canvas(
                        Modifier.fillMaxWidth().weight(1f).graphicsLayer {
                            // The drawing lags behind the swipe a little and fades.
                            val offset = (pager.currentPage - page) + pager.currentPageOffsetFraction
                            translationX = offset * size.width * 0.35f
                            alpha = 1f - min(1f, abs(offset)) * 0.8f
                        },
                    ) { drawIntroScene(page, if (still) STILL_AT else seconds.value, c, variant) }
                    Text(tr(p.title), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = c.ink, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        tr(p.text), Modifier.heightIn(min = 120.dp),
                        style = MaterialTheme.typography.bodyLarge, color = c.soft, textAlign = TextAlign.Center,
                    )
                }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                Dots(pager, c)
                Spacer(Modifier.weight(1f))
                Button(
                    onClick = { if (last) onDone() else scope.launch { pager.animateScrollToPage(pager.currentPage + 1) } },
                    colors = ButtonDefaults.buttonColors(containerColor = c.ink, contentColor = c.bg),
                ) { Text(if (last) tr("Los geht's") else tr("Weiter"), fontWeight = FontWeight.Bold) }
            }
        }
    }
}

/** A still picture shows this moment: two of three cards ticked, the dots on their way. */
private const val STILL_AT = 3.4f

@Composable
private fun Dots(pager: PagerState, c: IntroColors) {
    val description = tr("Seite {n} von {total}", "n" to pager.currentPage + 1, "total" to Intro.pages.size)
    Row(Modifier.semantics { contentDescription = description }, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (i in Intro.pages.indices) {
            val active = i == pager.currentPage
            val width by animateDpAsState(if (active) 22.dp else 8.dp, label = "dot")
            Box(Modifier.size(width = width, height = 8.dp).background(if (active) c.ink else c.ink.copy(alpha = 0.35f), RoundedCornerShape(4.dp)))
        }
    }
}

/** The drawing of one page at `t` seconds. Separate from the screen so it can be tested. */
fun DrawScope.drawIntroScene(page: Int, t: Float, c: IntroColors, variant: MantaVariant) {
    if (page == 0) return welcome(t, c, variant)
    // The others keep together in the middle on a tall screen, the bubbles may use all of it.
    val stage = min(size.height, size.width * 0.95f)
    val margin = (size.height - stage) / 2
    inset(0f, margin, 0f, margin) {
        when (page) {
            1 -> together(t, c, variant)
            2 -> everywhere(t, c)
            3 -> typeIt(t, c)
            4 -> gestures(t, c)
            5 -> shortcuts(t, c)
            else -> yours(t, c, variant)
        }
    }
}

private fun DrawScope.manta(variant: MantaVariant, center: Offset, width: Float, angle: Float, t: Float, c: IntroColors, alpha: Float = 1f) =
    drawManta(
        variant, center, width, angle, Manta.wingSpread(t), Manta.tailPhase(t),
        MantaLook(c.soft, darkHeader = c.dark), rim = c.line, alpha = alpha, rimAlpha = 0.45f,
    )

/** Page 1: the manta glides in a slow loop, bubbles rise past it. */
private fun DrawScope.welcome(t: Float, c: IntroColors, variant: MantaVariant) {
    val w = size.width
    val h = size.height
    for (i in 0 until 9) {
        val seed = (i * 0.618034f) % 1f
        val p = (t / (5f + 3f * seed) + seed) % 1f
        val x = w * (0.12f + 0.76f * ((i * 0.37f) % 1f)) + 8.dp.toPx() * sin(t * 1.3f + i)
        drawCircle(
            c.line.copy(alpha = 0.55f * sin(PI.toFloat() * p)), (2.5f + 4f * seed).dp.toPx(),
            Offset(x, h * (1.05f - 1.1f * p)), style = Stroke(1.4.dp.toPx()),
        )
    }
    val width = min(w * 0.7f, h * 0.8f * Manta.aspect)
    val center = Offset(w / 2 + w * 0.06f * sin(t * 0.45f), h * 0.5f + h * 0.06f * sin(t * 0.9f))
    manta(variant, center, width, -12f + 8f * cos(t * 0.45f), t, c)
}

/** Page 2: three task cards, ticked one after another, each with a little burst. */
private fun DrawScope.together(t: Float, c: IntroColors, variant: MantaVariant) {
    val w = size.width
    val h = size.height
    val cw = min(w * 0.82f, 320.dp.toPx())
    val ch = min(h * 0.18f, 60.dp.toPx())
    val gap = ch * 0.34f
    val left = (w - cw) / 2
    val top = h * 0.56f - (3 * ch + 2 * gap) / 2
    val cycle = 7f
    val ct = t % cycle
    // Grandma, child, parent: a colour each, like the avatars in the app.
    val people = listOf(Color(0xFFE8A87C), Color(0xFF8CC9A6), Color(0xFFB9A3E3))
    val bars = listOf(0.5f, 0.38f, 0.45f)
    val tilts = listOf(-2.5f, 1.8f, -1.2f)
    val reset = ((ct - (cycle - 0.7f)) / 0.6f).coerceIn(0f, 1f)
    for (i in 0..2) {
        val y = top + i * (ch + gap)
        val tickAt = 1.0f + i * 1.4f
        val tick = ((ct - tickAt) / 0.3f).coerceIn(0f, 1f) * (1 - reset)
        val burst = ((ct - tickAt) / 0.7f).coerceIn(0f, 1f)
        val enter = Manta.ease((ct - i * 0.18f) / 0.6f)
        val side = if (i % 2 == 0) -1 else 1
        rotate(tilts[i], Offset(w / 2, y + ch / 2)) {
            translate(left = (1 - enter) * w * 0.1f * side) {
                val corner = CornerRadius(ch * 0.3f)
                drawRoundRect(Color.Black.copy(alpha = 0.14f * enter), Offset(left, y + 3.dp.toPx()), Size(cw, ch), corner)
                drawRoundRect(c.card.copy(alpha = enter), Offset(left, y), Size(cw, ch), corner)
                val check = Offset(left + ch * 0.52f, y + ch / 2)
                val r = ch * 0.21f
                if (tick > 0f) {
                    val pop = 1f + 0.25f * sin(PI.toFloat() * tick)
                    drawCircle(c.check.copy(alpha = enter), r * pop, check)
                    val mark = Path().apply {
                        moveTo(check.x - r * 0.45f, check.y + r * 0.02f)
                        lineTo(check.x - r * 0.1f, check.y + r * 0.38f)
                        lineTo(check.x + r * 0.5f, check.y - r * 0.35f)
                    }
                    drawPath(mark, c.card.copy(alpha = tick * enter), style = Stroke(r * 0.32f, cap = StrokeCap.Round))
                } else {
                    drawCircle(c.check.copy(alpha = 0.8f * enter), r, check, style = Stroke(2.dp.toPx()))
                }
                if (burst in 0.01f..0.99f && reset == 0f) {
                    for (k in 0 until 7) {
                        val a = 2 * PI.toFloat() * k / 7 + 0.4f
                        val from = r * (1.3f + 1.2f * burst)
                        val to = r * (1.6f + 1.9f * burst)
                        drawLine(
                            c.check.copy(alpha = 1f - burst), Offset(check.x + from * cos(a), check.y + from * sin(a)),
                            Offset(check.x + to * cos(a), check.y + to * sin(a)), 2.dp.toPx(), StrokeCap.Round,
                        )
                    }
                }
                val textX = left + ch * 1.0f
                val barW = cw * bars[i]
                val barH = ch * 0.15f
                val ink = c.muted.copy(alpha = (0.55f - 0.3f * tick) * enter)
                drawRoundRect(ink, Offset(textX, y + ch * 0.32f), Size(barW, barH), CornerRadius(barH / 2))
                drawRoundRect(ink.copy(alpha = ink.alpha * 0.5f), Offset(textX, y + ch * 0.58f), Size(barW * 0.55f, barH * 0.75f), CornerRadius(barH / 2))
                if (tick > 0f) drawLine(c.muted.copy(alpha = 0.7f * enter), Offset(textX - 2.dp.toPx(), y + ch * 0.32f + barH / 2), Offset(textX + (barW + 4.dp.toPx()) * tick, y + ch * 0.32f + barH / 2), 1.6.dp.toPx())
                drawCircle(people[i].copy(alpha = enter), ch * 0.22f, Offset(left + cw - ch * 0.55f, y + ch / 2))
            }
        }
    }
    // The manta keeps an eye on it from above.
    val width = min(w * 0.26f, ch * 2.2f)
    manta(variant, Offset(left + cw * 0.78f, top - ch * 0.85f + 5.dp.toPx() * sin(t * 1.4f)), width, -14f + 4f * sin(t * 0.7f), t, c)
}

private fun bezier(a: Offset, ctrl: Offset, b: Offset, s: Float): Offset {
    val u = 1 - s
    return Offset(u * u * a.x + 2 * u * s * ctrl.x + s * s * b.x, u * u * a.y + 2 * u * s * ctrl.y + s * s * b.y)
}

/** Page 3: a task is dictated on the phone and travels to laptop and watch. */
private fun DrawScope.everywhere(t: Float, c: IntroColors) {
    val w = size.width
    val h = size.height
    val stroke = Stroke(2.2.dp.toPx())
    val frame = c.ink.copy(alpha = 0.9f)
    val glass = c.ink.copy(alpha = 0.08f)
    val cycle = 6f
    val ct = t % cycle
    val reset = ((ct - (cycle - 0.6f)) / 0.5f).coerceIn(0f, 1f)
    val typed = ((ct - 0.9f) / 0.6f).coerceIn(0f, 1f) * (1 - reset)
    val arrived = ((ct - 2.6f) / 0.4f).coerceIn(0f, 1f) * (1 - reset)

    fun rows(x: Float, y: Float, width: Float, rowH: Float, count: Int, fresh: Float) {
        for (i in 0 until count) {
            val ry = y + i * rowH
            // The first row is the new task, it grows in.
            val a = if (i == 0) fresh else 1f
            if (a <= 0f) continue
            drawCircle(c.line.copy(alpha = 0.9f * a), rowH * 0.2f, Offset(x + rowH * 0.3f, ry), style = Stroke(1.4.dp.toPx()))
            val barW = (width - rowH * 0.8f) * (if (i == 0) 0.85f * a else 0.55f + 0.2f * ((i * 0.37f) % 1f))
            drawRoundRect(
                (if (i == 0) c.line else c.soft).copy(alpha = if (i == 0) 0.95f else 0.5f), Offset(x + rowH * 0.7f, ry - rowH * 0.1f),
                Size(barW, rowH * 0.2f), CornerRadius(rowH * 0.1f),
            )
        }
    }

    // Laptop at the back.
    val sw = min(w * 0.5f, h * 0.62f)
    val sh = sw * 0.62f
    val laptop = Offset(w * 0.52f, h * 0.1f)
    val screen = Offset(laptop.x - sw / 2, laptop.y)
    drawRoundRect(glass, screen, Size(sw, sh), CornerRadius(8.dp.toPx()))
    drawRoundRect(frame, screen, Size(sw, sh), CornerRadius(8.dp.toPx()), style = stroke)
    val base = Path().apply {
        moveTo(screen.x - sw * 0.1f, screen.y + sh + 6.dp.toPx())
        lineTo(screen.x + sw * 1.1f, screen.y + sh + 6.dp.toPx())
        lineTo(screen.x + sw, screen.y + sh)
        lineTo(screen.x, screen.y + sh)
        close()
    }
    drawPath(base, frame)
    rows(screen.x + sw * 0.1f, screen.y + sh * 0.22f, sw * 0.8f, sh * 0.2f, 4, arrived)

    // Phone in front on the left.
    val pw = min(w * 0.24f, h * 0.3f)
    val ph = pw * 1.9f
    val phone = Offset(w * 0.2f - pw / 2, h * 0.92f - ph)
    drawRoundRect(c.bg, phone, Size(pw, ph), CornerRadius(pw * 0.16f))
    drawRoundRect(glass, phone, Size(pw, ph), CornerRadius(pw * 0.16f))
    drawRoundRect(frame, phone, Size(pw, ph), CornerRadius(pw * 0.16f), style = stroke)
    rows(phone.x + pw * 0.1f, phone.y + ph * 0.18f, pw * 0.8f, pw * 0.3f, 4, typed)
    // The microphone and its sound, while the task is spoken.
    val mic = Offset(phone.x + pw / 2, phone.y + ph * 0.82f)
    drawRoundRect(c.ink, Offset(mic.x - pw * 0.05f, mic.y - pw * 0.11f), Size(pw * 0.1f, pw * 0.16f), CornerRadius(pw * 0.05f))
    val speaking = (ct < 1.6f && reset == 0f)
    if (speaking) for (k in 0..2) {
        val p = ((ct * 1.6f + k / 3f) % 1f)
        drawCircle(c.line.copy(alpha = 0.8f * (1 - p)), pw * (0.12f + 0.25f * p), mic, style = Stroke(1.5.dp.toPx()))
    }

    // Watch in front on the right.
    val wr = min(w * 0.11f, h * 0.14f)
    val watch = Offset(w * 0.8f, h * 0.92f - wr * 1.6f)
    drawRoundRect(frame, Offset(watch.x - wr * 0.55f, watch.y - wr * 1.75f), Size(wr * 1.1f, wr * 3.5f), CornerRadius(wr * 0.3f))
    drawCircle(c.bg, wr * 1.08f, watch)
    drawCircle(glass, wr * 1.08f, watch)
    drawCircle(frame, wr * 1.08f, watch, style = stroke)
    rows(watch.x - wr * 0.62f, watch.y - wr * 0.3f, wr * 1.3f, wr * 0.6f, 2, arrived)

    // The dots on their way from the phone.
    val start = Offset(phone.x + pw * 0.85f, phone.y + ph * 0.18f)
    val toLaptop = Offset(screen.x + sw * 0.15f, screen.y + sh * 0.95f)
    val toWatch = Offset(watch.x - wr * 0.9f, watch.y - wr * 0.6f)
    val travel = ((ct - 1.5f) / 1.2f)
    if (travel in 0f..1.3f && reset == 0f) for (k in 0..2) {
        val s = (travel - k * 0.15f).coerceIn(0f, 1f)
        if (s <= 0f || s >= 1f) continue
        val a = sin(PI.toFloat() * s)
        drawCircle(c.line.copy(alpha = a), 3.5.dp.toPx(), bezier(start, Offset(w * 0.3f, h * 0.35f), toLaptop, s))
        drawCircle(c.line.copy(alpha = a), 3.5.dp.toPx(), bezier(start, Offset(w * 0.55f, h * 0.45f), toWatch, s))
    }
}

// Colours of the tokens and swipe actions, fixed like the avatars on page 2.
private val GREEN = Color(0xFF8CC9A6)
private val CORAL = Color(0xFFE59A7E)

/** A small icon in a square of side `s` around `at`: what a recognised token or a menu row stands for. */
private fun DrawScope.glyph(kind: Int, at: Offset, s: Float, color: Color) {
    val w = s * 0.12f
    when (kind) {
        // Calendar: a box with a header line and two rings.
        0 -> {
            drawRoundRect(color, Offset(at.x - s * 0.4f, at.y - s * 0.32f), Size(s * 0.8f, s * 0.7f), CornerRadius(s * 0.12f), style = Stroke(w))
            drawLine(color, Offset(at.x - s * 0.4f, at.y - s * 0.08f), Offset(at.x + s * 0.4f, at.y - s * 0.08f), w)
            for (k in listOf(-1, 1)) drawLine(color, Offset(at.x + k * s * 0.2f, at.y - s * 0.45f), Offset(at.x + k * s * 0.2f, at.y - s * 0.24f), w, StrokeCap.Round)
        }
        // Clock.
        1 -> {
            drawCircle(color, s * 0.4f, at, style = Stroke(w))
            drawLine(color, at, Offset(at.x, at.y - s * 0.24f), w, StrokeCap.Round)
            drawLine(color, at, Offset(at.x + s * 0.18f, at.y + s * 0.06f), w, StrokeCap.Round)
        }
        // Hash: the project.
        2 -> {
            for (k in listOf(-1, 1)) {
                drawLine(color, Offset(at.x + k * s * 0.14f - s * 0.06f, at.y + s * 0.38f), Offset(at.x + k * s * 0.14f + s * 0.06f, at.y - s * 0.38f), w, StrokeCap.Round)
                drawLine(color, Offset(at.x - s * 0.36f, at.y + k * s * 0.14f), Offset(at.x + s * 0.36f, at.y + k * s * 0.14f), w, StrokeCap.Round)
            }
        }
        // Exclamation mark: the priority.
        3 -> {
            drawLine(color, Offset(at.x, at.y - s * 0.38f), Offset(at.x, at.y + s * 0.1f), w * 1.3f, StrokeCap.Round)
            drawCircle(color, w * 0.8f, Offset(at.x, at.y + s * 0.34f))
        }
        // Microphone.
        4 -> {
            drawRoundRect(color, Offset(at.x - s * 0.15f, at.y - s * 0.42f), Size(s * 0.3f, s * 0.52f), CornerRadius(s * 0.15f))
            drawArc(color, 0f, 180f, false, Offset(at.x - s * 0.3f, at.y - s * 0.2f), Size(s * 0.6f, s * 0.5f), style = Stroke(w, cap = StrokeCap.Round))
            drawLine(color, Offset(at.x, at.y + s * 0.3f), Offset(at.x, at.y + s * 0.44f), w, StrokeCap.Round)
        }
        // Plus.
        5 -> {
            drawLine(color, Offset(at.x - s * 0.34f, at.y), Offset(at.x + s * 0.34f, at.y), w * 1.2f, StrokeCap.Round)
            drawLine(color, Offset(at.x, at.y - s * 0.34f), Offset(at.x, at.y + s * 0.34f), w * 1.2f, StrokeCap.Round)
        }
        // Tick.
        else -> {
            val mark = Path().apply {
                moveTo(at.x - s * 0.34f, at.y + s * 0.02f)
                lineTo(at.x - s * 0.08f, at.y + s * 0.28f)
                lineTo(at.x + s * 0.38f, at.y - s * 0.28f)
            }
            drawPath(mark, color, style = Stroke(w * 1.3f, cap = StrokeCap.Round))
        }
    }
}

/**
 * Page 4: a sentence is typed (or spoken) into the field, then the date, time, project and priority
 * lift out of it and land as chips below; only the title stays in the field.
 */
private fun DrawScope.typeIt(t: Float, c: IntroColors) {
    val w = size.width
    val h = size.height
    val cw = min(w * 0.88f, 340.dp.toPx())
    val fh = min(h * 0.2f, 62.dp.toPx())
    val left = (w - cw) / 2
    val top = h * 0.34f
    val cycle = 7f
    val ct = t % cycle
    val fade = 1f - ((ct - (cycle - 0.6f)) / 0.5f).coerceIn(0f, 1f)
    val corner = CornerRadius(fh * 0.3f)
    drawRoundRect(Color.Black.copy(alpha = 0.14f), Offset(left, top + 3.dp.toPx()), Size(cw, fh), corner)
    drawRoundRect(c.card, Offset(left, top), Size(cw, fh), corner)

    // Microphone at the end of the field, sounding while the sentence comes in.
    val mic = Offset(left + cw - fh * 0.5f, top + fh / 2)
    glyph(4, mic, fh * 0.42f, c.check)
    if (ct < 1.8f) for (k in 0..1) {
        val p = (ct * 1.4f + k / 2f) % 1f
        drawCircle(c.check.copy(alpha = 0.6f * (1 - p)), fh * (0.25f + 0.2f * p), mic, style = Stroke(1.4.dp.toPx()))
    }

    // Title and four tokens, as bars in the field.
    val pad = fh * 0.32f
    val barH = fh * 0.2f
    val gap = fh * 0.16f
    val avail = cw - pad - fh
    val widths = listOf(0.26f, 0.14f, 0.12f, 0.2f, 0.12f).map { it * avail * 0.95f }
    val colors = listOf(c.muted, c.line, c.line, GREEN, CORAL)
    val typed = ((ct - 0.2f) / 1.5f).coerceIn(0f, 1f) * (widths.sum() + gap * 4)
    val chipW = (cw - 3 * gap) / 4
    val chipH = fh * 0.62f
    val chipY = top + fh + fh * 0.75f
    var x = left + pad
    var shown = 0f
    for (i in widths.indices) {
        val bw = widths[i]
        val visible = ((typed - shown) / bw).coerceIn(0f, 1f)
        shown += bw + gap
        val y = top + fh / 2 - barH / 2
        if (i == 0) {
            drawRoundRect(colors[0].copy(alpha = 0.75f * fade), Offset(x, y), Size(bw * visible, barH), CornerRadius(barH / 2))
            x += bw + gap
            continue
        }
        val fly = Manta.ease((ct - (2.2f + (i - 1) * 0.35f)) / 0.7f)
        val from = Offset(x, y)
        val to = Offset(left + (i - 1) * (chipW + gap), chipY)
        val pos = Offset(from.x + (to.x - from.x) * fly, from.y + (to.y - from.y) * fly - fh * 0.5f * sin(PI.toFloat() * fly))
        val sz = Size(bw + (chipW - bw) * fly, barH + (chipH - barH) * fly)
        val color = colors[i]
        if (visible > 0f) {
            if (fly <= 0f) {
                drawRoundRect(color.copy(alpha = 0.9f * fade), pos, Size(bw * visible, barH), CornerRadius(barH / 2))
            } else {
                val r = CornerRadius(sz.height / 2)
                drawRoundRect(color.copy(alpha = (0.9f - 0.65f * fly) * fade), pos, sz, r)
                drawRoundRect(color.copy(alpha = fly * fade), pos, sz, r, style = Stroke(1.6.dp.toPx()))
                if (fly > 0.6f) {
                    val a = ((fly - 0.6f) / 0.4f) * fade
                    glyph(i - 1, Offset(pos.x + sz.height * 0.55f, pos.y + sz.height / 2), sz.height * 0.62f, c.ink.copy(alpha = a))
                    drawRoundRect(c.ink.copy(alpha = 0.55f * a), Offset(pos.x + sz.height * 1.05f, pos.y + sz.height * 0.42f), Size(sz.width - sz.height * 1.4f, sz.height * 0.16f), CornerRadius(sz.height * 0.08f))
                }
            }
        }
        x += bw + gap
    }
    // The cursor blinks after the last typed letter while typing.
    if (ct < 2.2f && (ct * 2.5f).toInt() % 2 == 0) {
        val cx = left + pad + min(typed, widths.sum() + gap * 4) + 2.dp.toPx()
        drawLine(c.check, Offset(cx, top + fh * 0.28f), Offset(cx, top + fh * 0.72f), 1.6.dp.toPx())
    }
}

/**
 * Page 5: a card is swiped right and ticked off, the next swiped left to another day, then a long
 * press selects two of them.
 */
private fun DrawScope.gestures(t: Float, c: IntroColors) {
    val w = size.width
    val h = size.height
    val cw = min(w * 0.82f, 320.dp.toPx())
    val ch = min(h * 0.18f, 58.dp.toPx())
    val gap = ch * 0.3f
    val left = (w - cw) / 2
    val top = h * 0.5f - (3 * ch + 2 * gap) / 2
    val cycle = 8f
    val ct = t % cycle
    val reset = ((ct - (cycle - 0.6f)) / 0.5f).coerceIn(0f, 1f)
    fun swipe(start: Float) = Manta.ease((ct - start) / 0.6f) - Manta.ease((ct - start - 0.9f) / 0.4f)
    val right = swipe(0.5f)
    val leftSwipe = swipe(2.4f)
    val ticked = (if (ct > 1.2f) 1f else 0f) * (1 - reset)
    val pressAt = 4.4f
    val press = ((ct - pressAt) / 0.6f).coerceIn(0f, 1f)
    val selected = (if (ct > pressAt + 0.6f) 1f else 0f) * (1 - reset)
    val second = (if (ct > pressAt + 1.3f) 1f else 0f) * (1 - reset)
    val bars = listOf(0.5f, 0.4f, 0.46f)
    for (i in 0..2) {
        val y = top + i * (ch + gap)
        val corner = CornerRadius(ch * 0.3f)
        val dx = when (i) {
            0 -> right * cw * 0.36f
            1 -> -leftSwipe * cw * 0.36f
            else -> 0f
        }
        // What lies behind the card while it is swiped.
        if (dx != 0f) {
            val bg = if (dx > 0) GREEN else c.line
            drawRoundRect(bg, Offset(left, y), Size(cw, ch), corner)
            val icon = if (dx > 0) Offset(left + ch * 0.55f, y + ch / 2) else Offset(left + cw - ch * 0.55f, y + ch / 2)
            glyph(if (dx > 0) 6 else 0, icon, ch * 0.45f, c.bg)
        }
        val isSelected = (i == 2 && selected > 0f) || (i == 1 && second > 0f)
        translate(left = dx) {
            drawRoundRect(Color.Black.copy(alpha = 0.14f), Offset(left, y + 3.dp.toPx()), Size(cw, ch), corner)
            drawRoundRect(c.card, Offset(left, y), Size(cw, ch), corner)
            if (isSelected) {
                drawRoundRect(c.check.copy(alpha = 0.18f), Offset(left, y), Size(cw, ch), corner)
                drawRoundRect(c.check, Offset(left, y), Size(cw, ch), corner, style = Stroke(2.dp.toPx()))
            }
            val check = Offset(left + ch * 0.52f, y + ch / 2)
            val r = ch * 0.21f
            val done = i == 0 && ticked > 0f
            if (done || isSelected) {
                drawCircle(c.check, r, check)
                glyph(6, check, r * 1.4f, c.card)
            } else {
                drawCircle(c.check.copy(alpha = 0.8f), r, check, style = Stroke(2.dp.toPx()))
            }
            val textX = left + ch * 1.0f
            val barW = cw * bars[i]
            val barH = ch * 0.15f
            val ink = c.muted.copy(alpha = if (done) 0.3f else 0.55f)
            drawRoundRect(ink, Offset(textX, y + ch * 0.32f), Size(barW, barH), CornerRadius(barH / 2))
            drawRoundRect(ink.copy(alpha = ink.alpha * 0.5f), Offset(textX, y + ch * 0.58f), Size(barW * 0.55f, barH * 0.75f), CornerRadius(barH / 2))
            if (done) drawLine(c.muted.copy(alpha = 0.7f), Offset(textX - 2.dp.toPx(), y + ch * 0.32f + barH / 2), Offset(textX + barW + 4.dp.toPx(), y + ch * 0.32f + barH / 2), 1.6.dp.toPx())
            // The postponed card now carries another day.
            if (i == 1 && ct > 3.3f && reset < 1f) glyph(0, Offset(left + cw - ch * 0.5f, y + ch / 2), ch * 0.42f, c.check.copy(alpha = ((ct - 3.3f) / 0.3f).coerceIn(0f, 1f) * (1 - reset)))
        }
    }
    // The finger: follows the swipes, then rests on the last card and presses.
    val finger = when {
        ct < 2.2f -> Offset(left + cw * 0.55f + right * cw * 0.36f, top + ch * 0.62f)
        ct < pressAt - 0.3f -> Offset(left + cw * 0.55f - leftSwipe * cw * 0.36f, top + ch + gap + ch * 0.62f)
        ct < pressAt + 1.2f -> Offset(left + cw * 0.6f, top + 2 * (ch + gap) + ch * 0.62f)
        else -> Offset(left + cw * 0.6f, top + ch + gap + ch * 0.62f)
    }
    val showFinger = (right > 0.02f || leftSwipe > 0.02f || (ct in (pressAt - 0.2f)..(pressAt + 1.6f))) && reset == 0f
    if (showFinger) {
        drawCircle(c.ink.copy(alpha = 0.35f), ch * 0.26f, finger)
        drawCircle(c.ink.copy(alpha = 0.7f), ch * 0.26f, finger, style = Stroke(1.5.dp.toPx()))
        if (press in 0.01f..0.99f) drawCircle(c.ink.copy(alpha = 0.6f * (1 - press)), ch * (0.3f + 0.5f * press), finger, style = Stroke(2.dp.toPx()))
    }
    // The bar for the selection slides in below.
    if (selected > 0f) {
        val bw = cw * 0.62f
        val bh = ch * 0.62f
        val slide = Manta.ease((ct - pressAt - 0.6f) / 0.4f)
        val y = top + 3 * ch + 2 * gap + gap * 1.2f + (1 - slide) * bh
        val x = w / 2 - bw / 2
        drawRoundRect(c.ink.copy(alpha = 0.92f * slide), Offset(x, y), Size(bw, bh), CornerRadius(bh / 2))
        for (k in 0..2) glyph(listOf(6, 0, 3)[k], Offset(x + bw * (0.25f + 0.25f * k), y + bh / 2), bh * 0.5f, c.bg.copy(alpha = slide))
    }
}

/**
 * Page 6: a long press on the app icon opens its menu and "Aufgabe sprechen" listens; on the watch a
 * spoken comma splits one line into two tasks.
 */
private fun DrawScope.shortcuts(t: Float, c: IntroColors) {
    val w = size.width
    val h = size.height
    val stroke = Stroke(2.2.dp.toPx())
    val frame = c.ink.copy(alpha = 0.9f)
    val glass = c.ink.copy(alpha = 0.08f)
    val cycle = 7f
    val ct = t % cycle
    val reset = ((ct - (cycle - 0.6f)) / 0.5f).coerceIn(0f, 1f)

    // Phone with a home screen.
    val pw = min(w * 0.42f, h * 0.5f)
    val ph = pw * 1.75f
    val phone = Offset(w * 0.36f - pw / 2, h * 0.5f - ph / 2)
    drawRoundRect(glass, phone, Size(pw, ph), CornerRadius(pw * 0.12f))
    drawRoundRect(frame, phone, Size(pw, ph), CornerRadius(pw * 0.12f), style = stroke)
    val icon = pw * 0.17f
    val step = pw * 0.27f
    val gridX = phone.x + pw / 2 - step
    val gridY = phone.y + ph * 0.58f
    for (row in 0..1) for (col in 0..2) {
        val center = Offset(gridX + col * step, gridY + row * step)
        val mine = row == 0 && col == 1
        drawRoundRect(if (mine) c.line else c.ink.copy(alpha = 0.22f), Offset(center.x - icon / 2, center.y - icon / 2), Size(icon, icon), CornerRadius(icon * 0.28f))
    }
    val app = Offset(gridX + step, gridY)
    val press = ((ct - 0.5f) / 0.7f).coerceIn(0f, 1f)
    if (press in 0.01f..0.99f) drawCircle(c.ink.copy(alpha = 0.6f * (1 - press)), icon * (0.6f + 0.6f * press), app, style = Stroke(2.dp.toPx()))
    // The shortcut menu grows out of the icon.
    val open = Manta.ease((ct - 1.1f) / 0.4f) * (1 - reset)
    if (open > 0f) {
        val mw = pw * 0.78f
        val rowH = pw * 0.17f
        val mh = rowH * 3 + rowH * 0.4f
        val origin = Offset(app.x - mw / 2, app.y - icon * 0.7f - mh * open)
        drawRoundRect(Color.Black.copy(alpha = 0.14f * open), origin + Offset(0f, 3.dp.toPx()), Size(mw, mh * open), CornerRadius(rowH * 0.3f))
        drawRoundRect(c.card.copy(alpha = open), origin, Size(mw, mh * open), CornerRadius(rowH * 0.3f))
        if (open > 0.9f) for (k in 0..2) {
            val ry = origin.y + rowH * 0.2f + rowH * k + rowH / 2
            val hot = k == 0 && ct > 2.0f
            if (hot) drawRoundRect(c.check.copy(alpha = 0.16f), Offset(origin.x + rowH * 0.12f, ry - rowH * 0.45f), Size(mw - rowH * 0.24f, rowH * 0.9f), CornerRadius(rowH * 0.25f))
            glyph(listOf(4, 5, 0)[k], Offset(origin.x + rowH * 0.55f, ry), rowH * 0.55f, c.check)
            drawRoundRect(c.muted.copy(alpha = 0.55f), Offset(origin.x + rowH * 1.0f, ry - rowH * 0.08f), Size(mw * (0.5f - 0.08f * k), rowH * 0.16f), CornerRadius(rowH * 0.08f))
            if (hot && ct < 3.6f) for (j in 0..1) {
                val p = ((ct - 2.0f) * 1.4f + j / 2f) % 1f
                drawCircle(c.check.copy(alpha = 0.6f * (1 - p)), rowH * (0.3f + 0.3f * p), Offset(origin.x + rowH * 0.55f, ry), style = Stroke(1.4.dp.toPx()))
            }
        }
    }

    // Watch on the right: one spoken line, split at the comma into two tasks.
    val wr = min(w * 0.14f, h * 0.17f)
    val watch = Offset(w * 0.8f, h * 0.52f)
    drawRoundRect(frame, Offset(watch.x - wr * 0.55f, watch.y - wr * 1.75f), Size(wr * 1.1f, wr * 3.5f), CornerRadius(wr * 0.3f))
    drawCircle(c.bg, wr * 1.08f, watch)
    drawCircle(glass, wr * 1.08f, watch)
    drawCircle(frame, wr * 1.08f, watch, style = stroke)
    val heard = ((ct - 3.4f) / 0.6f).coerceIn(0f, 1f) * (1 - reset)
    val split = Manta.ease((ct - 4.4f) / 0.5f) * (1 - reset)
    val bar = wr * 0.16f
    val partW = wr * 0.55f
    if (heard > 0f) {
        val y0 = watch.y
        val a = Offset(watch.x - partW - wr * 0.05f, y0 - split * wr * 0.32f)
        val b = Offset(watch.x + wr * 0.05f - split * (partW + wr * 0.1f), y0 + split * wr * 0.32f)
        val leftW = partW * min(1f, heard * 2f)
        val rightW = partW * ((heard * 2f - 1f).coerceIn(0f, 1f))
        if (split > 0f) for (o in listOf(a, b)) drawCircle(c.line.copy(alpha = split), bar * 0.9f, Offset(o.x - bar * 1.4f, o.y), style = Stroke(1.3.dp.toPx()))
        drawRoundRect(c.line, Offset(a.x, a.y - bar / 2), Size(leftW, bar), CornerRadius(bar / 2))
        drawRoundRect(c.line, Offset(b.x, b.y - bar / 2), Size(rightW, bar), CornerRadius(bar / 2))
        // The comma between the two halves, gone once they are two tasks.
        if (split < 1f && rightW > 0f) {
            val cm = Offset(watch.x - wr * 0.025f, y0 + bar * 0.3f)
            drawCircle(c.ink.copy(alpha = 1 - split), bar * 0.35f, cm)
            drawLine(c.ink.copy(alpha = 1 - split), cm, Offset(cm.x - bar * 0.2f, cm.y + bar * 0.6f), bar * 0.3f, StrokeCap.Round)
        }
    }
}

/** Page 7: the own little house with the server inside, the manta circling it. */
private fun DrawScope.yours(t: Float, c: IntroColors, variant: MantaVariant) {
    val w = size.width
    val h = size.height
    val hw = min(w * 0.42f, h * 0.5f)
    val body = hw * 0.62f
    val roof = hw * 0.42f
    val floor = h * 0.86f
    val x0 = w / 2 - hw / 2
    val bodyTop = floor - body

    // A few stars twinkle around.
    for (i in 0 until 6) {
        val sx = w * ((0.12f + i * 0.157f) % 0.9f + 0.05f)
        val sy = h * (0.12f + 0.3f * ((i * 0.61f) % 1f))
        val a = 0.25f + 0.5f * (0.5f + 0.5f * sin(t * 1.7f + i * 1.9f))
        val r = (3f + (i % 3)).dp.toPx()
        drawLine(c.line.copy(alpha = a), Offset(sx - r, sy), Offset(sx + r, sy), 1.5.dp.toPx(), StrokeCap.Round)
        drawLine(c.line.copy(alpha = a), Offset(sx, sy - r), Offset(sx, sy + r), 1.5.dp.toPx(), StrokeCap.Round)
    }

    val orbit = Offset(w / 2, floor - body * 0.75f)
    val rx = min(w * 0.42f, hw * 1.05f)
    val ry = body * 0.55f
    val a = t * 0.55f
    val behind = sin(a) < 0f
    val pos = Offset(orbit.x + rx * cos(a), orbit.y + ry * sin(a))
    val heading = Math.toDegrees(atan2(ry * cos(a), -rx * sin(a)).toDouble()).toFloat()
    val mw = hw * 0.55f * (0.85f + 0.15f * sin(a))
    if (behind) manta(variant, pos, mw, heading, t, c, alpha = 0.55f)

    val stroke = Stroke(2.4.dp.toPx(), join = androidx.compose.ui.graphics.StrokeJoin.Round)
    val house = Path().apply {
        moveTo(x0, floor)
        lineTo(x0, bodyTop)
        lineTo(w / 2, bodyTop - roof)
        lineTo(x0 + hw, bodyTop)
        lineTo(x0 + hw, floor)
        close()
    }
    drawPath(house, c.bg)
    drawPath(house, c.ink.copy(alpha = 0.07f))
    drawPath(house, c.ink.copy(alpha = 0.9f), style = stroke)
    // The server: a small box with blinking lights.
    val bw = hw * 0.44f
    val bh = body * 0.6f
    val box = Offset(w / 2 - bw / 2, floor - bh - body * 0.14f)
    drawRoundRect(c.ink.copy(alpha = 0.14f), box, Size(bw, bh), CornerRadius(5.dp.toPx()))
    drawRoundRect(c.ink.copy(alpha = 0.8f), box, Size(bw, bh), CornerRadius(5.dp.toPx()), style = Stroke(1.6.dp.toPx()))
    for (k in 0..2) {
        val sy = box.y + bh * (0.22f + 0.28f * k)
        drawLine(c.soft.copy(alpha = 0.7f), Offset(box.x + bw * 0.14f, sy), Offset(box.x + bw * 0.6f, sy), 1.6.dp.toPx(), StrokeCap.Round)
        val on = 0.35f + 0.65f * (0.5f + 0.5f * sin(t * (2.2f + k * 0.9f) + k * 2f))
        drawCircle(c.line.copy(alpha = on), bw * 0.06f, Offset(box.x + bw * 0.8f, sy))
    }
    // A heart in the gable.
    val heart = Offset(w / 2, bodyTop - roof * 0.42f)
    val s = roof * 0.16f * (1f + 0.06f * sin(t * 3f))
    val path = Path().apply {
        moveTo(heart.x, heart.y + s * 0.9f)
        cubicTo(heart.x - s * 1.6f, heart.y - s * 0.1f, heart.x - s * 0.7f, heart.y - s * 1.2f, heart.x, heart.y - s * 0.35f)
        cubicTo(heart.x + s * 0.7f, heart.y - s * 1.2f, heart.x + s * 1.6f, heart.y - s * 0.1f, heart.x, heart.y + s * 0.9f)
        close()
    }
    drawPath(path, c.line)

    if (!behind) manta(variant, pos, mw, heading, t, c)
}

/** Two slow waves at the bottom of the screen, as in the header (D-106). */
private fun DrawScope.introWaves(t: Float, c: IntroColors) {
    fun wave(base: Float, amplitude: Float, wavelength: Float, shift: Float): Path = Path().apply {
        moveTo(0f, size.height)
        var x = 0f
        while (x <= size.width + 6f) {
            lineTo(x, base + amplitude * sin(2 * PI.toFloat() * (x / wavelength + shift)))
            x += 6f
        }
        lineTo(size.width, size.height)
        close()
    }
    drawPath(wave(size.height * 0.45f, size.height * 0.07f, size.width * 1.1f, t * 0.03f), c.ink.copy(alpha = 0.045f))
    val front = wave(size.height * 0.62f, size.height * 0.06f, size.width * 1.4f, 0.5f - t * 0.02f)
    drawPath(front, c.ink.copy(alpha = 0.05f))
    drawPath(front, c.line.copy(alpha = 0.4f), style = Stroke(1.dp.toPx()))
}
