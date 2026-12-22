package org.familytasks.app.ui

// Colour schemes (D-114, D-118) from packages/shared/themes/themes.json (a Java resource), the same
// file the web client reads. The keys are the web's CSS variables; MantadoTheme maps them onto
// Material roles.

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class ColorTheme(val id: String, val name: String, val dark: Boolean, val colors: Map<String, String>) {
    /** A colour by its web name, e.g. "header-bg". */
    operator fun get(key: String): Color = Themes.parse(colors.getValue(key))
}

@Serializable
data class ThemeDefaults(val light: String, val dark: String)

@Serializable
data class ThemeData(val default: ThemeDefaults, val themes: List<ColorTheme>)

object Themes {
    /** Follow the light or dark setting of the phone; anything else is a scheme id. */
    const val SYSTEM = "system"

    val data: ThemeData by lazy {
        val text = Themes::class.java.getResourceAsStream("/themes.json")!!.use { it.readBytes().decodeToString() }
        Json { ignoreUnknownKeys = true }.decodeFromString(ThemeData.serializer(), text)
    }
    val all: List<ColorTheme> get() = data.themes

    fun byId(id: String?): ColorTheme? = all.firstOrNull { it.id == id }

    /** The scheme for a choice, given whether the phone is dark right now. */
    fun resolve(choice: String?, systemDark: Boolean): ColorTheme =
        byId(choice) ?: byId(if (systemDark) data.default.dark else data.default.light)!!

    /** A stored choice that still exists, else [SYSTEM]. */
    fun choice(key: String?): String = if (byId(key) != null) key!! else SYSTEM

    /** "#rrggbb" or "#rrggbbaa", the CSS order. */
    fun parse(hex: String): Color {
        val v = hex.removePrefix("#").toLong(16)
        return if (hex.length == 9) {
            Color(((v and 0xFF) shl 24 or (v shr 8)).toInt())
        } else {
            Color((0xFF000000 or v).toInt())
        }
    }
}

/** Material colours for a scheme; the roles match what Light and Dark used before D-118. */
fun ColorTheme.materialColors(): ColorScheme {
    val c = this
    val base = if (dark) darkColorScheme() else lightColorScheme()
    // In the dark schemes nav-active is nearly the colour of the bars and dialogs; what is chosen
    // is lifted with the primary colour, by the same share as in the web client (D-190).
    val chosen = if (dark) lerp(c["nav-active"], c["primary"], 0.22f) else c["nav-active"]
    return base.copy(
        primary = c["primary"],
        onPrimary = c["on-primary"],
        primaryContainer = c["primary-soft"],
        onPrimaryContainer = c["primary-strong"],
        // Material's own secondary and tertiary are purple; the label of the active tab uses secondary.
        secondary = c["primary"],
        onSecondary = c["on-primary"],
        tertiary = c["info"],
        onTertiary = c["on-primary"],
        tertiaryContainer = c["primary-soft"],
        onTertiaryContainer = c["primary-strong"],
        surfaceTint = c["primary"],
        surfaceBright = c["surface"],
        surfaceDim = c["bg"],
        inverseSurface = c["text"],
        inverseOnSurface = c["bg"],
        onError = c["on-primary"],
        onErrorContainer = c["danger"],
        secondaryContainer = chosen,
        onSecondaryContainer = c["on-nav-active"],
        background = c["bg"],
        onBackground = c["text"],
        surface = c["bg"],
        onSurface = c["text"],
        surfaceContainerLowest = c["surface"],
        surfaceContainerLow = c["surface"],
        surfaceContainer = c["surface-2"],
        // Dialogs and pickers: on surface-2 the frames of chips would not show.
        surfaceContainerHigh = c["surface"],
        surfaceContainerHighest = c["surface-3"],
        surfaceVariant = c["surface-2"],
        onSurfaceVariant = c["text-muted"],
        outline = c["outline"],
        outlineVariant = c["border"],
        error = c["danger"],
        errorContainer = c["danger-soft"],
        inversePrimary = c["primary-strong"],
        scrim = c["overlay"],
    )
}

/** The scheme in use, for colours Material has no role for (the blue header, the manta). */
val LocalColorTheme = staticCompositionLocalOf { Themes.resolve(null, false) }
