package org.familytasks.app.ui

// Date formats in the app's language (D-115). Getters and functions, not stored formatters: the
// language can change while the process lives on.

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang

/** A pattern for German and one for English, with the matching locale. */
fun datePattern(de: String, en: String): DateTimeFormatter =
    DateTimeFormatter.ofPattern(if (I18n.lang == Lang.DE) de else en, I18n.locale)

/** "Samstag, 5. Dezember" / "Saturday 5 December" */
fun longDate(date: LocalDate): String = date.format(datePattern("EEEE, d. MMMM", "EEEE d MMMM"))
