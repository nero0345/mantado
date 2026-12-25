package org.familytasks.app.ui

// Everything under "Mehr" that the web client has in its settings page: profile and password,
// labels, devices and, for admins, user management and invitations (D-069). Plus the topic
// dialog (new and edit), which shares the colour palette with labels.

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.familytasks.app.app
import org.familytasks.app.core.Device
import org.familytasks.app.core.OpenInvite
import org.familytasks.app.core.Label
import org.familytasks.app.core.SyncUser
import org.familytasks.app.core.Topic
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.NetworkException
import org.familytasks.app.data.SessionState
import org.familytasks.app.core.AVATAR_UNKNOWN
import org.familytasks.app.core.Me
import org.familytasks.app.core.TopicIcons
import org.familytasks.wearlink.tr
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private val STAMP get() = datePattern("dd.MM.yyyy, HH:mm", "dd/MM/yyyy, HH:mm")
val USERNAME = Regex("[a-zA-Z0-9._\\-]{2,32}")
const val MIN_PASSWORD = 10

fun formatTimestamp(iso: String): String =
    runCatching { STAMP.format(Instant.parse(iso).atZone(ZoneId.systemDefault())) }.getOrDefault(iso)

/** Same wording as the web client for failed account actions. */
fun errorText(e: Throwable): String = when {
    e is ApiException && e.status == 409 -> tr("Konflikt: {message}", "message" to e.message)
    e is ApiException && e.status == 403 -> tr("Nicht erlaubt.")
    e is ApiException && e.status == 429 -> tr("Zu viele Versuche. Bitte warte eine Minute.")
    e is ApiException && e.code == "validation" -> tr("Ungültige Eingabe.")
    e is ApiException -> e.message ?: tr("Fehler")
    e is NetworkException -> tr("Server nicht erreichbar (diese Einstellung braucht eine Verbindung).")
    else -> tr("Das hat nicht geklappt.")
}

private fun Context.toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

@Composable
private fun Note(text: String) {
    Text(text, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

// ---------------------------------------------------------------- colours

@Composable
fun ColorDot(hex: String?, size: Int = 12) {
    Box(Modifier.size(size.dp).background(hex?.let { shownColor(it) } ?: MaterialTheme.colorScheme.outline, CircleShape))
}

@Composable
fun ColorSwatches(selected: String?, onSelect: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        TOPIC_COLORS.forEachIndexed { i, c ->
            val active = c.equals(selected, ignoreCase = true)
            Box(
                Modifier.size(36.dp)
                    .border(if (active) 3.dp else 0.dp, if (active) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
                    .padding(4.dp)
                    .background(parseHexColor(c), CircleShape)
                    .clickable(role = Role.RadioButton) { onSelect(c) }
                    .semantics { contentDescription = tr("Farbe {n}", "n" to i + 1); this.selected = active },
            )
        }
    }
}

// ---------------------------------------------------------------- topic dialog

data class TopicDraft(val name: String, val color: String, val shared: Boolean, val memberIds: List<String>, val shopping: Boolean = false, val sorted: Boolean = true, val icon: String? = null)

/** New topic (topic = null) or edit. Only the owner shares and picks members; members may rename and recolour. */
@Composable
fun TopicDialog(data: AppData, me: String, topic: Topic?, onDismiss: () -> Unit, onDelete: (() -> Unit)? = null, onArchive: (() -> Unit)? = null, onSave: (TopicDraft) -> Unit) {
    val isOwner = topic == null || topic.ownerId == me
    var name by remember { mutableStateOf(topic?.name ?: "") }
    var color by remember { mutableStateOf(topic?.color ?: topic?.id?.let(::colorForId) ?: TOPIC_COLORS[data.topics.size % TOPIC_COLORS.size]) }
    var shared by remember { mutableStateOf(topic?.shared ?: false) }
    var shopping by remember { mutableStateOf(topic?.shopping ?: false) }
    var sorted by remember { mutableStateOf(topic?.shoppingSorted ?: true) }
    // A new project gets a symbol guessed from its name until one is picked (D-166).
    var icon by remember { mutableStateOf(topic?.icon) }
    var iconPicked by remember { mutableStateOf(topic != null) }
    val shownIcon = if (iconPicked) icon else TopicIcons.guess(name, shopping)
    val members = remember { mutableStateListOf<String>().apply { addAll(topic?.memberIds.orEmpty()) } }
    var confirmDelete by remember { mutableStateOf(false) }
    val others = data.users.filter { it.id != (topic?.ownerId ?: me) && !it.disabled }
    // A local account (D-113) has nobody to share with.
    val local = LocalContext.current.app.session.current?.isLocal == true

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (topic == null) tr("Neues Projekt") else tr("Projekt bearbeiten")) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                OutlinedTextField(name, { if (it.length <= 100) name = it }, Modifier.fillMaxWidth(), label = { Text(tr("Name")) }, singleLine = true)
                Text(tr("Farbe"), Modifier.padding(top = 12.dp, bottom = 6.dp), style = MaterialTheme.typography.labelMedium)
                ColorSwatches(color) { color = it }
                Text(tr("Symbol"), Modifier.padding(top = 12.dp, bottom = 6.dp), style = MaterialTheme.typography.labelMedium)
                TopicIconPicker(shownIcon, parseHexColor(color)) { icon = it; iconPicked = true }
                Row(Modifier.fillMaxWidth().padding(top = 12.dp).clickable { shopping = !shopping }, verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(tr("Als Einkaufsliste anzeigen"))
                        Text(tr("Ein Tipp hakt ab, Erledigtes rutscht nach unten."), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(shopping, { shopping = it })
                }
                if (shopping) {
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, top = 12.dp).clickable { sorted = !sorted }, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(tr("Nach Abteilungen sortieren"))
                            Text(
                                tr("Wie im Supermarkt. Ausgeschaltet, etwa für den Baumarkt, bleiben die Einträge in der Reihenfolge, in der sie dazukamen."),
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Switch(sorted, { sorted = it })
                    }
                }
                if (local) Unit
                else if (isOwner) {
                    Row(Modifier.fillMaxWidth().padding(top = 12.dp).clickable { shared = !shared }, verticalAlignment = Alignment.CenterVertically) {
                        Text(tr("Mit anderen teilen"), Modifier.weight(1f))
                        Switch(shared, { shared = it })
                    }
                    if (shared) {
                        if (others.isEmpty()) Text(tr("Es gibt noch keine anderen Konten."), style = MaterialTheme.typography.bodyMedium)
                        others.forEach { u ->
                            Row(
                                Modifier.fillMaxWidth().clickable { if (u.id in members) members.remove(u.id) else members.add(u.id) },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(u.id in members, { if (it) members.add(u.id) else members.remove(u.id) })
                                Text(u.displayName)
                            }
                        }
                        Text(tr("Alle Mitglieder sehen alle Aufgaben darin."), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        Text(tr("Nur für dich sichtbar."), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                } else {
                    Text(
                        tr("Teilen und Mitglieder verwaltet {name}.", "name" to data.userName(topic!!.ownerId)),
                        Modifier.padding(top = 12.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (topic != null && isOwner && !topic.archived && onArchive != null) {
                    TextButton(onClick = onArchive, Modifier.padding(top = 8.dp)) { Text(tr("Archivieren")) }
                    Text(tr("Das Projekt verschwindet aus den Listen, bleibt aber erhalten."), Modifier.padding(horizontal = 12.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (topic != null && isOwner && onDelete != null) {
                    TextButton(onClick = { confirmDelete = true }, Modifier.padding(top = 8.dp)) {
                        Text(tr("Projekt löschen"), color = LocalExtraColors.current.danger)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(TopicDraft(name.trim(), color, shared, if (shared) members.toList() else emptyList(), shopping, sorted, shownIcon)) }, enabled = name.isNotBlank()) {
                Text(if (topic == null) tr("Anlegen") else tr("Speichern"))
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(tr("Abbrechen")) } },
    )
    if (confirmDelete && topic != null) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(tr("„{name}“ löschen?", "name" to topic.name)) },
            text = { Text(if (topic.shopping) tr("Alle Einträge der Einkaufsliste werden mit gelöscht.") else tr("Die Aufgaben landen in der Inbox der Person, die sie angelegt hat.")) },
            confirmButton = { TextButton(onClick = { confirmDelete = false; onDelete?.invoke() }) { Text(tr("Löschen")) } },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text(tr("Abbrechen")) } },
        )
    }
}

// ---------------------------------------------------------------- profile

/** Profile photo (D-167): shown with comments, assigned tasks and in shared projects. */
@Composable
private fun ProfilePhoto(me: Me) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    fun apply(done: String, change: suspend () -> Me) {
        busy = true
        scope.launch {
            runCatching { change() }
                .onSuccess { app.session.updateMe(it); app.sync.schedule(0); context.toast(done) }
                .onFailure {
                    context.toast(
                        when ((it as? org.familytasks.app.data.ApiException)?.status) {
                            413 -> tr("Das Bild ist größer als 10 MB.")
                            400 -> tr("Das ist kein Bild, das Mantado lesen kann.")
                            else -> errorText(it)
                        },
                    )
                }
            busy = false
        }
    }
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        apply(tr("Foto gespeichert")) {
            val file = java.io.File(context.cacheDir, "avatar-upload")
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                context.contentResolver.openInputStream(uri)!!.use { input -> file.outputStream().use { input.copyTo(it) } }
            }
            try {
                app.api.uploadAvatar(file, context.contentResolver.getType(uri) ?: "image/jpeg")
            } finally {
                file.delete()
            }
        }
    }
    SectionHeader(tr("Foto"))
    CardGroup {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            UserAvatar(me.id, me.displayName, me.avatar, 64.dp)
            Column(Modifier.padding(start = 16.dp).weight(1f)) {
                Button(
                    onClick = { pick.launch(androidx.activity.result.PickVisualMediaRequest(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    enabled = !busy,
                ) { Text(if (me.avatar != null) tr("Anderes Foto") else tr("Foto wählen")) }
                if (me.avatar != null) TextButton(onClick = { apply(tr("Foto entfernt")) { app.api.deleteAvatar() } }, enabled = !busy) { Text(tr("Entfernen")) }
            }
        }
        Note(tr("Die anderen sehen es bei Aufgaben, Kommentaren und in geteilten Projekten. Ohne Foto stehen dort deine Initialen."))
    }
}

@Composable
fun ProfileScreen(session: SessionState) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    val me = session.me
    var name by remember(me.displayName) { mutableStateOf(me.displayName) }
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        if (!session.isLocal && me.avatar != AVATAR_UNKNOWN) ProfilePhoto(me)
        SectionHeader(tr("Anzeigename"))
        CardGroup {
            OutlinedTextField(
                name, { if (it.length <= 60) name = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                label = { Text(if (session.isLocal) tr("Dein Name") else tr("So sehen dich die anderen")) }, singleLine = true,
            )
            Button(
                onClick = {
                    scope.launch {
                        runCatching { app.updateMe(JsonObject(mapOf("display_name" to JsonPrimitive(name.trim())))) }
                            .onSuccess { app.sync.schedule(0); context.toast(tr("Anzeigename gespeichert")) }
                            .onFailure { context.toast(errorText(it)) }
                    }
                },
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                enabled = name.isNotBlank() && name.trim() != me.displayName,
            ) { Text(tr("Speichern")) }
            if (!session.isLocal) Note(tr("Benutzername: {name}", "name" to me.username) + " · " + tr("Rolle: {role}", "role" to if (me.role == "admin") tr("Admin") else tr("Nutzer")))

        }
        SectionHeader(tr("Neue Aufgaben zuweisen"))
        CardGroup {
            Segmented(
                listOf(false to tr("Niemanden"), true to tr("Mich")), me.assignNewTasksToMe,
                { value ->
                    scope.launch {
                        runCatching { app.updateMe(JsonObject(mapOf("assign_new_tasks_to_me" to JsonPrimitive(value)))) }
                            .onSuccess { context.toast(tr("Gespeichert")) }
                            .onFailure { context.toast(errorText(it)) }
                    }
                },
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            Note(
                if (session.isLocal) { if (me.assignNewTasksToMe) tr("Was du anlegst, steht unter „Meine“.") else tr("Was du anlegst, ist niemandem zugewiesen.") }
                else if (me.assignNewTasksToMe) tr("Was du anlegst, ist dir zugewiesen. Andere sehen es in geteilten Projekten, aber nicht unter „Meine“.")
                else tr("Was du anlegst, ist niemandem zugewiesen. In geteilten Projekten steht es bei allen unter „Meine“, bis es jemand übernimmt."),
            )

        }
        // A local account has no password (D-113).
        if (session.isLocal) return@Column
        SectionHeader(tr("Passwort ändern"))
        CardGroup {
            OutlinedTextField(
                current, { current = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                label = { Text(tr("Aktuelles Passwort")) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Next),
            )
            OutlinedTextField(
                next, { next = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                label = { Text(tr("Neues Passwort (mind. {n} Zeichen)", "n" to MIN_PASSWORD)) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                isError = next.isNotEmpty() && next.length < MIN_PASSWORD,
            )
            Button(
                onClick = {
                    busy = true
                    scope.launch {
                        runCatching { app.api.changePassword(current, next) }
                            .onSuccess { current = ""; next = ""; context.toast(tr("Passwort geändert. Andere Geräte wurden abgemeldet.")) }
                            .onFailure { context.toast(if (it is ApiException && it.status == 403) tr("Das aktuelle Passwort stimmt nicht.") else errorText(it)) }
                        busy = false
                    }
                },
                Modifier.padding(horizontal = 16.dp),
                enabled = !busy && current.isNotEmpty() && next.length >= MIN_PASSWORD,
            ) { Text(tr("Ändern")) }
            Note(tr("Alle anderen Geräte werden dabei abgemeldet. Dieses bleibt angemeldet."))
        }
    }
}

// ---------------------------------------------------------------- labels

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LabelsScreen(vm: AppViewModel, data: AppData) {
    var newName by remember { mutableStateOf("") }
    var coloring by remember { mutableStateOf<Label?>(null) }
    var renaming by remember { mutableStateOf<Label?>(null) }
    var deleting by remember { mutableStateOf<Label?>(null) }
    val labels = data.labels.sortedBy { it.name.lowercase() }
    val add = {
        if (newName.isNotBlank()) {
            val name = newName
            newName = ""
            vm.launch { vm.repo.createLabel(name, TOPIC_COLORS[data.labels.size % TOPIC_COLORS.size]) }
        }
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        Note(tr("Labels markieren Aufgaben quer über alle Projekte, zum Beispiel „Einkauf“ oder „Telefonat“, und gelten für alle Nutzer. Tipp auf den Punkt wählt die Farbe, auf den Namen benennt um."))
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                newName, { if (it.length <= 60) newName = it }, Modifier.weight(1f), label = { Text(tr("Neues Label")) }, singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { add() }),
            )
            Spacer(Modifier.width(8.dp))
            OutlinedButton(onClick = add, enabled = newName.isNotBlank()) { Text(tr("Hinzufügen")) }
        }
        if (labels.isEmpty()) EmptyHint(tr("Noch keine Labels."))
        if (labels.isNotEmpty()) CardGroup(Modifier.padding(top = 12.dp)) { labels.forEach { l ->
            ListItem(
                leadingContent = {
                    IconButton(onClick = { coloring = l }, Modifier.semantics { contentDescription = tr("Farbe von „{name}“ ändern", "name" to l.name) }) { ColorDot(l.color, 24) }
                },
                headlineContent = { Text(l.name, Modifier.fillMaxWidth().clickable { renaming = l }.padding(vertical = 8.dp)) },
                trailingContent = { IconButton(onClick = { deleting = l }) { Icon(Icons.Outlined.Delete, tr("Label „{name}“ löschen", "name" to l.name)) } },
            )
        } }
    }

    // All colours at once in a sheet instead of stepping through them (D-102, D-105).
    coloring?.let { l ->
        val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(onDismissRequest = { coloring = null }, sheetState = sheet) {
            Column(Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, bottom = 24.dp).navigationBarsPadding()) {
                Text(tr("Farbe"), style = MaterialTheme.typography.titleMedium)
                Text(l.name, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.size(16.dp))
                ColorSwatches(l.color) { c ->
                    coloring = null
                    if (!c.equals(l.color, ignoreCase = true)) vm.launch { vm.repo.updateLabel(l.id, mapOf("color" to JsonPrimitive(c))) }
                }
            }
        }
    }

    renaming?.let { l ->
        var text by remember(l.id) { mutableStateOf(l.name) }
        AlertDialog(
            onDismissRequest = { renaming = null },
            title = { Text(tr("Label umbenennen")) },
            text = { OutlinedTextField(text, { if (it.length <= 60) text = it }, singleLine = true) },
            confirmButton = {
                TextButton(onClick = {
                    renaming = null
                    if (text.trim() != l.name) vm.launch { vm.repo.updateLabel(l.id, mapOf("name" to JsonPrimitive(text.trim()))) }
                }, enabled = text.isNotBlank()) { Text(tr("Speichern")) }
            },
            dismissButton = { TextButton(onClick = { renaming = null }) { Text(tr("Abbrechen")) } },
        )
    }
    deleting?.let { l ->
        val used = data.tasks.count { l.id in it.labelIds }
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text(tr("„{name}“ löschen?", "name" to l.name)) },
            text = { Text(if (used > 0) tr("Das Label verschwindet bei allen ({n} Aufgaben, die du sehen kannst).", "n" to used) else tr("Das Label wird für alle gelöscht.")) },
            confirmButton = { TextButton(onClick = { deleting = null; vm.launch { vm.repo.deleteLabel(l.id) } }) { Text(tr("Löschen")) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

// ---------------------------------------------------------------- devices

@Composable
fun DevicesScreen() {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var devices by remember { mutableStateOf<List<Device>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var revoking by remember { mutableStateOf<Device?>(null) }
    suspend fun load() {
        runCatching { app.api.devices() }.onSuccess { devices = it; failed = false }.onFailure { failed = true }
    }
    LaunchedEffect(Unit) { load() }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        Note(tr("Jedes Gerät hat eine eigene Anmeldung. Ein verlorenes Gerät kannst du hier sperren."))
        Note(tr("Mit dem Schalter stellst du die Benachrichtigungen eines anderen Geräts ein. Einschalten wirkt bei einem Browser erst, wenn er sie dort selbst erlaubt hat."))
        when {
            failed -> Note(tr("Die Geräteliste gibt es nur mit Verbindung zum Server."))
            devices == null -> Note(tr("Lädt …"))
        }
        if (!devices.isNullOrEmpty()) CardGroup { devices?.forEach { d ->
            ListItem(
                headlineContent = { Text(d.name + if (d.current) " (${tr("dieses Gerät")})" else "") },
                supportingContent = {
                    Text(
                        listOfNotNull(
                            when (d.platform) { "android" -> "Android"; "web" -> "Browser"; else -> d.platform },
                            d.revokedAt?.let { tr("gesperrt {when}", "when" to formatTimestamp(it)) } ?: d.lastSeenAt?.let { tr("zuletzt aktiv {when}", "when" to formatTimestamp(it)) },
                            if (d.revokedAt != null || d.current) null
                            else if (!d.notificationsEnabled) tr("Benachrichtigungen aus")
                            else if (d.pushKind == null) tr("Benachrichtigungen dort noch nicht eingerichtet")
                            else null,
                        ).joinToString(" · "),
                    )
                },
                trailingContent = {
                    if (d.revokedAt == null && !d.current) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // Another device's notifications (D-188); that device takes the change over at its next sync.
                        Switch(d.notificationsEnabled, { on ->
                            scope.launch {
                                runCatching { app.api.updateDevice(d.id, buildJsonObject { put("notifications_enabled", on) }) }.onFailure { context.toast(errorText(it)) }
                                load()
                            }
                        })
                        OutlinedButton(onClick = { revoking = d }) { Text(tr("Sperren")) }
                    }
                },
                colors = if (d.revokedAt != null) androidx.compose.material3.ListItemDefaults.colors(headlineColor = MaterialTheme.colorScheme.onSurfaceVariant) else androidx.compose.material3.ListItemDefaults.colors(),
            )
        } }
    }
    revoking?.let { d ->
        AlertDialog(
            onDismissRequest = { revoking = null },
            title = { Text(tr("„{name}“ sperren?", "name" to d.name)) },
            text = { Text(tr("Das Gerät muss sich danach neu anmelden. Nicht übertragene Änderungen darauf gehen verloren.")) },
            confirmButton = {
                TextButton(onClick = {
                    revoking = null
                    scope.launch { runCatching { app.api.revokeDevice(d.id) }.onFailure { context.toast(errorText(it)) }; load() }
                }) { Text(tr("Sperren")) }
            },
            dismissButton = { TextButton(onClick = { revoking = null }) { Text(tr("Abbrechen")) } },
        )
    }
}

// ---------------------------------------------------------------- admin

@Composable
fun UsersScreen(session: SessionState) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var users by remember { mutableStateOf<List<SyncUser>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    // Codes of the links created here; the server only keeps their hashes (D-119).
    var codes by remember { mutableStateOf(mapOf<String, String>()) }
    var invites by remember { mutableStateOf<List<OpenInvite>>(emptyList()) }
    suspend fun loadInvites() {
        runCatching { app.api.invites() }.onSuccess { invites = it }
    }
    suspend fun load() {
        runCatching { app.api.users() }.onSuccess { users = it; failed = false }.onFailure { failed = true }
    }
    // Handing out admin rights needs the own password (D-201); the server says when.
    var confirming by remember { mutableStateOf<Pair<String, Map<String, JsonPrimitive>>?>(null) }
    fun send(id: String, fields: Map<String, JsonPrimitive>, password: String? = null) = scope.launch {
        runCatching { app.api.updateUser(id, JsonObject(fields + listOfNotNull(password?.let { "current_password" to JsonPrimitive(it) }))) }
            .onSuccess { confirming = null; load(); app.sync.schedule(0) }
            .onFailure {
                when ((it as? ApiException)?.code) {
                    "password_required" -> confirming = id to fields
                    "password_wrong" -> context.toast(tr("Das Passwort stimmt nicht."))
                    else -> context.toast(errorText(it))
                }
            }
    }
    var resetting by remember { mutableStateOf<SyncUser?>(null) }
    resetting?.let { u -> ResetPasswordDialog(u) { resetting = null } }
    fun patch(id: String, vararg fields: Pair<String, JsonPrimitive>) = send(id, fields.toMap())
    confirming?.let { (id, fields) ->
        var own by remember(id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { confirming = null },
            title = { Text(tr("Admin-Rechte vergeben")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(tr("Admins verwalten alle Konten, können Passwörter neu setzen und alles löschen."))
                    OutlinedTextField(
                        own, { own = it }, label = { Text(tr("Zur Bestätigung dein Passwort")) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                }
            },
            confirmButton = { TextButton(enabled = own.isNotEmpty(), onClick = { send(id, fields, own) }) { Text(tr("Bestätigen")) } },
            dismissButton = { TextButton(onClick = { confirming = null }) { Text(tr("Abbrechen")) } },
        )
    }
    LaunchedEffect(Unit) { load() }
    // Someone may have used a link while the app was in the background.
    androidx.lifecycle.compose.LifecycleResumeEffect(Unit) {
        scope.launch { loadInvites() }
        onPauseOrDispose { }
    }
    fun inviteLink(code: String) = "${session.serverUrl.trimEnd('/')}/#invite=${java.net.URLEncoder.encode(code, "UTF-8")}"

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 48.dp)) {
        TopSpacer()
        SectionHeader(tr("Konten"))
        CardGroup {
            if (failed) Note(tr("Die Nutzerliste gibt es nur mit Verbindung zum Server."))
            users?.forEach { u ->
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text(u.displayName, style = MaterialTheme.typography.bodyLarge, color = if (u.disabled) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
                    Text(u.username + if (u.disabled) " · " + tr("deaktiviert") else "", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                        FilterChip(u.role == "admin", { patch(u.id, "role" to JsonPrimitive(if (u.role == "admin") "user" else "admin")) }, label = { Text(tr("Admin")) }, enabled = u.id != session.me.id)
                        if (u.id != session.me.id) {
                            OutlinedButton(onClick = { patch(u.id, "disabled" to JsonPrimitive(!u.disabled)) }) { Text(if (u.disabled) tr("Aktivieren") else tr("Deaktivieren")) }
                            TextButton(onClick = { resetting = u }) { Text(tr("Neues Passwort")) }
                        }
                    }
                }
            }

        }
        SectionHeader(tr("Konto anlegen"))
        CardGroup {
            OutlinedTextField(
                username, { username = it.trim() }, Modifier.fillMaxWidth().padding(horizontal = 16.dp), label = { Text(tr("Benutzername")) }, singleLine = true,
                isError = username.isNotEmpty() && !USERNAME.matches(username),
                supportingText = { Text(tr("2–32 Zeichen: Buchstaben, Ziffern, . _ -")) },
            )
            OutlinedTextField(
                displayName, { if (it.length <= 60) displayName = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp), label = { Text(tr("Anzeigename")) }, singleLine = true,
            )
            OutlinedTextField(
                password, { password = it }, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                label = { Text(tr("Startpasswort (mind. {n} Zeichen)", "n" to MIN_PASSWORD)) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            )
            Button(
                onClick = {
                    scope.launch {
                        runCatching { app.api.createUser(username, displayName.trim(), password) }
                            .onSuccess { username = ""; displayName = ""; password = ""; context.toast(tr("Konto angelegt")); load(); app.sync.schedule(0) }
                            .onFailure { context.toast(errorText(it)) }
                    }
                },
                Modifier.padding(horizontal = 16.dp),
                enabled = USERNAME.matches(username) && displayName.isNotBlank() && password.length >= MIN_PASSWORD,
            ) { Text(tr("Anlegen")) }

        }
        SectionHeader(tr("Einladen"))
        CardGroup {
            Note(tr("Jeder Link gilt 72 Stunden und nur für ein Konto. Für mehrere Personen erzeugst du einfach mehrere Links. Die eingeladene Person öffnet ihn im Browser oder fügt ihn in der Android-App unter „Ich habe eine Einladung“ ein und legt Benutzername und Passwort selbst fest."))
            OutlinedButton(onClick = {
                scope.launch {
                    runCatching { app.api.createInvite() }
                        .onSuccess { codes = codes + (it.id to it.code); loadInvites() }
                        .onFailure { context.toast(errorText(it)) }
                }
            }, Modifier.padding(horizontal = 16.dp)) { Text(tr("Einladungslink erzeugen")) }
        }
        if (invites.isNotEmpty()) {
            SectionHeader(tr("Offene Einladungen"))
            CardGroup {
                // Newest first, so a link just created is at the top.
                for (i in invites.reversed()) {
                    val link = codes[i.id]?.let(::inviteLink)
                    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 4.dp)) {
                        Text(
                            link ?: tr("Link nur direkt nach dem Erzeugen sichtbar"),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (link != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            tr("gültig bis {when}", "when" to formatTimestamp(i.expiresAt)),
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (link != null) {
                                TextButton(onClick = {
                                    context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(tr("Einladung"), link))
                                    context.toast(tr("Link kopiert"))
                                }) { Icon(Icons.Outlined.ContentCopy, null); Spacer(Modifier.width(6.dp)); Text(tr("Kopieren")) }
                                TextButton(onClick = {
                                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, tr("Einladung zu Mantado: {link}", "link" to link))
                                    context.startActivity(Intent.createChooser(send, tr("Einladung teilen")))
                                }) { Icon(Icons.Outlined.Share, null); Spacer(Modifier.width(6.dp)); Text(tr("Teilen")) }
                            }
                            Spacer(Modifier.weight(1f))
                            TextButton(onClick = {
                                scope.launch {
                                    runCatching { app.api.deleteInvite(i.id) }
                                        .onSuccess { context.toast(tr("Einladung zurückgezogen")) }
                                        // 404: used just now, the reloaded list shows it.
                                        .onFailure { if ((it as? org.familytasks.app.data.ApiException)?.status != 404) context.toast(errorText(it)) }
                                    loadInvites()
                                }
                            }) { Text(tr("Zurückziehen")) }
                        }
                    }
                }
            }
        }
    }
}

/** A new password for someone who forgot theirs (D-207). */
@Composable
private fun ResetPasswordDialog(user: SyncUser, onClose: () -> Unit) {
    val context = LocalContext.current
    val app = context.app
    val scope = rememberCoroutineScope()
    var next by remember { mutableStateOf("") }
    var own by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(tr("Neues Passwort für {name}", "name" to user.displayName)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(tr("{name} wird auf allen Geräten abgemeldet und meldet sich mit dem neuen Passwort an. Ein zweiter Faktor wird ausgeschaltet.", "name" to user.displayName))
                OutlinedTextField(
                    next, { next = it }, label = { Text(tr("Neues Passwort (mind. {n} Zeichen)", "n" to MIN_PASSWORD)) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                )
                OutlinedTextField(
                    own, { own = it }, label = { Text(tr("Zur Bestätigung dein Passwort")) }, singleLine = true, visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                )
            }
        },
        confirmButton = {
            TextButton(enabled = !busy && next.length >= MIN_PASSWORD && own.isNotEmpty(), onClick = {
                busy = true
                scope.launch {
                    runCatching { app.api.resetPassword(user.id, next, own) }
                        .onSuccess { context.toast(tr("Neues Passwort gesetzt")); onClose() }
                        .onFailure { context.toast(if ((it as? ApiException)?.code == "password_wrong") tr("Das Passwort stimmt nicht.") else errorText(it)) }
                    busy = false
                }
            }) { Text(tr("Speichern")) }
        },
        dismissButton = { TextButton(onClick = onClose) { Text(tr("Abbrechen")) } },
    )
}
