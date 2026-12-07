package org.familytasks.app.ui

// Speaking a task instead of typing it (D-128): the system's speech input (on most phones Google's,
// often offline too) in the app's language. Mantado itself records nothing.

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import org.familytasks.wearlink.I18n

object Speech {
    fun intent(prompt: String): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, I18n.locale.toLanguageTag())
        .putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)

    /** False on phones without speech input (no Google app, de-Googled systems). */
    fun available(context: Context): Boolean = intent("").resolveActivity(context.packageManager) != null

    fun result(resultCode: Int, data: Intent?): String? =
        if (resultCode != Activity.RESULT_OK) null
        else data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()?.ifEmpty { null }
}

/** Starts the speech input, or null where there is none (then no microphone button is shown). */
@Composable
fun rememberSpeechInput(prompt: String, onHeard: (String) -> Unit): (() -> Unit)? {
    val context = LocalContext.current
    val available = remember { Speech.available(context) }
    val heard by rememberUpdatedState(onHeard)
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        Speech.result(r.resultCode, r.data)?.let(heard)
    }
    if (!available) return null
    return { runCatching { launcher.launch(Speech.intent(prompt)) } }
}
