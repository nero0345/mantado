package org.familytasks.app

// "Aufgabe sprechen" (D-128) from the app shortcut and the widget: straight into the speech input,
// what was said becomes a task in the inbox, a short confirmation, done. No window of its own.

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.familytasks.app.core.SpokenText
import org.familytasks.app.core.describeDay
import java.time.LocalDate
import org.familytasks.app.ui.Speech
import org.familytasks.wearlink.tr

class VoiceActivity : ComponentActivity() {
    private val app get() = application as MantadoApp

    private val listen = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val title = Speech.result(r.resultCode, r.data)?.let(SpokenText::title)
        if (title.isNullOrEmpty()) return@registerForActivityResult finish()
        lifecycleScope.launch {
            // "Zahnarzt morgen um 10" gets its date (D-162).
            val task = app.repo.createQuickTask(title)
            app.sync.enqueueOnce()
            val message = task.dueDate?.let { tr("„{title}“ gespeichert, {when}", "title" to task.title, "when" to describeDay(it, LocalDate.now().toString())) }
                ?: tr("„{title}“ in der Inbox gespeichert", "title" to task.title)
            Toast.makeText(this@VoiceActivity, message, Toast.LENGTH_SHORT).show()
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return // the speech input is already open
        when {
            app.session.current == null -> {
                Toast.makeText(this, tr("Bitte zuerst in Mantado anmelden."), Toast.LENGTH_LONG).show()
                startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                finish()
            }
            !Speech.available(this) -> {
                Toast.makeText(this, tr("Auf diesem Gerät gibt es keine Spracheingabe."), Toast.LENGTH_LONG).show()
                finish()
            }
            else -> listen.launch(Speech.intent(tr("Neue Aufgabe")))
        }
    }

    companion object {
        const val ACTION_VOICE = "org.familytasks.app.VOICE"

        fun intent(context: android.content.Context): Intent =
            Intent(context, VoiceActivity::class.java).setAction(ACTION_VOICE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
