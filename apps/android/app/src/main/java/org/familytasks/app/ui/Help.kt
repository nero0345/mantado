package org.familytasks.app.ui

// In-app help (D-139): the help screen under "Mehr" and the small question marks next to tricky
// settings. The texts are packages/shared/help/help.json (a Java resource), the same file the web
// client reads; here only the entries for Android and the language of the app.

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import java.text.Normalizer
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang
import org.familytasks.wearlink.tr

@Serializable
data class HelpText(val de: String, val en: String) {
    fun of(lang: Lang) = if (lang == Lang.EN) en else de
}

@Serializable
data class HelpRawItem(val id: String, val title: HelpText, val body: HelpText, val platforms: List<String>? = null, val more: String? = null)

@Serializable
data class HelpRawSection(val id: String, val title: HelpText, val items: List<HelpRawItem>)

@Serializable
data class HelpData(val sections: List<HelpRawSection>)

data class HelpEntry(val id: String, val title: String, val body: String)

data class HelpSection(val id: String, val title: String, val items: List<HelpEntry>)

/** A paragraph, or a list of short lines. */
sealed interface HelpBlock {
    data class Paragraph(val text: String) : HelpBlock
    data class Bullets(val items: List<String>) : HelpBlock
}

object Help {
    const val PLATFORM = "android"

    /** Entries the question marks open; the web client links the same ones (HELP_LINKS). */
    const val RECURRENCE = "recurrence"
    const val QUIET_HOURS = "quiet-hours"
    const val SERVER_ADDRESS = "server-address"
    const val DELEGATE = "delegate"
    const val ROTATION = "rotation"
    const val BATTERY = "battery"

    val data: HelpData by lazy {
        val text = Help::class.java.getResourceAsStream("/help.json")!!.use { it.readBytes().decodeToString() }
        Json { ignoreUnknownKeys = true }.decodeFromString(HelpData.serializer(), text)
    }

    fun sections(lang: Lang = I18n.lang): List<HelpSection> = data.sections.map { s ->
        HelpSection(
            s.id, s.title.of(lang),
            s.items.filter { it.platforms == null || PLATFORM in it.platforms }.map { HelpEntry(it.id, it.title.of(lang), it.body.of(lang)) },
        )
    }.filter { it.items.isNotEmpty() }

    /** The tips for the "Wusstest du?" card (D-180), newest first; [Tip.more] is the entry with the details. */
    fun tips(lang: Lang = I18n.lang): List<Tip> =
        data.sections.firstOrNull { it.id == Tips.SECTION }?.items.orEmpty()
            .filter { it.platforms == null || PLATFORM in it.platforms }
            .map { Tip(it.id, it.title.of(lang), it.body.of(lang), it.more) }

    fun item(id: String, lang: Lang = I18n.lang): HelpEntry? = sections(lang).flatMap { it.items }.firstOrNull { it.id == id }

    private fun fold(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

    /** Every word of the query in title or text; everything for an empty query. */
    fun search(sections: List<HelpSection>, query: String): List<HelpSection> {
        val words = fold(query).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return sections
        return sections.map { s -> s.copy(items = s.items.filter { i -> fold("${i.title} ${i.body}").let { t -> words.all { it in t } } }) }
            .filter { it.items.isNotEmpty() }
    }

    fun blocks(body: String): List<HelpBlock> = body.split(Regex("\\n\\s*\\n")).map { part ->
        val lines = part.lines().map { it.trim() }.filter { it.isNotEmpty() }
        if (lines.all { it.startsWith("- ") }) HelpBlock.Bullets(lines.map { it.removePrefix("- ") })
        else HelpBlock.Paragraph(lines.joinToString(" "))
    }
}

/** Opens the help screen at an entry; null where there is no help screen (login). */
val LocalOpenHelp = compositionLocalOf<((String) -> Unit)?> { null }

@Composable
fun HelpBody(body: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Help.blocks(body).forEachIndexed { i, block ->
            if (i > 0) Spacer(Modifier.size(8.dp))
            when (block) {
                is HelpBlock.Paragraph -> Text(block.text, style = MaterialTheme.typography.bodyMedium)
                is HelpBlock.Bullets -> block.items.forEach { line ->
                    Row(Modifier.padding(top = 2.dp)) {
                        Text("•", Modifier.width(16.dp), style = MaterialTheme.typography.bodyMedium)
                        Text(line, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

/** A small question mark next to a setting: shows its help entry in a dialog. */
@Composable
fun HelpHint(id: String) {
    val entry = remember(id, I18n.lang) { Help.item(id) } ?: return
    val openHelp = LocalOpenHelp.current
    var open by remember { mutableStateOf(false) }
    IconButton(onClick = { open = true }, Modifier.size(40.dp)) {
        Icon(Icons.AutoMirrored.Outlined.HelpOutline, tr("Hilfe: {title}", "title" to entry.title), Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        title = { Text(entry.title) },
        text = { HelpBody(entry.body, Modifier.verticalScroll(rememberScrollState())) },
        confirmButton = { TextButton(onClick = { open = false }) { Text(tr("Schließen")) } },
        dismissButton = openHelp?.let { go -> { TextButton(onClick = { open = false; go(id) }) { Text(tr("Mehr in der Hilfe")) } } },
    )
}

/** Mehr › Hilfe: search field and the entries, grouped, each opening in place. */
@Composable
fun HelpScreen(openAt: String? = null) {
    val all = remember(I18n.lang) { Help.sections() }
    var query by rememberSaveable { mutableStateOf("") }
    var expanded by rememberSaveable { mutableStateOf(setOfNotNull(openAt)) }
    val shown = Help.search(all, query)
    val searching = query.isNotBlank()
    val list = rememberLazyListState()
    LaunchedEffect(openAt) {
        // Scroll to the entry a question mark asked for: header, field, then sections and their rows.
        if (openAt == null) return@LaunchedEffect
        var index = 2 // spacer and search field
        for (s in all) {
            index++
            val at = s.items.indexOfFirst { it.id == openAt }
            if (at >= 0) { list.scrollToItem(index + at); break }
            index += s.items.size
        }
    }
    LazyColumn(state = list, modifier = Modifier.fillMaxWidth()) {
        item { TopSpacer() }
        item {
            OutlinedTextField(
                query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                placeholder = { Text(tr("Hilfe durchsuchen …")) }, singleLine = true,
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = if (searching) { { IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, tr("Suche leeren")) } } } else null,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            )
        }
        if (shown.isEmpty()) item { EmptyHint(tr("Dazu steht hier nichts. Versuch es mit einem anderen Wort.")) }
        shown.forEach { section ->
            item(key = "s-${section.id}") { SectionHeader(section.title) }
            items(section.items, key = { it.id }) { entry ->
                val open = searching || entry.id in expanded
                HelpRow(entry, open) { expanded = if (entry.id in expanded) expanded - entry.id else expanded + entry.id }
            }
        }
        item { Spacer(Modifier.size(24.dp)) }
    }
}

@Composable
private fun HelpRow(entry: HelpEntry, open: Boolean, onToggle: () -> Unit) {
    val state = if (open) tr("aufgeklappt") else tr("zugeklappt")
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onToggle).semantics { stateDescription = state }.padding(vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(entry.title, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
            Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (open) HelpBody(entry.body, Modifier.padding(bottom = 12.dp))
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
    }
}
