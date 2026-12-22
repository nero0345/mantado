package org.familytasks.wear

// "Heute" on the watch: tick off, and dictate or type new tasks into the inbox (D-083, D-085).

import android.Manifest
import android.app.Activity
import android.app.RemoteInput
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognizerIntent
import android.util.Log
import android.view.inputmethod.EditorInfo
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.CompactButton
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.FilledIconButton
import androidx.wear.compose.material3.FilledTonalIconButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.LocalTextStyle
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.input.RemoteInputIntentHelper
import androidx.wear.input.wearableExtender
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import org.familytasks.wearlink.Colors
import org.familytasks.wearlink.Spoken
import org.familytasks.wearlink.WatchTask
import org.familytasks.wearlink.tr

class MainActivity : ComponentActivity() {
    /** Counts "start dictation" requests from the tile; each new value opens the speech input. */
    private val captureRequests = mutableIntStateOf(0)

    private val handler = Handler(Looper.getMainLooper())
    private val audio by lazy { getSystemService(AudioManager::class.java) }
    private val prefs by lazy { getSharedPreferences("dictation", Context.MODE_PRIVATE) }
    private val dictation by lazy { Dictation(prefs.getBoolean(KEY_RECORDINGS, false)) }
    private var recordings: AudioManager.AudioRecordingCallback? = null

    /** What was said; null when speech does not work and the keyboard has to do. */
    private val dictated = Channel<String?>(Channel.UNLIMITED)

    private val giveUp = Runnable {
        if (dictation.timeout(SystemClock.elapsedRealtime())) {
            Log.w(TAG, "speech input does not listen, closing it")
            // Its result arrives as soon as Mantado is in front, never over the watch face.
            finishActivity(REQUEST_DICTATION)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null && intent.getBooleanExtra(EXTRA_CAPTURE, false)) captureRequests.intValue++
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        setContent { WatchTheme { TodayScreen(captureRequests.intValue, ::dictate, dictated.receiveAsFlow()) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_CAPTURE, false)) captureRequests.intValue++
    }

    override fun onResume() {
        super.onResume()
        WatchUpdater.foreground = true
        WatchUpdater.refresh(this)
        // Sends what waits and asks the phone for a fresh list.
        lifecycleScope.launch { PhoneLink.sync(this@MainActivity) }
    }

    override fun onStop() {
        super.onStop()
        // The speech input covers Mantado, but Mantado is still in use (D-198): installing now would
        // end it in the middle of the dictation. The update waits for the next time.
        if (dictation.open) return
        // A received update waits until Mantado is closed (D-144).
        WatchUpdater.foreground = false
        WatchUpdater.install(this, interactive = false)
    }

    override fun onDestroy() {
        stopWatching()
        super.onDestroy()
    }

    /** Speech first; where it is missing, the system input (voice or keyboard), then our own field. */
    private fun dictate() {
        // A second tap before the speech input is in front.
        if (!dictation.open) startDictation(retry = false)
    }

    @Suppress("DEPRECATION") // Only a request code of our own lets finishActivity close a stuck speech input.
    private fun startDictation(retry: Boolean) {
        for (intent in dictationIntents()) {
            try {
                startActivityForResult(intent, REQUEST_DICTATION)
            } catch (e: ActivityNotFoundException) {
                continue
            }
            dictation.started(retry)
            // The picker of Wear OS waits for a choice, so silence is normal there.
            if (intent.action == RecognizerIntent.ACTION_RECOGNIZE_SPEECH) watchDictation()
            return
        }
        dictated.trySend(null)
    }

    private fun watchDictation() {
        stopWatching()
        val before = audio.activeRecordingConfigurations.map { it.clientAudioSessionId }.toSet()
        val callback = object : AudioManager.AudioRecordingCallback() {
            override fun onRecordingConfigChanged(configs: List<AudioRecordingConfiguration>) {
                if (configs.all { it.clientAudioSessionId in before }) return
                dictation.recording()
                prefs.edit().putBoolean(KEY_RECORDINGS, true).apply()
                stopWatching()
            }
        }
        recordings = callback
        audio.registerAudioRecordingCallback(callback, handler)
        handler.postDelayed(giveUp, Dictation.START_MS)
    }

    private fun stopWatching() {
        handler.removeCallbacks(giveUp)
        recordings?.let(audio::unregisterAudioRecordingCallback)
        recordings = null
    }

    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_DICTATION) return
        stopWatching()
        val next = dictation.closed(SystemClock.elapsedRealtime())
        val text = if (resultCode == Activity.RESULT_OK) dictationResult(data) else null
        when {
            text != null -> dictated.trySend(text)
            next == Dictation.Next.RETRY -> startDictation(retry = true)
            next == Dictation.Next.KEYBOARD -> dictated.trySend(null)
        }
    }

    companion object {
        private const val TAG = "Dictation"
        private const val REQUEST_DICTATION = 2
        private const val KEY_RECORDINGS = "recordings_seen"
        const val EXTRA_CAPTURE = "capture"
        private const val INPUT_KEY = "title"

        fun captureIntent(context: Context) = Intent(context, MainActivity::class.java).putExtra(EXTRA_CAPTURE, true)

        /** The system's speech input; the keyboard/voice picker where speech is missing. */
        fun dictationIntents(): List<Intent> {
            val speech = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PROMPT, tr("Neue Aufgabe"))
            val input = RemoteInputIntentHelper.createActionRemoteInputIntent()
            RemoteInputIntentHelper.putRemoteInputsExtra(
                input,
                listOf(
                    RemoteInput.Builder(INPUT_KEY).setLabel(tr("Neue Aufgabe")).wearableExtender {
                        setEmojisAllowed(false)
                        setInputActionType(EditorInfo.IME_ACTION_DONE)
                    }.build(),
                ),
            )
            return listOf(speech, input)
        }

        fun dictationResult(data: Intent?): String? {
            data ?: return null
            data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { return it.trim().ifEmpty { null } }
            return RemoteInput.getResultsFromIntent(data)?.getCharSequence(INPUT_KEY)?.toString()?.trim()?.ifEmpty { null }
        }
    }
}

private val Accent = Color(0xFFA9CDE3)

@Composable
fun WatchTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ColorScheme(
            primary = Accent,
            onPrimary = Color(0xFF13202C),
            primaryContainer = Color(0xFF22384D),
            onPrimaryContainer = Color(0xFFC6DEEC),
            primaryDim = Color(0xFF8FB8D1),
            // The same blue-grey as the tile (TodayTileService) instead of the library's purple.
            secondary = Color(0xFFC6DEEC),
            secondaryDim = Color(0xFFA9CDE3),
            secondaryContainer = Color(0xFF22384D),
            onSecondary = Color(0xFF13202C),
            onSecondaryContainer = Color(0xFFC6DEEC),
            surfaceContainerLow = Color(0xFF13202C),
            surfaceContainer = Color(0xFF1A2632),
            surfaceContainerHigh = Color(0xFF22384D),
            onSurface = Color(0xFFE6EEF4),
            onSurfaceVariant = Color(0xFF9DB0BF),
            outline = Color(0xFF6F879B),
            outlineVariant = Color(0xFF2E4254),
            error = Color(0xFFFF8A80),
        ),
        content = content,
    )
}

/** What the watch shows: the list, the keyboard input, or the confirmation after a capture. */
private sealed interface Screen {
    data object Today : Screen
    data object Typing : Screen
    /** Version, phone and "Nach Update suchen" (D-176). */
    data object Info : Screen

    /** After a capture (D-085); [sent] is null while the phone is asked, then whether it took the task. */
    data class Captured(val ids: List<String>, val titles: List<String>, val typed: Boolean, val sent: Boolean? = null) : Screen
}

/** Longest dictated title, as on the phone (SharedText.MAX_TITLE). */
private const val MAX_TITLE = 120

/** The confirmation goes back to the list by itself after this long. */
private const val CAPTURED_MS = 10_000L

@Composable
private fun TodayScreen(captureRequest: Int, dictate: () -> Unit, dictated: Flow<String?>) {
    val context = LocalContext.current
    val store = WatchStore.get(context)
    val state by store.state.collectAsStateWithLifecycle()
    val update by WatchUpdater.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var screen by remember { mutableStateOf<Screen>(Screen.Today) }

    fun capture(titles: List<String>, typed: Boolean) {
        if (titles.isEmpty()) return
        val actions = titles.map(store::capture)
        val captured = Screen.Captured(actions.map { it.id }, actions.map { it.title }, typed)
        screen = captured
        scope.launch {
            val sent = PhoneLink.sync(context)
            if (screen == captured) screen = captured.copy(sent = sent)
        }
    }

    LaunchedEffect(Unit) {
        dictated.collect { if (it == null) screen = Screen.Typing else capture(Spoken.tasks(it, MAX_TITLE), typed = false) }
    }
    LaunchedEffect(captureRequest) { if (captureRequest > 0) dictate() }

    fun toggle(task: WatchTask, done: Boolean) {
        store.setDone(task.id, done)
        WatchSurfaces.refresh(context)
        scope.launch { PhoneLink.sync(context) }
    }

    val onUpdate = {
        when (update) {
            is UpdateState.NeedsPermission -> context.startActivity(WatchUpdater.permissionIntent(context))
            else -> WatchUpdater.install(context, interactive = true)
        }
    }

    BackHandler(enabled = screen != Screen.Today) { screen = Screen.Today }
    AppScaffold {
        when (val s = screen) {
            Screen.Today -> TodayList(
                state, update, ::toggle, onDictate = dictate, onType = { screen = Screen.Typing }, onUpdate = onUpdate,
                onInfo = { screen = Screen.Info },
            )
            Screen.Info -> InfoScreen(state, update, onUpdate)
            // Typed text stays one task; only dictation is split at a comma (D-146).
            Screen.Typing -> TypingScreen(onSave = { capture(listOf(it), typed = true) })
            is Screen.Captured -> CapturedScreen(
                s,
                onAnother = { if (s.typed) screen = Screen.Typing else dictate() },
                onDone = { screen = Screen.Today },
            )
        }
    }
}

@Composable
private fun TodayList(
    state: WatchState,
    update: UpdateState,
    onToggle: (WatchTask, Boolean) -> Unit,
    onDictate: () -> Unit,
    onType: () -> Unit,
    onUpdate: () -> Unit,
    onInfo: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val shown = state.shown?.takeIf { it.loggedIn }
    val status = statusLine(state)
    ScreenScaffold(
        scrollState = listState,
        edgeButton = {
            EdgeButton(onClick = onDictate) {
                Icon(painterResource(R.drawable.ic_mic), contentDescription = tr("Neue Aufgabe diktieren"))
            }
        },
    ) { padding ->
        TransformingLazyColumn(state = listState, contentPadding = padding) {
            item { ListHeader { Text(tr("Heute")) } }
            // New tasks right at the top: with a long list the edge button is far down (D-133).
            item {
                Row(
                    Modifier.fillMaxWidth().padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                ) {
                    // Speaking is the main way in, so it carries the accent colour.
                    FilledIconButton(onClick = onDictate) {
                        Icon(painterResource(R.drawable.ic_mic), contentDescription = tr("Neue Aufgabe diktieren"))
                    }
                    FilledTonalIconButton(onClick = onType) {
                        Icon(painterResource(R.drawable.ic_keyboard), contentDescription = tr("Neue Aufgabe tippen"))
                    }
                }
            }
            updateText(update)?.let { (text, button) ->
                item { UpdateCard(text, button, onUpdate) }
            }
            if (shown != null) {
                items(shown.tasks, key = { it.id }) { task ->
                    TaskItem(task, shown.today) { onToggle(task, it) }
                }
                if (shown.tasks.isEmpty()) {
                    item {
                        Text(
                            tr("Für heute ist nichts offen."),
                            Modifier.fillMaxWidth().padding(vertical = 12.dp),
                            textAlign = TextAlign.Center,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }
            if (status != null) {
                item {
                    Text(
                        status,
                        Modifier.fillMaxWidth().padding(top = 8.dp, start = 8.dp, end = 8.dp),
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            // At the very end, out of the way of the list (D-176).
            item {
                CompactButton(onClick = onInfo, modifier = Modifier.padding(top = 8.dp)) { Text(tr("Version und Updates")) }
            }
        }
    }
}

/**
 * "Version und Updates" (D-176): which version runs, how the phone link stands, and a button that
 * has the phone ask the server for a newer watch app right away.
 */
@Composable
private fun InfoScreen(state: WatchState, update: UpdateState, onUpdate: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberTransformingLazyColumnState()
    val info = remember { context.packageManager.getPackageInfo(context.packageName, 0) }
    var check by remember { mutableStateOf<UpdateCheck?>(null) }
    var askedAt by remember { mutableStateOf(0L) }
    // The phone answers with a snapshot; one that arrives after asking settles it.
    LaunchedEffect(state.receivedAt, askedAt) {
        if (check == UpdateCheck.ASKING && state.receivedAt >= askedAt) check = UpdateCheck.ANSWERED
    }
    LaunchedEffect(askedAt) {
        if (askedAt == 0L) return@LaunchedEffect
        delay(20_000)
        if (check == UpdateCheck.ASKING) check = UpdateCheck.NO_ANSWER
    }
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    ScreenScaffold(
        scrollState = listState,
        edgeButton = {
            EdgeButton(
                onClick = {
                    check = UpdateCheck.ASKING
                    askedAt = System.currentTimeMillis()
                    scope.launch { if (!PhoneLink.sync(context, checkUpdate = true)) check = UpdateCheck.NO_PHONE }
                },
                enabled = check != UpdateCheck.ASKING,
            ) { Text(tr("Nach Update suchen")) }
        },
    ) { padding ->
        TransformingLazyColumn(state = listState, contentPadding = padding) {
            item { ListHeader { Text("Mantado") } }
            item {
                Text(
                    tr("Version {version}", "version" to (info.versionName ?: info.longVersionCode.toString())),
                    Modifier.fillMaxWidth(), textAlign = TextAlign.Center, style = MaterialTheme.typography.titleMedium,
                )
            }
            item {
                Text(
                    phoneText(state), Modifier.fillMaxWidth().padding(top = 6.dp), textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodySmall, color = muted,
                )
            }
            updateText(update)?.let { (text, button) -> item { UpdateCard(text, button, onUpdate) } }
            updateCheckText(check, info.longVersionCode, state.snapshot, update)?.let { text ->
                item {
                    Text(
                        text, Modifier.fillMaxWidth().padding(top = 8.dp), textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
        }
    }
}

/** A received watch update (D-144): what is going on and the one thing to tap. */
@Composable
private fun UpdateCard(text: String, button: String, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    androidx.compose.foundation.layout.Column(
        Modifier.fillMaxWidth().padding(vertical = 4.dp)
            .background(colors.primaryContainer, RoundedCornerShape(20.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodySmall, color = colors.onPrimaryContainer)
        CompactButton(onClick = onClick, modifier = Modifier.padding(top = 6.dp)) { Text(button) }
    }
}

/** A text field that opens the watch keyboard right away. */
@Composable
private fun TypingScreen(onSave: (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val listState = rememberTransformingLazyColumnState()
    fun save() = text.trim().takeIf { it.isNotEmpty() }?.let(onSave)
    LaunchedEffect(Unit) {
        focus.requestFocus()
        keyboard?.show()
    }
    ScreenScaffold(
        scrollState = listState,
        edgeButton = { EdgeButton(onClick = { save() }, enabled = text.isNotBlank()) { Text(tr("Speichern")) } },
    ) { padding ->
        TransformingLazyColumn(state = listState, contentPadding = padding) {
            item { ListHeader { Text(tr("Neue Aufgabe")) } }
            item {
                val colors = MaterialTheme.colorScheme
                BasicTextField(
                    value = text,
                    onValueChange = { text = it },
                    modifier = Modifier.fillMaxWidth().focusRequester(focus)
                        .background(colors.surfaceContainer, RoundedCornerShape(24.dp))
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
                    cursorBrush = SolidColor(colors.primary),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { save() }),
                    maxLines = 3,
                    decorationBox = { field ->
                        if (text.isEmpty()) Text(tr("Titel"), style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant)
                        field()
                    },
                )
            }
        }
    }
}

/** "Noch eine" (D-085): the next task right away, by the same way as the last one. */
@Composable
private fun CapturedScreen(s: Screen.Captured, onAnother: () -> Unit, onDone: () -> Unit) {
    val listState = rememberTransformingLazyColumnState()
    LaunchedEffect(s.ids) {
        delay(CAPTURED_MS)
        onDone()
    }
    ScreenScaffold(
        scrollState = listState,
        edgeButton = { EdgeButton(onClick = onAnother) { Text(tr("Noch eine")) } },
    ) { padding ->
        TransformingLazyColumn(state = listState, contentPadding = padding) {
            item {
                Icon(
                    painterResource(R.drawable.ic_check), contentDescription = null,
                    modifier = Modifier.size(32.dp), tint = MaterialTheme.colorScheme.primary,
                )
            }
            // "Milch Komma Brot holen" became two tasks: each on its own line.
            items(s.titles) { title ->
                Text(
                    title, Modifier.fillMaxWidth(), textAlign = TextAlign.Center,
                    style = (if (s.titles.size > 1) MaterialTheme.typography.titleSmall else MaterialTheme.typography.titleMedium).copy(hyphens = Hyphens.Auto),
                    maxLines = 3, overflow = TextOverflow.Ellipsis,
                )
            }
            item {
                Text(
                    capturedStatus(s.sent), Modifier.fillMaxWidth(), textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            item {
                CompactButton(onClick = onDone, modifier = Modifier.padding(top = 4.dp)) { Text(tr("Fertig")) }
            }
        }
    }
}

@Composable
private fun TaskItem(task: WatchTask, today: String, onChange: (Boolean) -> Unit) {
    val meta = watchMeta(task, today)
    val overdue = isOverdue(task, today) && !task.done
    Button(
        onClick = { onChange(!task.done) },
        // Still a check box for TalkBack.
        modifier = Modifier.fillMaxWidth().semantics {
            role = Role.Checkbox
            toggleableState = ToggleableState(task.done)
        },
        colors = ButtonDefaults.filledTonalButtonColors(
            containerColor = if (task.done) MaterialTheme.colorScheme.surfaceContainerLow else MaterialTheme.colorScheme.surfaceContainer,
            contentColor = if (task.done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
        ),
        icon = { TaskCircle(task) },
        secondaryLabel = meta?.let {
            {
                // The project symbol in its colour, as on the phone (D-171); a project without a
                // symbol gets a dot in its colour (D-175). The watch is always dark.
                val icon = LucideIcons.forKey(task.topicIcon)
                val color = task.topicColor?.let(::watchColor)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (icon != null) {
                        Icon(icon, null, Modifier.padding(end = 4.dp).size(14.dp), tint = color ?: MaterialTheme.colorScheme.onSurfaceVariant)
                    } else if (task.topic != null && color != null) {
                        Box(Modifier.padding(end = 5.dp).size(8.dp).background(color, CircleShape))
                    }
                    Text(
                        it, maxLines = 2, overflow = TextOverflow.Ellipsis,
                        color = if (overdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        },
    ) {
        Text(
            task.title, maxLines = 3, overflow = TextOverflow.Ellipsis,
            textDecoration = if (task.done) TextDecoration.LineThrough else null,
            // Long German words ("Geburtstagsgeschenk") break with a hyphen, not anywhere.
            style = LocalTextStyle.current.copy(hyphens = Hyphens.Auto),
        )
    }
}

/** The round tick of the phone and the web: filled when done, red for priority 3. */
@Composable
private fun TaskCircle(task: WatchTask) {
    val colors = MaterialTheme.colorScheme
    val ring = when {
        task.done -> colors.primary
        task.priority == 3 -> colors.error
        else -> colors.outline
    }
    Box(
        Modifier.size(24.dp).background(if (task.done) colors.primary else Color.Transparent, CircleShape).border(2.dp, ring, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (task.done) Icon(painterResource(R.drawable.ic_check), null, Modifier.size(16.dp), tint = colors.onPrimary)
    }
}

/** A project colour, lightened for the dark watch screen. */
private fun watchColor(hex: String): Color? = tileColor(Colors.darkVariant(hex))?.let { Color(it) }
