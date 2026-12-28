package org.familytasks.app.ui

// Navigation: bottom bar with Heute, Aufgaben (D-100), Kalender, Projekte (topics, D-099), Einstellungen; detail and topic screens on top.

import org.familytasks.app.core.QuickParser
import org.familytasks.app.core.Task
import org.familytasks.app.core.QuickPartKind
import org.familytasks.app.core.describeDay
import android.Manifest
import android.content.Context
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.DashboardCustomize
import androidx.compose.material.icons.outlined.RestoreFromTrash
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import org.familytasks.app.core.StartScope
import org.familytasks.app.core.TaskPreset
import org.familytasks.app.core.TaskSearch
import org.familytasks.app.core.Topic
import org.familytasks.app.core.addDays
import org.familytasks.app.core.countInbox
import org.familytasks.app.core.nextWeekStart
import org.familytasks.app.data.SessionState
import org.familytasks.app.sync.SyncStatus
import org.familytasks.wearlink.N_
import org.familytasks.wearlink.tr

private data class Tab(val route: String, val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector)

private val TABS = listOf(
    Tab("start", N_("Heute"), Icons.Outlined.Today),
    Tab("tasks", N_("Aufgaben"), Icons.Outlined.Checklist),
    Tab("calendar", N_("Kalender"), Icons.Outlined.CalendarMonth),
    Tab("topics", N_("Projekte"), Icons.Outlined.Folder),
    Tab("settings", N_("Mehr"), Icons.Outlined.Settings),
)

@Composable
fun AppRoot(openTask: StateFlow<String?>, onTaskOpened: () -> Unit) {
    val vm: AppViewModel = viewModel()
    val session by vm.session.collectAsState()
    val s = session
    val ui = LocalContext.current.let { remember { it.getSharedPreferences("ui", Context.MODE_PRIVATE) } }
    // The introduction (D-137): before the first login, and whenever "Mehr" asks for it.
    var intro by remember { mutableStateOf(Intro.pending(ui.getBoolean(Intro.SEEN, false), s != null)) }
    LaunchedEffect(s != null) { if (s != null) ui.edit().putBoolean(Intro.SEEN, true).apply() }
    androidx.compose.foundation.layout.Box {
        if (s == null) LoginScreen() else Main(vm, s, openTask, onTaskOpened) { intro = true }
        if (intro) IntroScreen {
            ui.edit().putBoolean(Intro.SEEN, true).apply()
            // What the introduction showed needs no tip on the start page (D-180).
            Tips.markSeen(ui, Tips.IN_INTRO)
            intro = false
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Main(vm: AppViewModel, session: SessionState, openTask: StateFlow<String?>, onTaskOpened: () -> Unit, showIntro: () -> Unit) {
    val context = LocalContext.current
    val nav = rememberNavController()
    val data by vm.data.collectAsState()
    val status by vm.syncStatus.collectAsState()
    val pendingTask by openTask.collectAsState()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "start"
    val ui = remember { context.getSharedPreferences("ui", Context.MODE_PRIVATE) }
    var scope by remember { mutableStateOf(if (ui.getString("start_scope", "mine") == "delegated") StartScope.DELEGATED else StartScope.MINE) }
    var quickAdd by remember { mutableStateOf(false) }
    // The project chosen in the quick entry stays chosen, like on the web (D-102).
    val quickTopic = remember { mutableStateOf<String?>(null) }
    var newTopic by remember { mutableStateOf(false) }
    var editTopic by remember { mutableStateOf<String?>(null) }
    var saveTemplate by remember { mutableStateOf<TemplateSource?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val calendar = remember { CalendarState(ui, data.today) }
    // Kept here, so search and filters survive a look at a task (D-100).
    val taskSearch = remember { mutableStateOf(TaskSearch()) }
    val me = session.me
    val update by vm.app.updates.available.collectAsState()
    val checks = androidx.compose.runtime.rememberCoroutineScope()
    // Each time the app comes to the front, at most every few hours (D-125).
    androidx.lifecycle.compose.LifecycleResumeEffect(session.serverUrl) {
        val job = checks.launch { vm.app.updates.check() }
        onPauseOrDispose { job.cancel() }
    }

    // Ask once for the notification permission (Android 13+).
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33 && !ui.getBoolean("asked_notifications", false)) {
            ui.edit().putBoolean("asked_notifications", true).apply()
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
    var addTo by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingTask) {
        pendingTask?.let {
            when (it) {
                // App shortcut or quick settings tile (D-121): the quick entry on "Heute".
                org.familytasks.app.MainActivity.OPEN_NEW_TASK, org.familytasks.app.MainActivity.OPEN_TODAY, org.familytasks.app.MainActivity.OPEN_SUMMARY -> {
                    nav.navigate("start") { popUpTo("start") { inclusive = true }; launchSingleTop = true }
                    // The morning summary counts "Meine" (D-187).
                    if (it == org.familytasks.app.MainActivity.OPEN_SUMMARY) scope = StartScope.MINE
                    if (it == org.familytasks.app.MainActivity.OPEN_NEW_TASK) quickAdd = true
                }
                // The shopping list widget (D-213): the list, or the list with the cursor in the field.
                else -> if (it.startsWith(org.familytasks.app.MainActivity.OPEN_TOPIC)) {
                    val id = it.removePrefix(org.familytasks.app.MainActivity.OPEN_TOPIC).removeSuffix("+")
                    if (it.endsWith("+")) addTo = id
                    nav.navigate("topic/$id") { popUpTo("start"); launchSingleTop = true }
                } else nav.navigate("task/$it") { launchSingleTop = true }
            }
            onTaskOpened()
        }
    }
    // "Rückgängig" after deleting (D-154). The deletion runs out in PendingDeletes, not here, so
    // it also happens if this screen goes away; the snackbar only offers the way back.
    LaunchedEffect(Unit) {
        vm.app.pendingDeletes.requests.collect { d ->
            launch {
                val result = kotlinx.coroutines.withTimeoutOrNull(org.familytasks.app.data.PendingDeletes.UNDO_MS) {
                    snackbar.showSnackbar(d.message, actionLabel = tr("Rückgängig"), duration = androidx.compose.material3.SnackbarDuration.Indefinite)
                }
                if (result == androidx.compose.material3.SnackbarResult.ActionPerformed) vm.app.pendingDeletes.undo(d)
            }
        }
    }
    LaunchedEffect(Unit) {
        vm.notices.collect { n ->
            launch {
                val result = snackbar.showSnackbar(n.message, actionLabel = n.action, duration = androidx.compose.material3.SnackbarDuration.Long)
                if (result == androidx.compose.material3.SnackbarResult.ActionPerformed) n.run()
            }
        }
    }
    val problems by vm.app.sync.problems.collectAsState()
    LaunchedEffect(problems) {
        if (problems.isNotEmpty()) {
            snackbar.showSnackbar(tr("Eine Änderung hat der Server nicht übernommen (keine Berechtigung oder gelöscht)."))
            vm.app.sync.clearProblems()
        }
    }

    // Several tasks at once (D-163): picked with a long press, gone on another screen.
    val selection by vm.selection.collectAsState()
    val selectedTasks = data.tasks.filter { it.id in selection }
    LaunchedEffect(route) { vm.clearSelection() }
    val bulkUpdate = { tasks: List<Task>, fields: (Task) -> org.familytasks.app.data.Fields, message: (Int) -> String ->
        vm.clearSelection()
        checks.launch {
            val undo = vm.repo.updateTasks(tasks, fields)
            val result = snackbar.showSnackbar(message(undo.size), actionLabel = tr("Rückgängig"), duration = androidx.compose.material3.SnackbarDuration.Long)
            if (result == androidx.compose.material3.SnackbarResult.ActionPerformed) vm.repo.restore(undo)
        }
        Unit
    }

    val taskId = entry?.arguments?.getString("id")?.takeIf { route.startsWith("task/") }
    val topicId = entry?.arguments?.getString("id")?.takeIf { route.startsWith("topic/") }
    val title = when {
        route == "start" -> tr("Heute")
        route == "tasks" -> tr("Aufgaben")
        route == "calendar" -> tr("Kalender")
        route == "topics" -> tr("Projekte")
        route == "settings" -> tr("Einstellungen")
        route == "templates" -> tr("Vorlagen")
        route == "trash" -> tr("Zuletzt gelöscht")
        route == "review" -> tr("Wochenrückblick")
        route == "settings/profile" -> tr("Profil")
        route == "settings/labels" -> tr("Labels")
        route == "settings/security" -> tr("Zweiter Faktor")
        route == "settings/devices" -> tr("Geräte")
        route == "settings/keys" -> tr("Zugangsschlüssel")
        route == "settings/backup" -> tr("Backup")
        route == "settings/users" -> tr("Nutzer verwalten")
        route == "settings/connect" -> tr("Mit Server verbinden")
        route == "settings/storage" -> tr("Speicher für Anhänge")
        route == "settings/appearance" -> tr("Sprache, Farbe und Manta")
        route == "settings/notifications" -> tr("Benachrichtigungen")
        route == "settings/reminders" -> tr("Erinnerungen")
        route == "settings/reliability" -> tr("Zuverlässigkeit")
        route == "settings/lock" -> tr("App-Sperre")
        route == "settings/watch" -> tr("Uhr-App")
        route == "settings/updates" -> tr("Aktualisierung")
        route == "settings/data" -> tr("Sicherung und Daten")
        route.startsWith("settings/help") -> tr("Hilfe")
        topicId != null -> data.topicsById[topicId]?.name ?: tr("Projekt")
        taskId != null -> tr("Aufgabe")
        else -> ""
    }
    val top = TABS.any { it.route == route }

    // The question marks (D-139) open the help screen at their entry.
    androidx.compose.runtime.CompositionLocalProvider(LocalOpenHelp provides { id: String -> nav.navigate("settings/help?open=$id") }) {
    androidx.compose.foundation.layout.Box(Modifier.fillMaxSize()) {
    Scaffold(
        topBar = {
            // Main tabs get the blue wave header of design B (D-106), sub screens a flat hint of it
            // (D-107). Switching cross-fades and the height follows smoothly (D-108).
            // The title travels with the header, so a fading header keeps its own title.
            androidx.compose.animation.AnimatedContent(
                targetState = top to title,
                contentKey = { it.first },
                transitionSpec = {
                    (androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)) togetherWith
                        androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(220)))
                        .using(androidx.compose.animation.SizeTransform(clip = false))
                },
                label = "header",
            ) { (isTop, shownTitle) ->
                if (isTop) WaveHeader(
                    shownTitle,
                    subtitle = if (route == "start") headerDate(data.today) else null,
                ) {
                    if (status.state == SyncStatus.State.OFFLINE) Icon(Icons.Outlined.CloudOff, tr("Offline"), Modifier.padding(end = 12.dp))
                    when (route) {
                        "start" -> IconButton(onClick = { nav.navigate("review") }) { Icon(Icons.Outlined.BarChart, tr("Wochenrückblick")) }
                        // Without a server deleting stays final (D-216).
                        "tasks" -> if (!session.isLocal) IconButton(onClick = { nav.navigate("trash") }) { Icon(Icons.Outlined.RestoreFromTrash, tr("Zuletzt gelöscht")) }
                        "topics" -> IconButton(onClick = { nav.navigate("templates") }) { Icon(Icons.Outlined.DashboardCustomize, tr("Vorlagen")) }
                    }
                } else androidx.compose.foundation.layout.Column {
                    FlatWaveBand()
                    TopAppBar(
                        title = { Text(shownTitle) },
                        windowInsets = androidx.compose.foundation.layout.WindowInsets(0),
                        colors = androidx.compose.material3.TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
                        navigationIcon = { IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, tr("Zurück")) } },
                        actions = {
                            if (status.state == SyncStatus.State.OFFLINE) Icon(Icons.Outlined.CloudOff, tr("Offline"), Modifier.padding(end = 12.dp), tint = LocalExtraColors.current.warning)
                            val topic = topicId?.let { data.topicsById[it] }
                            val open = remember(data.tasks, topic?.id) { topic?.let { org.familytasks.app.core.templateTasksOfTopic(data.tasks, it.id) }.orEmpty() }
                            if (topic != null && open.isNotEmpty()) IconButton(onClick = { saveTemplate = TemplateSource(topic.name, open, topic.id) }) {
                                Icon(Icons.Outlined.DashboardCustomize, tr("Als Vorlage speichern"))
                            }
                            if (topic != null) IconButton(onClick = { editTopic = topic.id }) { Icon(Icons.Outlined.Edit, tr("Projekt bearbeiten")) }
                        },
                    )
                    BarFade()
                }
            }
        },
        bottomBar = {
            if (selectedTasks.isNotEmpty()) BulkBar(
                selectedTasks, data, onClose = vm::clearSelection, onUpdate = bulkUpdate,
                onDelete = { tasks ->
                    vm.clearSelection()
                    vm.app.pendingDeletes.delete(
                        tasks.map { it.id },
                        if (tasks.size == 1) tr("„{title}“ gelöscht", "title" to tasks[0].title) else tr("{n} Aufgaben gelöscht", "n" to tasks.size),
                    )
                },
            ) else
            // Slides in and out instead of appearing at once, so the content does not jump (D-108).
            androidx.compose.animation.AnimatedVisibility(
                top,
                enter = androidx.compose.animation.expandVertically(androidx.compose.animation.core.tween(220)) + androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)),
                exit = androidx.compose.animation.shrinkVertically(androidx.compose.animation.core.tween(220)) + androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(220)),
            ) { NavigationBar {
                TABS.forEach { tab ->
                    NavigationBarItem(
                        selected = route == tab.route,
                        onClick = { nav.navigate(tab.route) { popUpTo("start") { saveState = true }; launchSingleTop = true; restoreState = true } },
                        icon = {
                            val inboxCount = if (tab.route == "tasks") countInbox(data.activeTasks, data.topicsById.keys, me.id) else 0
                            when {
                                inboxCount > 0 -> BadgedBox(badge = { Badge { Text("$inboxCount") } }) { Icon(tab.icon, null) }
                                tab.route == "settings" && update != null -> BadgedBox(badge = { Badge() }) { Icon(tab.icon, tr("Neue Version verfügbar")) }
                                else -> Icon(tab.icon, null)
                            }
                        },
                        label = { Text(tr(tab.label), maxLines = 1) },
                    )
                }
            } }
        },
        floatingActionButton = {
            when {
                selectedTasks.isNotEmpty() -> {}
                route == "topics" -> AddButton(onClick = { newTopic = true }) { Icon(Icons.Outlined.Add, tr("Neues Topic")) }
                route == "calendar" -> AddButton(onClick = { calendar.newDraft(data.today) }) { Icon(Icons.Outlined.Add, tr("Neue Aufgabe")) }
                route == "start" && scope == StartScope.MINE || route == "tasks" && taskSearch.value.preset in setOf(TaskPreset.INBOX, TaskPreset.ALL) || topicId != null && data.topicsById[topicId]?.archived != true ->
                    AddButton(onClick = { quickAdd = true }) { Icon(Icons.Outlined.Add, tr("Neue Aufgabe")) }
            }
        },
        snackbarHost = {
            // Like the web toast: text colour as background, the action in the same light colour,
            // bold. Material's inversePrimary is a dark blue that is hard to read here (D-154).
            val theme = LocalColorTheme.current
            SnackbarHost(snackbar) { data ->
                androidx.compose.material3.Snackbar(
                    data,
                    containerColor = theme["text"],
                    contentColor = theme["bg"],
                    actionColor = theme["bg"],
                )
            }
        },
    ) { padding ->
        // The content starts under the wave (or the fade of a sub screen's bar), so it scrolls away
        // under it instead of ending at a straight edge; each screen begins with TopSpacer().
        val overlap by androidx.compose.animation.core.animateDpAsState(if (top) WAVE_HEIGHT else FADE_HEIGHT, label = "overlap")
        androidx.compose.runtime.CompositionLocalProvider(LocalTopOverlap provides overlap) {
        NavHost(
            nav, startDestination = "start",
            modifier = Modifier.padding(top = (padding.calculateTopPadding() - overlap).coerceAtLeast(0.dp), bottom = padding.calculateBottomPadding()).fillMaxSize(),
            enterTransition = { androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)) },
            exitTransition = { androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(220)) },
            popEnterTransition = { androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)) },
            popExitTransition = { androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(220)) },
        ) {
            composable("start") {
                StartScreen(vm, data, me.id, scope, { scope = it; ui.edit().putString("start_scope", if (it == StartScope.DELEGATED) "delegated" else "mine").apply() }) { nav.openTask(it) }
            }
            composable("tasks") { TasksScreen(vm, data, me.id, taskSearch) { nav.openTask(it) } }
            composable("calendar") { CalendarScreen(vm, data, me.id, calendar) { nav.openTask(it) } }
            composable("topics") { TopicsScreen(vm, data, me.id) { nav.navigate("topic/$it") } }
            composable("topic/{id}") { e -> e.arguments?.getString("id")!!.let { id -> TopicScreen(vm, data, me.id, id, addTo == id, { addTo = null }) { nav.openTask(it) } } }
            composable("task/{id}") { e ->
                val task = data.tasksById[e.arguments?.getString("id")]
                when {
                    task != null -> TaskDetailScreen(vm, data, me, task, onDuplicated = { id ->
                        // The copy takes the place of the original: back leads to the list.
                        nav.popBackStack()
                        nav.openTask(id)
                    }, onSaveTemplate = { saveTemplate = TemplateSource(task.title, listOf(task), task.topicId) }) { nav.popBackStack() }
                    data.loaded -> Text(tr("Diese Aufgabe gibt es auf diesem Gerät nicht (mehr)."), Modifier.padding(16.dp))
                }
            }
            composable("templates") { TemplatesScreen(vm, data, me.id) { nav.navigate("topic/$it") } }
            composable("trash") { TrashScreen(vm) }
            composable("review") { ReviewScreen(vm, data, me) { nav.openTask(it) } }
            composable("settings") { SettingsScreen(vm, session) { if (it == "intro") showIntro() else nav.navigate(it) } }
            composable("settings/help?open={open}", arguments = listOf(androidx.navigation.navArgument("open") { nullable = true; defaultValue = null })) { e -> HelpScreen(e.arguments?.getString("open")) }
            composable("settings/profile") { ProfileScreen(session) }
            composable("settings/labels") { LabelsScreen(vm, data) }
            composable("settings/devices") { DevicesScreen() }
            composable("settings/security") { TwoFactorScreen() }
            composable("settings/keys") { AccessKeysScreen(session) }
            composable("settings/backup") { BackupStatusScreen() }
            composable("settings/users") { UsersScreen(session) }
            composable("settings/connect") { ConnectScreen { nav.popBackStack() } }
            composable("settings/storage") { StorageScreen() }
            composable("settings/appearance") { AppearanceScreen() }
            composable("settings/notifications") { NotificationsScreen(session) }
            composable("settings/reminders") { RemindersScreen(session) }
            composable("settings/reliability") { ReliabilityScreen(session, vm) }
            composable("settings/lock") { AppLockScreen() }
            composable("settings/watch") { WatchAppScreen() }
            composable("settings/updates") { UpdatesScreen() }
            composable("settings/data") { LocalDataScreen() }
        }
        // System back (button or gesture) pops like the arrow in the bar, with the same cross-fade.
        // Registered after the NavHost, so it wins over the NavHost's predictive back, which some
        // phones show as a shrinking "zoom" of the page while the finger moves (D-109).
        androidx.activity.compose.BackHandler(enabled = entry != null && nav.previousBackStackEntry != null) { nav.popBackStack() }
        // With a selection, back ends it first.
        androidx.activity.compose.BackHandler(enabled = selection.isNotEmpty()) { vm.clearSelection() }
        }
    }
    // Now and then the manta crosses the screen by itself (D-117), above everything, never in the way.
    SurpriseManta()
    }
    }

    if (quickAdd) QuickAddDialog(
        defaultDate = if (route == "start") data.today else null,
        today = data.today,
        // Inside a project the task goes there; elsewhere a project can be picked (D-098).
        topics = if (topicId == null) data.activeTopics else emptyList(),
        allTopics = data.activeTopics,
        topicState = quickTopic,
        onDismiss = { quickAdd = false },
        data = data, me = me.id, zone = me.timezone,
        askSame = data.topicsById[topicId]?.shopping != true,
        onOpen = { quickAdd = false; nav.openTask(it.id) },
    ) { text, date, picked, ignore ->
        vm.launch { vm.repo.createQuickTask(text, topicId = topicId ?: picked, dueDate = date, ignore = ignore, today = data.today) }
    }
    saveTemplate?.let { SaveTemplateDialog(vm, data, it, onShow = { nav.navigate("templates") { launchSingleTop = true } }) { saveTemplate = null } }
    if (newTopic) TopicDialog(data, me.id, null, { newTopic = false }) { draft ->
        newTopic = false
        vm.launch {
            val topic = vm.repo.createTopic(draft.name, draft.memberIds, draft.color, draft.shopping, draft.sorted, draft.icon)
            nav.navigate("topic/${topic.id}")
        }
    }
    editTopic?.let { id -> data.topicsById[id] }?.let { topic ->
        TopicDialog(
            data, me.id, topic, onDismiss = { editTopic = null },
            onDelete = { editTopic = null; nav.popBackStack(); vm.launch { vm.repo.deleteTopic(topic.id) } },
            onArchive = { editTopic = null; nav.popBackStack(); vm.archive(topic, true) },
        ) { draft ->
            editTopic = null
            val fields = buildMap<String, kotlinx.serialization.json.JsonElement> {
                put("name", kotlinx.serialization.json.JsonPrimitive(draft.name))
                put("color", kotlinx.serialization.json.JsonPrimitive(draft.color))
                if (draft.shopping != topic.shopping) put("shopping", kotlinx.serialization.json.JsonPrimitive(draft.shopping))
                if (draft.sorted != topic.shoppingSorted) put("shopping_sorted", kotlinx.serialization.json.JsonPrimitive(draft.sorted))
                // Only when changed: a server from before D-166 does not know the field.
                if (draft.icon != topic.icon) put("icon", kotlinx.serialization.json.JsonPrimitive(draft.icon))
                if (topic.ownerId == me.id) {
                    put("shared", kotlinx.serialization.json.JsonPrimitive(draft.shared))
                    put("member_ids", org.familytasks.app.data.field(draft.memberIds))
                }
            }
            vm.launch { vm.repo.updateTopic(topic.id, fields) }
        }
    }
}

/** The plus button in the accent colour: the main action stands out on every scheme (D-190). */
@Composable
private fun AddButton(onClick: () -> Unit, content: @Composable () -> Unit) = FloatingActionButton(
    onClick, containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary, content = content,
)

private fun NavHostController.openTask(id: String) = navigate("task/$id")

/**
 * Quick entry: a title, a date (none, today, tomorrow, next Monday) and outside a project the
 * project. A chosen project colours the chip and the field, so a task doesn't land there by mistake (D-102).
 */
@Composable
private fun QuickAddDialog(
    defaultDate: String?,
    today: String,
    topics: List<Topic>,
    allTopics: List<Topic>,
    topicState: androidx.compose.runtime.MutableState<String?>,
    onDismiss: () -> Unit,
    data: AppData,
    me: String,
    zone: String,
    askSame: Boolean,
    onOpen: (org.familytasks.app.core.Task) -> Unit,
    onAdd: (String, String?, String?, Set<QuickPartKind>) -> Unit,
) {
    var text by remember { mutableStateOf("") }
    // Date, time, priority and "#project" in the text (D-162); × on a chip keeps that part as text.
    var ignore by remember { mutableStateOf(emptySet<QuickPartKind>()) }
    val parsed = remember(text, ignore, allTopics, today) { QuickParser.parse(text, today, allTopics.map { it.id to it.name }, ignore) }
    var date by remember { mutableStateOf(defaultDate) }
    var topicId by topicState
    var picking by remember { mutableStateOf(false) }
    val topic = topics.firstOrNull { it.id == topicId }
    val color = topic?.let { topicColor(it) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    // Stays open after "Anlegen" so several tasks can be entered in a row, like the web (D-108).
    var added by remember { mutableStateOf<String?>(null) }
    // The first "Anlegen" stops when a task like this is already open (D-220).
    val findSame = rememberSameTasks(if (askSame) data.tasks else emptyList(), data.topics)
    val guard = remember { SameTaskGuard() }
    val same = remember(findSame, parsed.title) { findSame(parsed.title) }
    val asked = guard.asked(parsed.title, same)
    val submit = {
        if (text.isNotBlank() && !guard.stop(parsed.title, same)) {
            guard.reset()
            onAdd(text.trim(), date, topic?.id, ignore)
            added = parsed.title
            text = ""
            ignore = emptySet()
            focus.requestFocus()
        }
    }
    // Spoken tasks are created right away with the chosen date and project (D-128).
    val speak = rememberSpeechInput(topic?.let { tr("Neu in „{name}“", "name" to it.name) } ?: tr("Neue Aufgabe")) { heard ->
        val title = org.familytasks.app.core.SpokenText.title(heard)
        if (title.isNotEmpty()) {
            val spoken = QuickParser.parse(title, today, allTopics.map { it.id to it.name }).title
            if (guard.stop(spoken, findSame(spoken))) {
                // Already open: what was heard goes into the field, with the question below it.
                text = title
                ignore = emptySet()
            } else {
                guard.reset()
                onAdd(title, date, topic?.id, emptySet())
                added = spoken
            }
        }
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(topic?.let { tr("Neu in „{name}“", "name" to it.name) } ?: tr("Neue Aufgabe")) },
        text = {
            Column {
                OutlinedTextField(
                    text, { text = it; if (it.isBlank()) ignore = emptySet() }, Modifier.focusRequester(focus), label = { Text(tr("Was ist zu tun?")) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { submit() }),
                    trailingIcon = speak?.let { start -> { IconButton(onClick = start) { Icon(Icons.Outlined.Mic, tr("Aufgabe sprechen")) } } },
                    colors = if (color != null) androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = color, unfocusedBorderColor = color, focusedLabelColor = color, cursorColor = color,
                    ) else androidx.compose.material3.OutlinedTextFieldDefaults.colors(),
                )
                if (parsed.parts.isNotEmpty()) FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    // One chip per kind: "um 8 abends" is two parts but one time (D-186).
                    parsed.parts.distinctBy { it.kind }.forEach { part ->
                        val label = when (part.kind) {
                            QuickPartKind.DATE -> describeDay(parsed.dueDate!!, today)
                            QuickPartKind.TIME -> parsed.dueTime!!
                            QuickPartKind.PRIORITY -> listOf(tr("Keine"), tr("Niedrig"), tr("Mittel"), tr("Hoch"))[parsed.priority!!]
                            QuickPartKind.TOPIC -> allTopics.firstOrNull { it.id == parsed.topicId }?.name ?: part.text
                        }
                        val icon = when (part.kind) {
                            QuickPartKind.DATE -> Icons.Outlined.CalendarToday
                            QuickPartKind.TIME -> Icons.Outlined.Schedule
                            QuickPartKind.PRIORITY -> Icons.Outlined.Flag
                            QuickPartKind.TOPIC -> Icons.Outlined.Folder
                        }
                        androidx.compose.material3.InputChip(
                            selected = true, onClick = { ignore = ignore + part.kind },
                            label = { Text(label, maxLines = 1) },
                            leadingIcon = { Icon(icon, null, Modifier.size(16.dp)) },
                            trailingIcon = { Icon(Icons.Outlined.Close, tr("„{text}“ als Text behalten", "text" to part.text), Modifier.size(16.dp)) },
                        )
                    }
                }
                SameTaskHint(same, asked, { data.topicsById[it]?.name }, { id -> if (id == me) null else data.userName(id) }, zone, onOpen)
                added?.takeIf { same.isEmpty() }?.let {
                    Text(
                        tr("„{title}“ angelegt", "title" to it), Modifier.padding(top = 4.dp), maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.bodyMedium, color = LocalExtraColors.current.success,
                    )
                }
                FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf<Pair<String?, String>>(null to tr("Ohne"), today to tr("Heute"), addDays(today, 1) to tr("Morgen"), nextWeekStart(today) to tr("Nächste Woche")).forEach { (d, label) ->
                        FilterChip(date == d && parsed.dueDate == null, { date = d }, label = { Text(label) }, enabled = parsed.dueDate == null)
                    }
                }
                if (topics.isNotEmpty()) androidx.compose.foundation.layout.Box {
                    FilterChip(
                        topic != null, { picking = true },
                        label = { Text(topic?.name ?: tr("Projekt"), maxLines = 1) },
                        leadingIcon = { if (topic != null) TopicMark(topic, 10) else Icon(Icons.Outlined.Folder, null) },
                        colors = if (color != null) androidx.compose.material3.FilterChipDefaults.filterChipColors(selectedContainerColor = color.copy(alpha = 0.22f)) else androidx.compose.material3.FilterChipDefaults.filterChipColors(),
                    )
                    androidx.compose.material3.DropdownMenu(picking, { picking = false }) {
                        topics.forEach { t ->
                            androidx.compose.material3.DropdownMenuItem(
                                text = { Text(t.name) }, leadingIcon = { TopicMark(t, 12) },
                                onClick = { topicId = t.id; picking = false },
                            )
                        }
                        androidx.compose.material3.DropdownMenuItem(text = { Text(tr("Ohne Projekt (Inbox)")) }, onClick = { topicId = null; picking = false })
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = submit, enabled = text.isNotBlank()) { Text(if (asked) tr("Trotzdem anlegen") else tr("Anlegen")) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(if (added != null) tr("Fertig") else tr("Abbrechen")) } },
    )
}

/** "Samstag, 5. Dezember" under the title of Heute. */
private fun headerDate(today: String): String = longDate(java.time.LocalDate.parse(today))
