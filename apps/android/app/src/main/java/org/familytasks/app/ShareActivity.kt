package org.familytasks.app

// "Teilen → Mantado" (D-120): text, links, photos and files from other apps become a task in the
// inbox (open, without project and date). A small card over the sharing app shows the title, which
// can still be changed, and what gets attached; saving takes a tap and the card closes again.

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.IntentCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.familytasks.app.core.SharedText
import org.familytasks.app.core.Task
import org.familytasks.app.data.field
import org.familytasks.app.data.notAddedText
import org.familytasks.app.ui.CardWaveHeader
import org.familytasks.app.ui.MantadoTheme
import org.familytasks.app.ui.SameTaskGuard
import org.familytasks.app.ui.SameTaskHint
import org.familytasks.app.ui.cardColor
import org.familytasks.app.ui.rememberSameTasks
import org.familytasks.app.ui.withAppLanguage
import org.familytasks.wearlink.tr

/** Survives turning the phone, so the files are copied to the end and the task is saved once (D-207). */
class ShareViewModel : ViewModel() {
    val saving = MutableStateFlow(false)
    val done = MutableStateFlow(false)
}

class ShareActivity : ComponentActivity() {
    private val vm by viewModels<ShareViewModel>()

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (app.session.current == null) {
            Toast.makeText(this, tr("Bitte zuerst in Mantado anmelden."), Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return finish()
        }
        val files = sharedFiles(intent).filter { acceptsSharedUri(it, packageName) }
        val shared = SharedText.parse(intent.getStringExtra(Intent.EXTRA_SUBJECT), intent.getStringExtra(Intent.EXTRA_TEXT))
        val title = shared.title.ifEmpty {
            when (files.size) {
                0 -> ""
                1 -> displayName(files[0])?.substringBeforeLast('.').orEmpty()
                else -> tr("{n} Dateien", "n" to files.size)
            }
        }
        lifecycleScope.launch {
            vm.done.first { it }
            finish()
        }
        setContent {
            val saving by vm.saving.collectAsState()
            MantadoTheme {
                ShareCard(title, shared.description, files.map { displayName(it).orEmpty() }, saving, onCancel = { if (!saving) finish() }, onOpen = ::openTask) { finalTitle -> save(finalTitle, shared.description, files) }
            }
        }
    }

    private fun openTask(task: Task) {
        startActivity(Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_TASK_ID, task.id)
        })
        finish()
    }

    private fun save(title: String, description: String?, files: List<Uri>) {
        if (!vm.saving.compareAndSet(expect = false, update = true)) return
        val app = app
        app.scope.launch {
            val message = try {
                val task = app.repo.createTask(title)
                if (description != null) app.repo.updateTask(task.id, mapOf("description" to field(description)))
                // Copied right away: the permission to read the shared files ends with this screen.
                val failed = if (files.isNotEmpty()) app.files.add(task.id, files) else 0
                app.sync.enqueueOnce()
                vm.done.value = true
                if (failed == 0) tr("In der Inbox gespeichert") else notAddedText(failed)
            } catch (e: Exception) {
                android.util.Log.e("Mantado", "shared item not saved", e)
                vm.saving.value = false
                tr("Das hat nicht geklappt.")
            }
            withContext(Dispatchers.Main) { Toast.makeText(app, message, Toast.LENGTH_LONG).show() }
        }
    }

    private fun sharedFiles(intent: Intent): List<Uri> = when (intent.action) {
        Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
        Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        else -> emptyList()
    }

    private fun displayName(uri: Uri): String? = runCatching {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    }.getOrNull() ?: uri.lastPathSegment
}

@Composable
private fun ShareCard(initialTitle: String, description: String?, fileNames: List<String>, saving: Boolean, onCancel: () -> Unit, onOpen: (Task) -> Unit, onSave: (String) -> Unit) {
    val fileCount = fileNames.size
    var title by rememberSaveable { mutableStateOf(initialTitle) }
    // The first "Speichern" stops when a task like this is already open (D-220).
    val app = androidx.compose.ui.platform.LocalContext.current.app
    val tasks by app.repo.tasks.collectAsState(emptyList())
    val topics by app.repo.topics.collectAsState(emptyList())
    val users by app.repo.users.collectAsState(emptyList())
    val me = app.session.current?.me
    val findSame = rememberSameTasks(tasks, topics)
    val guard = remember { SameTaskGuard() }
    val same = if (saving) emptyList() else remember(findSame, title) { findSame(title) }
    Box(
        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.45f))
            .clickable(remember { MutableInteractionSource() }, indication = null, onClick = onCancel)
            .systemBarsPadding().imePadding().padding(20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 480.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(cardColor())
                .clickable(remember { MutableInteractionSource() }, indication = null) {},
        ) {
            CardWaveHeader(tr("In die Inbox"))
            Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text(tr("Titel")) }, singleLine = true)
                SameTaskHint(
                    same, guard.asked(title, same), { id -> topics.firstOrNull { it.id == id }?.name },
                    { id -> if (id == me?.id) null else users.firstOrNull { it.id == id }?.displayName }, me?.timezone ?: "Europe/Berlin", onOpen,
                )
                description?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 4, overflow = TextOverflow.Ellipsis)
                }
                if (fileCount > 0) {
                    Text(
                        if (fileCount == 1) tr("1 Datei wird angehängt") else tr("{n} Dateien werden angehängt", "n" to fileCount),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    // The names show what really gets attached, whatever the sending app put in the title.
                    Text(
                        fileNames.filter { it.isNotBlank() }.joinToString(", "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onCancel) { Text(tr("Abbrechen")) }
                Button(onClick = { if (!guard.stop(title, same)) onSave(title.trim()) }, enabled = title.isNotBlank() && !saving) {
                    Text(if (guard.asked(title, same)) tr("Trotzdem anlegen") else tr("Speichern"))
                }
            }
        }
    }
}

/**
 * Only content shared by another app (D-131). Mantado reads a shared URI with its own rights, so a
 * file:// path or a URI of Mantado's own provider would let any app smuggle Mantado's private
 * files (session token, database) into an attachment.
 */
internal fun acceptsSharedUri(uri: Uri, ownPackage: String): Boolean {
    if (uri.scheme?.lowercase() != "content") return false
    val authority = uri.authority?.lowercase()?.takeIf { it.isNotEmpty() } ?: return false
    val own = ownPackage.lowercase()
    return authority != own && !authority.startsWith("$own.")
}
