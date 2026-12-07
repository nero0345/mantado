package org.familytasks.app.ui

import androidx.compose.ui.geometry.Offset
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The manta (D-117) reads the same manta.json as the web client and moves the same way. */
class MantaTest {
    @Test
    fun readsTheSharedVariantsWithNachtschwarzAsDefault() {
        assertEquals(
            listOf("nacht", "riff", "aquarell", "schatten", "mantado", "lagune", "weiss", "tiefsee", "linie", "origami", "bauhaus"),
            Manta.variants.map { it.id },
        )
        assertEquals("nacht", Manta.variant(null).id)
        assertEquals("nacht", Manta.variant("gibt-es-nicht").id)
        assertEquals("origami", Manta.variant("origami").id)
        assertEquals("#070b0f", Manta.variant("nacht").dark["#141c24"])
    }

    @Test
    fun foldsOnlyTheWings() {
        assertEquals(-10f, Manta.warpY(-10f, 0.7f))
        assertEquals(17f, Manta.warpY(17f, 0.7f))
        assertEquals(-(17f + 44f * 0.7f), Manta.warpY(-61f, 0.7f), 0.001f)
        assertEquals(1f, Manta.wingSpread(0f), 0.0001f)
        assertEquals(0.7f, Manta.wingSpread(1.7f), 0.0001f)
    }

    @Test
    fun glidesThroughTheHeaderFromOutsideToOutside() {
        val g = Manta.headerGlide(400f, 100f, 80f)
        assertEquals(-80f, g.at(0f).x)
        assertEquals(480f, g.at(1f).x, 0.001f)
        // Rises and sinks visibly on a wide screen too, never steeper than the wave allows.
        for (width in listOf(400f, 904f, 2400f)) {
            val angles = (0..400).map { Manta.headerGlide(width, 87f, 80f).angle(it / 400f) }
            assertTrue(angles.max() > 12.5f)
            assertTrue(angles.min() < -12.5f)
            assertTrue(angles.maxOf { kotlin.math.abs(it) } <= Math.toDegrees(Manta.HEADER_WAVE_SLOPE.toDouble()) + 0.01)
        }
        assertEquals(0f, Manta.ease(0f))
        assertEquals(1f, Manta.ease(1f))
        assertEquals(0.5f, Manta.ease(0.5f), 0.0001f)
    }

    @Test
    fun crossesTheScreenFromChangingSides() {
        val random = Random(7)
        val sides = mutableSetOf<String>()
        repeat(40) {
            val g = Manta.randomGlide(400f, 800f, 150f, random)
            fun outside(p: Offset) = p.x < 0 || p.x > 400 || p.y < 0 || p.y > 800
            assertTrue(outside(g.from))
            assertTrue(outside(g.to))
            sides += when {
                g.from.x < 0 -> "left"
                g.from.x > 400 -> "right"
                g.from.y < 0 -> "top"
                else -> "bottom"
            }
        }
        assertEquals(4, sides.size)
    }

    @Test
    fun crossesAfterEveryTenthTaskTickedOffFaintly() {
        assertFalse(Manta.earnsManta(0))
        assertFalse(Manta.earnsManta(9))
        assertTrue(Manta.earnsManta(10))
        assertFalse(Manta.earnsManta(11))
        assertTrue(Manta.earnsManta(20))
        assertFalse(Manta.surpriseOpacity(0f) > 0f)
        assertEquals(0.4f, Manta.surpriseOpacity(0.5f), 0.0001f)
        assertEquals(0f, Manta.surpriseOpacity(1f), 0.0001f)
    }
}
