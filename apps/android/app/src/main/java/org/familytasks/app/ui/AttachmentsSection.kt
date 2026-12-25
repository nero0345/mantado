package org.familytasks.app.ui

// "Anhänge" in the task detail: list with thumbnails, add files or take a photo, open in a viewer
// app, share, delete. Works offline through AttachmentStore's queue.

import kotlinx.coroutines.launch
import org.familytasks.app.data.notAddedText
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.familytasks.app.core.Attachment
import org.familytasks.app.core.Task
import org.familytasks.app.core.isoTimestamp
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.FileKind
import org.familytasks.app.data.PendingFileRow
import org.familytasks.app.data.formatBytes
import org.familytasks.app.sync.SyncStatus
import org.familytasks.wearlink.tr

private const val THUMB_PX = 160

/** Downsampled bitmap for a 44 dp thumbnail. */
private fun loadThumb(file: File): ImageBitmap? = runCatching {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= THUMB_PX && bounds.outHeight / (sample * 2) >= THUMB_PX) sample *= 2
    BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
}.getOrNull()

private fun uriFor(context: Context, file: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)

@Composable
fun AttachmentsSection(vm: AppViewModel, data: AppData, me: String, task: Task, full: Boolean) {
    val context = LocalContext.current
    val files = vm.app.files
    val status by vm.syncStatus.collectAsState()
    val deleting = remember(data.pendingFiles) { data.pendingFiles.filter { it.kind == FileKind.DELETE }.map { it.id }.toSet() }
    val attachments = remember(data.attachments, deleting, task.id) {
        data.attachments.filter { it.taskId == task.id && it.deletedAt == null && it.id !in deleting }.sortedBy { it.createdAt }
    }
    val uploads = remember(data.pendingFiles, task.id) { data.pendingFiles.filter { it.taskId == task.id && it.kind == FileKind.UPLOAD } }
    var confirm by remember { mutableStateOf<Attachment?>(null) }
    var photoPath by rememberSaveable { mutableStateOf<String?>(null) }

    // The copy goes on when the screen is left, so not in the scope of the screen.
    fun add(uris: List<Uri>, then: () -> Unit = {}) = vm.app.scope.launch {
        val failed = files.add(task.id, uris)
        then()
        if (failed > 0) withContext(Dispatchers.Main) { Toast.makeText(vm.app, notAddedText(failed), Toast.LENGTH_LONG).show() }
    }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) add(uris)
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val photo = photoPath?.let(::File)
        photoPath = null
        if (photo == null) return@rememberLauncherForActivityResult
        if (ok && photo.length() > 0) add(listOf(uriFor(context, photo))) { photo.delete() } else photo.delete()
    }

    fun show(file: File, name: String, mime: String, share: Boolean) {
        val uri = uriFor(context, file)
        val intent = if (share) {
            Intent.createChooser(
                Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
                name,
            )
        } else {
            Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            context.startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(context, tr("Keine App zum Öffnen gefunden. Über „Teilen“ lässt sich die Datei speichern."), Toast.LENGTH_LONG).show()
        }
    }

    // Local account (D-113): the queued copy is the attachment itself.
    fun openLocal(f: PendingFileRow, share: Boolean) = vm.launch {
        runCatching { files.openLocal(f) }
            .onSuccess { show(it, f.fileName, f.mimeType, share) }
            .onFailure { Toast.makeText(context, tr("Die Datei ist auf dem Gerät nicht mehr vorhanden."), Toast.LENGTH_LONG).show() }
    }

    fun open(a: Attachment, share: Boolean) = vm.launch {
        try {
            show(files.fetch(a), a.fileName, a.mimeType, share)
        } catch (e: ApiException) {
            Toast.makeText(context, if (e.status == 410) tr("Die Datei wurde gelöscht.") else tr("Download fehlgeschlagen ({status}).", "status" to e.status), Toast.LENGTH_LONG).show()
        } catch (e: Exception) {
            Toast.makeText(context, tr("Keine Verbindung zum Server."), Toast.LENGTH_LONG).show()
        }
    }

    val count = attachments.size + uploads.size
    Text(if (count > 0) "${tr("Anhänge")} $count" else tr("Anhänge"), Modifier.padding(start = 16.dp, top = 4.dp), style = MaterialTheme.typography.titleMedium)
    attachments.forEach { a ->
        val canDelete = full || a.uploaderId == me
        AttachmentRow(
            name = a.fileName,
            meta = "${formatBytes(a.sizeBytes)} · ${data.userName(a.uploaderId)}, ${formatTimestamp(a.createdAt)}",
            image = a.mimeType.startsWith("image/"),
            loadThumb = { files.preview(a)?.let(::loadThumb) },
            thumbKey = a.id,
            onClick = { open(a, share = false) },
        ) {
            IconButton(onClick = { open(a, share = true) }) { Icon(Icons.Outlined.Share, tr("„{name}“ teilen", "name" to a.fileName)) }
            if (canDelete) IconButton(onClick = { confirm = a }) { Icon(Icons.Outlined.Delete, tr("„{name}“ löschen", "name" to a.fileName)) }
        }
    }
    val local = vm.app.session.current?.isLocal == true
    uploads.forEach { f ->
        if (local && f.error == null) LocalRow(vm, f, ::openLocal) else PendingRow(vm, f, status.state == SyncStatus.State.OFFLINE)
    }

    Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedButton(onClick = { pick.launch(arrayOf("*/*")) }) {
            Icon(Icons.Outlined.AttachFile, null, Modifier.size(18.dp))
            Text(tr("Datei"), Modifier.padding(start = 6.dp))
        }
        OutlinedButton(onClick = {
            val dir = File(context.cacheDir, "camera").apply { mkdirs() }
            val name = "${tr("Foto")} ${LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH.mm.ss"))}.jpg"
            val photo = File(dir, name)
            photoPath = photo.path
            try {
                camera.launch(uriFor(context, photo))
            } catch (e: ActivityNotFoundException) {
                photoPath = null
                Toast.makeText(context, tr("Keine Kamera-App gefunden."), Toast.LENGTH_LONG).show()
            }
        }) {
            Icon(Icons.Outlined.PhotoCamera, null, Modifier.size(18.dp))
            Text(tr("Foto"), Modifier.padding(start = 6.dp))
        }
    }

    confirm?.let { a ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(tr("Anhang löschen?")) },
            text = { Text(tr("„{name}“ wird für alle gelöscht.", "name" to a.fileName)) },
            confirmButton = { TextButton(onClick = { confirm = null; vm.launch { files.remove(a.id, a.taskId) } }) { Text(tr("Löschen")) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

/** Attachment of a local account (D-113): kept on the phone, opened and shared from there. */
@Composable
private fun LocalRow(vm: AppViewModel, f: PendingFileRow, open: (PendingFileRow, Boolean) -> Unit) {
    var confirm by remember { mutableStateOf(false) }
    AttachmentRow(
        name = f.fileName,
        meta = "${formatBytes(f.sizeBytes)} · ${formatTimestamp(isoTimestamp(f.createdAt))}",
        image = f.mimeType.startsWith("image/"),
        loadThumb = { f.path?.let { File(it) }?.takeIf { f.mimeType.startsWith("image/") }?.let(::loadThumb) },
        thumbKey = f.id,
        onClick = { open(f, false) },
    ) {
        IconButton(onClick = { open(f, true) }) { Icon(Icons.Outlined.Share, tr("„{name}“ teilen", "name" to f.fileName)) }
        IconButton(onClick = { confirm = true }) { Icon(Icons.Outlined.Delete, tr("„{name}“ löschen", "name" to f.fileName)) }
    }
    if (confirm) AlertDialog(
        onDismissRequest = { confirm = false },
        title = { Text(tr("Anhang löschen?")) },
        text = { Text(tr("„{name}“ wird von diesem Handy gelöscht.", "name" to f.fileName)) },
        confirmButton = { TextButton(onClick = { confirm = false; vm.launch { vm.app.files.remove(f.id, f.taskId) } }) { Text(tr("Löschen")) } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text(tr("Abbrechen")) } },
    )
}

@Composable
private fun PendingRow(vm: AppViewModel, f: PendingFileRow, offline: Boolean) {
    val state = f.error ?: if (offline) tr("Wartet auf Verbindung") else tr("Wird hochgeladen …")
    AttachmentRow(
        name = f.fileName,
        meta = "${formatBytes(f.sizeBytes)} · $state",
        metaIsError = f.error != null,
        image = f.mimeType.startsWith("image/"),
        loadThumb = { f.path?.let { File(it) }?.takeIf { f.mimeType.startsWith("image/") }?.let(::loadThumb) },
        thumbKey = f.id,
        pending = true,
        onClick = null,
    ) {
        if (f.error != null) IconButton(onClick = { vm.launch { vm.app.files.retry(f.id) } }) { Icon(Icons.Outlined.Refresh, tr("Erneut versuchen")) }
        IconButton(onClick = { vm.launch { vm.app.files.remove(f.id, f.taskId) } }) { Icon(Icons.Outlined.Delete, tr("„{name}“ verwerfen", "name" to f.fileName)) }
    }
}

@Composable
private fun AttachmentRow(
    name: String,
    meta: String,
    image: Boolean,
    loadThumb: suspend () -> ImageBitmap?,
    thumbKey: String,
    onClick: (() -> Unit)?,
    metaIsError: Boolean = false,
    pending: Boolean = false,
    actions: @Composable () -> Unit,
) {
    var thumb by remember(thumbKey) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(thumbKey) { thumb = withContext(Dispatchers.IO) { loadThumb() } }
    Row(
        Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(44.dp).clip(RoundedCornerShape(6.dp)).background(MaterialTheme.colorScheme.surfaceContainerHighest).alpha(if (pending) 0.6f else 1f),
            contentAlignment = Alignment.Center,
        ) {
            val t = thumb
            if (t != null) Image(t, null, Modifier.size(44.dp), contentScale = ContentScale.Crop)
            else Icon(if (image) Icons.Outlined.Image else Icons.Outlined.Description, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyLarge)
            Text(
                meta, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall,
                color = if (metaIsError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        actions()
    }
}
