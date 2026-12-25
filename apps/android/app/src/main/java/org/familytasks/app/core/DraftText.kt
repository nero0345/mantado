package org.familytasks.app.core

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.setValue

/**
 * Text being edited next to its saved value (D-207). Saving trims, and a sync can bring a new value
 * at any moment: neither may change what is being typed.
 */
class DraftText(text: String, private var saved: String = text) {
    var text by mutableStateOf(text)

    /** Whether something typed still has to be saved. */
    val unsaved: Boolean get() = text.trim() != saved.trim()

    /** The stored value changed: it shows, unless it is this text anyway or there is unsaved typing. */
    fun onStored(value: String) {
        if (!unsaved && value.trim() != text.trim()) text = value
        saved = value
    }

    /** The text to save now, or null when there is nothing to save. */
    fun take(): String? = if (unsaved) text.also { saved = it } else null

    companion object {
        val Saver = listSaver<DraftText, String>({ listOf(it.text, it.saved) }, { DraftText(it[0], it[1]) })
    }
}
