package org.familytasks.app.core

// What the speech recognizer hears becomes task titles (D-128). The splitting itself lives in
// wearlink, the watch uses the same (D-146).

import org.familytasks.wearlink.Spoken

object SpokenText {
    /** One task title: trimmed, first letter upper case, shortened to the title limit. */
    fun title(heard: String): String = Spoken.title(heard, SharedText.MAX_TITLE)

    /** Items of a shopping list: split at commas and "und"/"and", each as a title. */
    fun items(heard: String): List<String> = Spoken.items(heard, SharedText.MAX_TITLE)
}
