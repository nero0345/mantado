package org.familytasks.app.ui

// Colour scheme (D-114, D-118), language (D-115) and manta (D-117) of this device. Stored in the "ui"
// preferences like the other view settings.

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import androidx.compose.runtime.compositionLocalOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.N_
import org.familytasks.wearlink.tr

enum class LangChoice(val key: String) {
    SYSTEM("system"),
    DE("de"),
    EN("en"),
    ;

    /** Each language in its own name, so it can be found whatever the app shows. */
    val label: String get() = when (this) {
        SYSTEM -> tr("Wie System")
        DE -> Lang.DE.label
        EN -> Lang.EN.label
    }

    fun resolve(systemTag: String?): Lang = when (this) {
        SYSTEM -> Lang.forTag(systemTag)
        DE -> Lang.DE
        EN -> Lang.EN
    }

    companion object {
        fun of(key: String?): LangChoice = entries.firstOrNull { it.key == key } ?: SYSTEM
    }
}

/** Language of the phone itself, not of this app's (possibly overridden) resources. */
fun systemLanguageTag(): String = Resources.getSystem().configuration.locales[0].toLanguageTag()

class Appearance(context: Context) {
    private val prefs = context.getSharedPreferences("ui", Context.MODE_PRIVATE)
    private val _theme = MutableStateFlow(Themes.choice(prefs.getString(KEY, null)))
    /** [Themes.SYSTEM] or the id of a colour scheme (D-118). */
    val theme: StateFlow<String> = _theme

    fun setTheme(choice: String) {
        prefs.edit().putString(KEY, choice).apply()
        _theme.value = choice
    }

    private val _manta = MutableStateFlow(Manta.variant(prefs.getString(MANTA_KEY, null)).id)
    /** Which manta shows up on this device (D-117). */
    val manta: StateFlow<String> = _manta

    fun setManta(id: String) {
        prefs.edit().putString(MANTA_KEY, id).apply()
        _manta.value = id
    }

    /** Read once at start; a change recreates the screens (MantadoApp.setLanguage). */
    var language: LangChoice
        get() = LangChoice.of(prefs.getString(LANG_KEY, null))
        set(value) = prefs.edit().putString(LANG_KEY, value.key).apply()

    private companion object {
        const val KEY = "theme"
        const val LANG_KEY = "lang"
        const val MANTA_KEY = "manta"
    }
}

/** A context whose resources use this app's language: date pickers and formats follow it. */
fun Context.withAppLanguage(): Context {
    val config = Configuration(resources.configuration)
    config.setLocale(I18n.locale)
    return createConfigurationContext(config)
}

/** Whether the app is dark right now; use this instead of isSystemInDarkTheme(). */
val LocalDarkTheme = compositionLocalOf { false }
