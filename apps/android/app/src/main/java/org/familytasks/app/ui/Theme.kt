package org.familytasks.app.ui

// Colours and type from docs/DESIGN.md; the colour schemes are in Themes.kt (D-118).

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import org.familytasks.app.app
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

@Immutable
data class ExtraColors(val warning: Color, val success: Color, val info: Color, val danger: Color, val subtle: Color)

val LocalExtraColors = staticCompositionLocalOf {
    ExtraColors(Color(0xFFB7791F), Color(0xFF2F8A4E), Color(0xFF3B7DBF), Color(0xFFC2412D), Color(0xFF7A8896))
}

private val typography = Typography().let {
    it.copy(
        titleLarge = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
        titleMedium = TextStyle(fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
        bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 21.sp),
        bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
        labelSmall = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    )
}

@Composable
fun MantadoTheme(content: @Composable () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val choice by context.app.appearance.theme.collectAsState()
    val theme = Themes.resolve(choice, isSystemInDarkTheme())
    val dark = theme.dark
    // Navigation bar icons follow the app, not the system (D-114); the status bar does that in LightStatusBarIcons.
    val view = androidx.compose.ui.platform.LocalView.current
    if (!view.isInEditMode) androidx.compose.runtime.SideEffect {
        (view.context as? android.app.Activity)?.window?.let {
            androidx.core.view.WindowCompat.getInsetsController(it, view).isAppearanceLightNavigationBars = !dark
        }
    }
    val extra = ExtraColors(theme["warning"], theme["success"], theme["info"], theme["danger"], theme["text-subtle"])
    val colors = androidx.compose.runtime.remember(theme) { theme.materialColors() }
    androidx.compose.runtime.CompositionLocalProvider(
        LocalExtraColors provides extra, LocalDarkTheme provides dark, LocalColorTheme provides theme,
    ) {
        MaterialTheme(colorScheme = colors, typography = typography, content = content)
    }
}

/** Same palette and fallback as the web client (apps/web/src/lib/format.ts). */
val TOPIC_COLORS = listOf("#22706A", "#3B7DBF", "#7A5BC7", "#C2417A", "#C2412D", "#D08A1E", "#6B8E23", "#6B7280")

fun colorForId(id: String): String {
    var h = 0L
    for (c in id) h = (h * 31 + c.code) and 0xFFFFFFFFL
    return TOPIC_COLORS[(h % TOPIC_COLORS.size).toInt()]
}

fun parseHexColor(hex: String): androidx.compose.ui.graphics.Color =
    runCatching { androidx.compose.ui.graphics.Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(androidx.compose.ui.graphics.Color(0xFF35628A))

/** A project or label colour for display: lighter on dark schemes so it stays visible (D-171). */
@androidx.compose.runtime.Composable
fun shownColor(hex: String): androidx.compose.ui.graphics.Color =
    parseHexColor(if (LocalDarkTheme.current) org.familytasks.wearlink.Colors.darkVariant(hex) else hex)

@androidx.compose.runtime.Composable
fun topicColor(topic: org.familytasks.app.core.Topic?): androidx.compose.ui.graphics.Color? =
    topic?.let { shownColor(it.color ?: colorForId(it.id)) }
