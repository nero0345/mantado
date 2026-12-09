package org.familytasks.app.ui

import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

/** The introduction on the first start (D-137). */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class IntroTest {
    private fun scene(page: Int, t: Float, theme: ColorTheme, variant: MantaVariant = Manta.variant(null)): Bitmap {
        val image = ImageBitmap(360, 300)
        CanvasDrawScope().draw(Density(2.5f), LayoutDirection.Ltr, Canvas(image), Size(360f, 300f)) {
            drawIntroScene(page, t, IntroColors.of(theme), variant)
        }
        return image.asAndroidBitmap()
    }

    private fun pixels(b: Bitmap) = IntArray(b.width * b.height).also { b.getPixels(it, 0, b.width, 0, 0, b.width, b.height) }

    @Test
    fun comesOnlyBeforeTheFirstLogin() {
        assertTrue(Intro.pending(seen = false, loggedIn = false))
        assertFalse(Intro.pending(seen = true, loggedIn = false))
        // Updated from an older version: already logged in, so no introduction.
        assertFalse(Intro.pending(seen = false, loggedIn = true))
    }

    @Test
    fun hasSevenPagesInBothLanguages() {
        assertEquals(7, Intro.pages.size)
        for (p in Intro.pages) {
            assertNotEquals(p.title, I18n.translate(Lang.EN, p.title))
            assertNotEquals(p.text, I18n.translate(Lang.EN, p.text))
        }
    }

    @Test
    fun drawsEveryPageInEverySchemeAndMoves() {
        for (theme in Themes.all) {
            for (page in Intro.pages.indices) {
                val a = pixels(scene(page, 1.2f, theme))
                val b = pixels(scene(page, 2.9f, theme))
                val drawn = a.count { AndroidColor.alpha(it) > 0 }
                assertTrue("page $page on ${theme.id}: $drawn pixels", drawn > 2_000)
                assertFalse("page $page on ${theme.id} does not move", a.contentEquals(b))
            }
        }
    }

    @Test
    fun drawsWithEveryManta() {
        val theme = Themes.resolve("dark", true)
        for (variant in Manta.variants) for (page in listOf(0, 1, 6)) scene(page, 4f, theme, variant)
    }
}
