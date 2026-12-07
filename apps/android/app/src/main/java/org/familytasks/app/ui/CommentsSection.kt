package org.familytasks.app.ui

// "Kommentare" in the task detail (D-123): a short conversation about the task. Everyone who sees
// the task can write; only the author edits or deletes a comment.

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.familytasks.app.core.Comment
import org.familytasks.app.core.MAX_COMMENT
import org.familytasks.wearlink.tr

@Composable
fun CommentsSection(vm: AppViewModel, data: AppData, me: String, taskId: String) {
    val comments = data.commentsByTask[taskId].orEmpty()
    var draft by rememberSaveable(taskId) { mutableStateOf("") }
    var editing by remember { mutableStateOf<Comment?>(null) }
    var confirm by remember { mutableStateOf<Comment?>(null) }

    Text(
        if (comments.isNotEmpty()) "${tr("Kommentare")} ${comments.size}" else tr("Kommentare"),
        Modifier.padding(start = 16.dp, top = 4.dp, bottom = 4.dp),
        style = MaterialTheme.typography.titleMedium,
    )
    comments.forEach { c ->
        CommentRow(c, data.userName(c.authorId), own = c.authorId == me, onEdit = { editing = c }, onDelete = { confirm = c })
    }

    fun send() {
        val body = draft.trim()
        if (body.isEmpty()) return
        draft = ""
        vm.launch { vm.repo.addComment(taskId, body) }
    }
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            draft,
            { draft = it.take(MAX_COMMENT) },
            Modifier.weight(1f),
            placeholder = { Text(tr("Kommentar schreiben")) },
            maxLines = 6,
        )
        IconButton(onClick = ::send, enabled = draft.isNotBlank()) {
            Icon(Icons.AutoMirrored.Outlined.Send, tr("Senden"))
        }
    }

    editing?.let { c ->
        var text by remember(c.id) { mutableStateOf(c.body) }
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text(tr("Kommentar bearbeiten")) },
            text = { OutlinedTextField(text, { text = it.take(MAX_COMMENT) }, Modifier.fillMaxWidth(), maxLines = 10) },
            confirmButton = {
                TextButton(
                    enabled = text.isNotBlank(),
                    onClick = {
                        editing = null
                        if (text.trim() != c.body) vm.launch { vm.repo.editComment(c, text) }
                    },
                ) { Text(tr("Speichern")) }
            },
            dismissButton = { TextButton(onClick = { editing = null }) { Text(tr("Abbrechen")) } },
        )
    }
    confirm?.let { c ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(tr("Kommentar löschen?")) },
            confirmButton = { TextButton(onClick = { confirm = null; vm.launch { vm.repo.deleteComment(c.id) } }) { Text(tr("Löschen")) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

@Composable
private fun CommentRow(c: Comment, author: String, own: Boolean, onEdit: () -> Unit, onDelete: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        val letters = author.split(' ', '-').filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() }.ifEmpty { "?" }
        Box(Modifier.padding(top = 2.dp).size(28.dp).background(parseHexColor(colorForId(c.authorId)), CircleShape), contentAlignment = Alignment.Center) {
            Text(letters, color = Color.White, fontSize = 11.sp, style = MaterialTheme.typography.labelSmall)
        }
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(author, style = MaterialTheme.typography.labelLarge)
                Text(
                    "  " + formatTimestamp(c.createdAt) + (if (c.editedAt != null) " · ${tr("bearbeitet")}" else ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Text(c.body, style = MaterialTheme.typography.bodyMedium)
        }
        if (own) {
            Row {
                IconButton(onClick = onEdit, Modifier.size(36.dp)) { Icon(Icons.Outlined.Edit, tr("Kommentar bearbeiten"), Modifier.size(18.dp)) }
                IconButton(onClick = onDelete, Modifier.size(36.dp)) { Icon(Icons.Outlined.Delete, tr("Kommentar löschen"), Modifier.size(18.dp)) }
            }
        }
    }
}
