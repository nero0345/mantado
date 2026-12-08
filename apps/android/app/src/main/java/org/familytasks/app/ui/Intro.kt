package org.familytasks.app.ui

// Introduction on the first start (D-137): four short pages before the login that say what Mantado
// is for and what sets it apart. Each page has a small moving drawing on the blue of the header:
// the manta gliding, ticks popping on cards, dots syncing between devices, the manta circling the
// house. With animations switched off everything stands still. Shown once; "Mehr › Einführung
// ansehen" brings it back.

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

/** Page 4: the own little house with the server inside, the manta circling it. */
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
