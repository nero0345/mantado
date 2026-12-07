package org.familytasks.app.ui

// A project in shopping-list mode (D-124): an input line on top for adding item after item, one tap
// ticks an item off, ticked items move down (struck through, a tap brings them back) and one
// button clears all of them. Items can also be spoken, several at once (D-128).

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import org.familytasks.app.core.SpokenText
import org.familytasks.app.core.Task
import org.familytasks.app.core.buildTopicList
import org.familytasks.wearlink.tr

@Composable
fun ShoppingList(vm: AppViewModel, data: AppData, topicId: String, openTask: (String) -> Unit) {
    val list = remember(data.tasks, topicId) { buildTopicList(data.tasks, topicId) }
    var draft by rememberSaveable(topicId) { mutableStateOf("") }
    var confirmClear by remember { mutableStateOf(false) }

    fun add() {
        val title = draft.trim()
        if (title.isEmpty()) return
        draft = ""
        vm.launch { vm.repo.createTask(title, topicId = topicId) }
    }

    // "Milch, Butter und Eier" becomes three items (D-128).
    val speak = rememberSpeechInput(tr("Was fehlt?")) { heard ->
        val items = SpokenText.items(heard)
        if (items.isNotEmpty()) vm.launch { items.forEach { vm.repo.createTask(it, topicId = topicId) } }
    }

    Column(Modifier.fillMaxSize()) {
        TopSpacer()
        LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 96.dp)) {
            item {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        draft,
                        { if (it.length <= 500) draft = it },
                        Modifier.weight(1f),
                        placeholder = { Text(tr("Was fehlt?")) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                        // The keyboard stays open for the next item.
                        keyboardActions = KeyboardActions(onDone = { add() }),
                    )
                    // The microphone while the field is empty, the plus once something is typed.
                    if (draft.isBlank() && speak != null) IconButton(onClick = speak) { Icon(Icons.Outlined.Mic, tr("Einträge sprechen")) }
                    else IconButton(onClick = ::add, enabled = draft.isNotBlank()) { Icon(Icons.Outlined.Add, tr("Hinzufügen")) }
                }
            }
            if (list.open.isEmpty()) {
                item { EmptyHint(if (list.done.isEmpty()) tr("Die Liste ist leer. Oben kommt der erste Eintrag dazu.") else tr("Alles erledigt.")) }
            }
            items(list.open, key = { it.id }) { item -> ShoppingRow(item, vm, openTask) }
            if (list.done.isNotEmpty()) {
                item {
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("${tr("Erledigt")} ${list.done.size}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        TextButton(onClick = { confirmClear = true }) { Text(tr("Erledigte entfernen")) }
                    }
                }
                items(list.done, key = { it.id }) { item -> ShoppingRow(item, vm, openTask) }
            }
        }
    }

    if (confirmClear) {
        val done = list.done
        AlertDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text(if (done.size == 1) tr("Einen erledigten Eintrag entfernen?") else tr("{n} erledigte Einträge entfernen?", "n" to done.size)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmClear = false
                    vm.launch { done.forEach { vm.repo.deleteTask(it.id) } }
                }) { Text(tr("Entfernen")) }
            },
            dismissButton = { TextButton(onClick = { confirmClear = false }) { Text(tr("Abbrechen")) } },
        )
    }
}

@Composable
private fun ShoppingRow(item: Task, vm: AppViewModel, openTask: (String) -> Unit) {
    val done = item.isDone
    Column {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 60.dp)
                .clickable(role = Role.Checkbox) { vm.launch { vm.repo.toggleDone(item) } }
                .padding(start = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Checkbox(done, null, Modifier.scale(1.3f).padding(8.dp))
            Text(
                item.title,
                Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium,
                color = if (done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                textDecoration = if (done) TextDecoration.LineThrough else null,
            )
            IconButton(onClick = { openTask(item.id) }) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, tr("Details zu „{title}“", "title" to item.title))
            }
        }
        HorizontalDivider(Modifier.padding(start = 16.dp))
    }
}
