package org.familytasks.app.ui

// A project in shopping-list mode (D-124): an input line on top for adding item after item, one tap
// ticks an item off, ticked items move down (struck through, a tap brings them back) and one
// button clears all of them. Items can also be spoken, several at once (D-128).
// Open items are grouped by department in store order, the same item added again raises its count,
// and + and − change a count (D-157).

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.SuggestionChip
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import org.familytasks.app.core.Shopping
import org.familytasks.app.core.ShoppingGroup
import org.familytasks.app.core.ShoppingItem
import org.familytasks.app.core.Topic
import org.familytasks.app.data.field
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
fun ShoppingList(vm: AppViewModel, data: AppData, me: String, topic: Topic, focusAdd: Boolean, onFocused: () -> Unit, openTask: (String) -> Unit) {
    val topicId = topic.id
    val list = remember(data.tasks, topicId) { buildTopicList(data.tasks, topicId) }
    // A list can do without departments, e.g. for a DIY store (D-159).
    val groups = remember(list.open, topic.shoppingSections, topic.shoppingSorted) {
        if (topic.shoppingSorted) Shopping.group(list.open, topic.shoppingSections) { it.title }
        else listOf(ShoppingGroup(Shopping.OTHER, list.open))
    }
    // Headings only help when the word list recognised something.
    val headings = groups.any { it.section != Shopping.OTHER }
    val lang by vm.app.lang.collectAsState()
    val context = LocalContext.current
    var draft by rememberSaveable(topicId) { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    // The plus of the widget (D-213): straight into the field.
    LaunchedEffect(focusAdd) {
        if (!focusAdd) return@LaunchedEffect
        kotlinx.coroutines.delay(300)
        runCatching { focus.requestFocus() }
        onFocused()
    }

    fun addItems(titles: List<String>) = vm.launch {
        for (title in titles) {
            val raised = vm.repo.addShoppingItem(topicId, title, vm.app.pendingDeletes.hidden.value)
            if (raised != null) Toast.makeText(context, tr("Schon auf der Liste, jetzt „{title}“", "title" to raised), Toast.LENGTH_SHORT).show()
        }
    }

    fun add() {
        val title = draft.trim()
        if (title.isEmpty()) return
        draft = ""
        addItems(listOf(title))
    }

    // "Milch, Butter und Eier" becomes three items (D-128).
    val speak = rememberSpeechInput(tr("Was fehlt?")) { heard ->
        val items = SpokenText.items(heard)
        if (items.isNotEmpty()) addItems(items)
    }

    Column(Modifier.fillMaxSize()) {
        TopSpacer()
        TopicMembers(topic, data)
        ArchiveNote(vm, topic, me)
        LazyColumn(contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 96.dp)) {
            if (!topic.archived) item(key = "add") {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        draft,
                        { if (it.length <= 500) draft = it },
                        Modifier.weight(1f).focusRequester(focus),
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
            // What the list had before (D-210); the open item the text already stands for.
            if (!topic.archived && draft.isNotBlank()) {
                val titles = list.open.map { it.title }
                val there = Shopping.openItem(draft, titles)
                val offers = Shopping.suggest(draft, titles, list.done.map { it.title }, topic.shoppingKnown)
                if (there != null) item(key = "there") { EmptyHint(tr("Steht schon auf der Liste: „{title}“", "title" to there)) }
                if (offers.isNotEmpty()) item(key = "offers") {
                    FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        offers.forEach { offer ->
                            SuggestionChip(onClick = { draft = ""; addItems(listOf(offer)) }, label = { Text(offer) },
                                modifier = Modifier.semantics { contentDescription = tr("„{title}“ auf die Liste setzen", "title" to offer) })
                        }
                    }
                }
            }
            if (list.open.isEmpty()) {
                item { EmptyHint(if (list.done.isEmpty()) tr("Die Liste ist leer. Oben kommt der erste Eintrag dazu.") else tr("Alles erledigt.")) }
            }
            for (group in groups) {
                if (headings) item(key = "section-${group.section}") {
                    Text(
                        Shopping.sectionName(group.section, lang),
                        Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 2.dp).animateItem().semantics { heading() },
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                items(group.items, key = { it.id }) { item -> ShoppingRow(item, vm, openTask, Modifier.animateItem()) }
            }
            if (list.done.isNotEmpty()) {
                item {
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("${tr("Erledigt")} ${list.done.size}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        TextButton(onClick = {
                            val done = list.done
                            vm.launch { vm.repo.rememberShoppingItems(topic, done.map { it.title }) }
                            vm.app.pendingDeletes.delete(done.map { it.id }, if (done.size == 1) tr("Ein Eintrag entfernt") else tr("{n} Einträge entfernt", "n" to done.size))
                        }) { Text(tr("Erledigte entfernen")) }
                    }
                }
                items(list.done, key = { it.id }) { item -> ShoppingRow(item, vm, openTask, Modifier.animateItem()) }
            }
        }
    }
}

@Composable
private fun ShoppingRow(item: Task, vm: AppViewModel, openTask: (String) -> Unit, modifier: Modifier = Modifier) {
    val tick = rememberTick(item.isDone) { vm.launch { vm.repo.toggleDone(item) } }
    val done = tick.shown
    Column(modifier) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 60.dp)
                .clickable(role = Role.Checkbox) { tick.toggle() }
                .padding(start = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.padding(10.dp)) { CheckCircle(done, size = 28.dp, scale = tick.scale) }
            val parsed = remember(item.title) { Shopping.parse(item.title) }
            // The count sits in the + and − control; an amount ("500 g") stays next to the name.
            val stepper = !done && parsed.count != null && item.access == "full"
            val muted = MaterialTheme.colorScheme.onSurfaceVariant
            Text(
                when {
                    done -> AnnotatedString(item.title)
                    parsed.amount != null -> buildAnnotatedString {
                        withStyle(SpanStyle(color = muted)) { append(parsed.amount) }
                        append(" ")
                        append(parsed.name)
                    }
                    stepper -> AnnotatedString(parsed.name)
                    else -> AnnotatedString(item.title)
                },
                Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium,
                color = if (done) muted else MaterialTheme.colorScheme.onSurface,
                textDecoration = if (done) TextDecoration.LineThrough else null,
            )
            if (stepper) Stepper(parsed, onStep = { delta -> Shopping.step(item.title, delta)?.let { next -> vm.launch { vm.repo.updateTask(item.id, mapOf("title" to field(next))) } } })
            IconButton(onClick = { openTask(item.id) }) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, tr("Details zu „{title}“", "title" to item.title))
            }
        }
        HorizontalDivider(Modifier.padding(start = 16.dp))
    }
}

/** − 2× + next to an item; only + while the count is one. */
@Composable
private fun Stepper(item: ShoppingItem, onStep: (Int) -> Unit) {
    val count = item.count ?: return
    Row(
        Modifier.semantics(mergeDescendants = false) { contentDescription = tr("Anzahl von „{name}“", "name" to item.name) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (count > 1) {
            StepButton(Icons.Outlined.Remove, tr("Eins weniger")) { onStep(-1) }
            Text("$count×", Modifier.widthIn(min = 32.dp), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
        }
        StepButton(Icons.Outlined.Add, tr("Eins mehr")) { onStep(1) }
    }
}

@Composable
private fun StepButton(icon: ImageVector, description: String, onClick: () -> Unit) {
    OutlinedIconButton(onClick = onClick, Modifier.size(40.dp), border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
        Icon(icon, description, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
