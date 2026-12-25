package org.familytasks.app.ui

// "Kommentare" in the task detail (D-123): a short conversation about the task. Everyone who sees
// the task can write; only the author edits or deletes a comment.

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material3.SuggestionChip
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
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.familytasks.app.core.Comment
import org.familytasks.app.core.RichText
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.Task
import org.familytasks.app.core.MAX_COMMENT
import org.familytasks.wearlink.tr

@Composable
fun CommentsSection(vm: AppViewModel, data: AppData, me: String, task: Task) {
    val taskId = task.id
    val comments = data.commentsByTask[taskId].orEmpty()
    var draft by rememberSaveable(taskId, stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val everyone = remember(data.users) { data.users.filter { !it.disabled } }
    val people = remember(everyone, data.topicsById, data.tasksById, task) {
        val root = task.parentId?.let { data.tasksById[it] } ?: task
        val audience = RichText.audience(root, root.topicId?.let { data.topicsById[it] })
        everyone.filter { it.id != me && it.id in audience }.sortedBy { it.displayName.lowercase() }
    }
    var editing by remember { mutableStateOf<Comment?>(null) }
    var confirm by remember { mutableStateOf<Comment?>(null) }

    Text(
        if (comments.isNotEmpty()) "${tr("Kommentare")} ${comments.size}" else tr("Kommentare"),
        Modifier.padding(start = 16.dp, top = 4.dp, bottom = 4.dp),
        style = MaterialTheme.typography.titleMedium,
    )
    comments.forEach { c ->
        CommentRow(c, everyone, me, data.userName(c.authorId), data.usersById[c.authorId]?.avatar, own = c.authorId == me, onEdit = { editing = c }, onDelete = { confirm = c })
    }

    fun send() {
        val body = draft.text.trim()
        if (body.isEmpty()) return
        draft = TextFieldValue("")
        vm.launch { vm.repo.addComment(taskId, body) }
    }
    MentionPicker(draft, people, everyone) { draft = it }
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            draft,
            { draft = it.limited() },
            Modifier.weight(1f),
            placeholder = { Text(if (people.isEmpty()) tr("Kommentar schreiben") else tr("Kommentar schreiben, @ erwähnt jemanden")) },
            maxLines = 6,
        )
        IconButton(onClick = ::send, enabled = draft.text.isNotBlank()) {
            Icon(Icons.AutoMirrored.Outlined.Send, tr("Senden"))
        }
    }

    editing?.let { c ->
        var text by remember(c.id) { mutableStateOf(TextFieldValue(c.body, TextRange(c.body.length))) }
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text(tr("Kommentar bearbeiten")) },
            text = {
                Column {
                    MentionPicker(text, people, everyone) { text = it }
                    OutlinedTextField(text, { text = it.limited() }, Modifier.fillMaxWidth(), maxLines = 10)
                }
            },
            confirmButton = {
                TextButton(
                    enabled = text.text.isNotBlank(),
                    onClick = {
                        editing = null
                        if (text.text.trim() != c.body) vm.launch { vm.repo.editComment(c, text.text) }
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

private fun TextFieldValue.limited(): TextFieldValue = if (text.length <= MAX_COMMENT) this else copy(text = text.take(MAX_COMMENT))

/** People to pick from while "@…" is being typed (D-204). */
@Composable
private fun MentionPicker(value: TextFieldValue, people: List<SyncUser>, everyone: List<SyncUser>, onPick: (TextFieldValue) -> Unit) {
    val caret = value.selection.takeIf { it.collapsed }?.start ?: return
    val found = remember(value.text, caret, people) { RichText.suggestions(value.text, caret, people) } ?: return
    FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        found.users.take(6).forEach { u ->
            SuggestionChip(
                onClick = {
                    val before = value.text.take(found.start) + "@" + RichText.mentionName(u, everyone) + " "
                    onPick(TextFieldValue(before + value.text.drop(caret).removePrefix(" "), TextRange(before.length)).limited())
                },
                label = { Text(u.displayName) },
                icon = { UserAvatar(u.id, u.displayName, u.avatar, 20.dp) },
            )
        }
    }
}

@Composable
private fun CommentRow(c: Comment, users: List<SyncUser>, me: String, author: String, photo: String?, own: Boolean, onEdit: () -> Unit, onDelete: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        UserAvatar(c.authorId, author, photo, 28.dp, Modifier.padding(top = 2.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(author, style = MaterialTheme.typography.labelLarge)
                Text(
                    "  " + formatTimestamp(c.createdAt) + (if (c.editedAt != null) " · ${tr("bearbeitet")}" else ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            RichTextView(c.body, users, me, MaterialTheme.typography.bodyMedium)
        }
        if (own) {
            Row {
                IconButton(onClick = onEdit, Modifier.size(36.dp)) { Icon(Icons.Outlined.Edit, tr("Kommentar bearbeiten"), Modifier.size(18.dp)) }
                IconButton(onClick = onDelete, Modifier.size(36.dp)) { Icon(Icons.Outlined.Delete, tr("Kommentar löschen"), Modifier.size(18.dp)) }
            }
        }
    }
}
