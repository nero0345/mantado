package org.familytasks.wearlink

// Languages (D-115), the Kotlin side of packages/shared/src/i18n.ts. German is the source: the
// German text is the key, packages/shared/i18n/mantado.en.json (a Java resource of this module)
// maps it to English. Phone and watch use it; a missing entry falls back to German.

import java.util.Locale
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

enum class Lang(val code: String, val label: String) {
    DE("de", "Deutsch"),
    EN("en", "English"),
    ;

    /** Formatting: 24-hour clock and day before month in both languages. */
    val locale: Locale get() = if (this == DE) Locale.GERMANY else Locale.UK

    companion object {
        fun of(code: String?): Lang? = entries.firstOrNull { it.code == code }

        /** German for German devices, English for everything else. */
        fun forTag(tag: String?): Lang = if (tag?.lowercase()?.startsWith("de") == true) DE else EN
    }
}

object I18n {
    /** Language of this app; set at start and when the user picks another one. */
    @Volatile
    var lang: Lang = Lang.DE

    private val catalogs: Map<Lang, Map<String, String>> by lazy {
        val text = I18n::class.java.getResourceAsStream("/mantado.en.json")?.use { it.readBytes().decodeToString() } ?: "{}"
        mapOf(Lang.EN to Json.parseToJsonElement(text).jsonObject.mapValues { it.value.jsonPrimitive.content })
    }

    private val placeholder = Regex("""\{(\w+)\}""")

    fun translate(lang: Lang, text: String, vararg params: Pair<String, Any?>): String {
        val out = catalogs[lang]?.get(text) ?: text
        if (params.isEmpty()) return out
        val values = params.toMap()
        return placeholder.replace(out) { m -> if (m.groupValues[1] in values) values[m.groupValues[1]].toString() else m.value }
    }

    val locale: Locale get() = lang.locale
}

/** The text in this app's language, with {name} placeholders filled in. */
fun tr(text: String, vararg params: Pair<String, Any?>): String = I18n.translate(I18n.lang, text, *params)

/** Marks a text for translation without translating it yet (tables built once); translate with tr(). */
@Suppress("FunctionName")
fun N_(text: String): String = text
