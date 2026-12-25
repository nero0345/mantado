package org.familytasks.app

// Application: wires the singletons (no DI framework needed for this size).

import android.app.Application
import android.content.Context
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.room.withTransaction
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.time.ZoneId
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.getAndUpdate
import org.familytasks.app.core.Device
import org.familytasks.app.core.Entity
import org.familytasks.app.core.LoginResponse
import org.familytasks.app.core.Me
import org.familytasks.app.core.isoTimestamp
import org.familytasks.app.data.Api
import org.familytasks.app.data.AttachmentStore
import org.familytasks.app.data.Backup
import org.familytasks.app.data.BackupData
import org.familytasks.app.data.FileKind
import org.familytasks.app.data.LOCAL_SERVER
import org.familytasks.app.data.LocalAccount
import org.familytasks.app.data.MantadoDatabase
import org.familytasks.app.data.MetaRow
import org.familytasks.app.data.OutboxRow
import org.familytasks.app.data.PendingFileRow
import org.familytasks.app.data.RecordRow
import org.familytasks.app.data.Repository
import org.familytasks.app.data.RoomSyncStorage
import org.familytasks.app.data.Session
import org.familytasks.app.data.SessionState
import org.familytasks.app.data.SyncClient
import org.familytasks.app.notify.MessageInbox
import org.familytasks.app.notify.Notifications
import org.familytasks.app.notify.ReminderScheduler
import org.familytasks.app.sync.SyncManager
import org.familytasks.app.ui.LangChoice
import org.familytasks.app.ui.systemLanguageTag
import org.familytasks.app.wear.WatchUpdates
import org.familytasks.app.wear.WearBridge
import org.familytasks.wearlink.I18n

class MantadoApp : Application() {
    /** One failing background job (e.g. a broken synced record) is logged, never kills the app (D-129). */
    val scope = CoroutineScope(
        SupervisorJob() + Dispatchers.Default + CoroutineExceptionHandler { _, e -> Log.e("Mantado", "background task failed", e) },
    )
    lateinit var session: Session
    lateinit var api: Api
    lateinit var db: MantadoDatabase
    lateinit var repo: Repository
    /** Deletions that can still be undone (D-154). */
    lateinit var pendingDeletes: org.familytasks.app.data.PendingDeletes
    lateinit var sync: SyncManager
    lateinit var notifications: Notifications
    lateinit var reminders: ReminderScheduler
    lateinit var inbox: MessageInbox
    lateinit var files: AttachmentStore
    lateinit var wear: WearBridge
    lateinit var watchUpdates: WatchUpdates
    lateinit var updates: org.familytasks.app.data.AppUpdates
    lateinit var appearance: org.familytasks.app.ui.Appearance
    lateinit var templates: org.familytasks.app.data.TemplateStore
        private set
    /** App lock (D-205). */
    lateinit var lock: AppLock
        private set

    /**
     * Set after every tenth task ticked off on this device (D-117): the manta crosses the screen
     * once, now or the next time the app is in front (the tenth may come from a notification).
     */
    val mantaSurprise = kotlinx.coroutines.flow.MutableStateFlow(false)
    /** A sign-in link that has not reached the login form yet (D-153). */
    val loginLink = kotlinx.coroutines.flow.MutableStateFlow<org.familytasks.app.data.LoginLink?>(null)

    /** True once per earned crossing. */
    fun takeMantaSurprise(): Boolean = mantaSurprise.getAndUpdate { false }

    /** Shows the crossing right away, e.g. from `adb … --ez manta true`. */
    fun forceMantaSurprise() {
        mantaSurprise.value = true
    }

    /**
     * The system's dark mode, for the widgets' "system" colour scheme. Read once per widget session
     * it went stale until the next hourly update; now a switch redraws them right away while the
     * process lives, and the hourly update catches it otherwise.
     */
    val systemDark = kotlinx.coroutines.flow.MutableStateFlow(false)

    /** The language the app speaks; the widgets redraw their texts when it changes (D-115). */
    val lang = kotlinx.coroutines.flow.MutableStateFlow(I18n.lang)

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        systemDark.value = isNight(newConfig)
        // "System default" follows a new system language.
        if (::appearance.isInitialized) {
            I18n.lang = appearance.language.resolve(systemLanguageTag())
            lang.value = I18n.lang
        }
    }

    private fun noteTaskDone() {
        val prefs = getSharedPreferences("ui", MODE_PRIVATE)
        val count = prefs.getInt(MANTA_DONE_KEY, 0) + 1
        prefs.edit().putInt(MANTA_DONE_KEY, count).apply()
        if (org.familytasks.app.ui.Manta.earnsManta(count)) mantaSurprise.value = true
    }

    override fun onCreate() {
        super.onCreate()
        session = Session(this)
        systemDark.value = isNight(resources.configuration)
        appearance = org.familytasks.app.ui.Appearance(this)
        lock = AppLock(
            getSharedPreferences("ui", MODE_PRIVATE),
            { getSystemService(android.app.KeyguardManager::class.java).isDeviceSecure },
            android.os.SystemClock::elapsedRealtime,
        )
        I18n.lang = appearance.language.resolve(systemLanguageTag())
        lang.value = I18n.lang
        // A local account has no server: every request fails with "no_server" instead of going out.
        api = Api({ session.current?.takeUnless { it.isLocal }?.serverUrl }, { session.current?.token })
        db = MantadoDatabase.open(this)
        val client = SyncClient(RoomSyncStorage(db), { api.sync(it) }, session.nodeId)
        repo = Repository(db, client, { session.current?.me?.id ?: "" }) { sync.schedule() }
        pendingDeletes = org.familytasks.app.data.PendingDeletes(scope) { repo.deleteTask(it) }
        repo.assignSelf = { session.current?.me?.assignNewTasksToMe == true }
        repo.onTaskDone = ::noteTaskDone
        MainActivity.publishShortcuts(this)
        // The home screen widgets follow every change of tasks, account, colour scheme, manta, dark mode and language (D-122, D-135).
        scope.launch {
            kotlinx.coroutines.flow.combine(repo.tasks.combine(repo.topics) { _, _ -> }, appearance.theme, appearance.manta, session.state, kotlinx.coroutines.flow.combine(systemDark, lang, ::Pair)) { _, _, _, _, _ -> }
                .debounce(400)
                .collect {
                    org.familytasks.app.widget.TodayWidget.refresh(this@MantadoApp)
                    org.familytasks.app.widget.CountWidget.refresh(this@MantadoApp)
                    org.familytasks.app.widget.ShoppingWidget.refresh(this@MantadoApp)
                }
        }
        notifications = Notifications(this)
        reminders = ReminderScheduler(this, repo, session, notifications)
        inbox = MessageInbox(api, session, notifications)
        sync = SyncManager(this, scope, client, api, session, inbox, reminders)
        files = AttachmentStore(this, db, api) { sync.schedule(100) }
        // Own lock: long uploads must not hold up the next sync.
        sync.afterSync = { scope.launch { files.process(); files.pruneCache() }; scope.launch { templates.upload() } }
        notifications.createChannels()
        sync.onRevoked = { scope.launch { logout(remote = false) } }
        updates = org.familytasks.app.data.AppUpdates(this, api, session)
        templates = org.familytasks.app.data.TemplateStore(db, api) { session.current }
        wear = WearBridge(this, repo, session)
        watchUpdates = WatchUpdates(this, api, session)
        wear.onWatchVersion = { node, version, force -> scope.launch { watchUpdates.offer(node, version, force) } }
        wear.watchRelease = { force -> watchUpdates.newest(force) }
        wear.start(scope)
        sync.onAppStart()
        scope.launch { reportLanguage() }
        // Reminder defaults changed in the browser apply here as soon as the app is opened (D-177).
        androidx.lifecycle.ProcessLifecycleOwner.get().lifecycle.addObserver(object : androidx.lifecycle.DefaultLifecycleObserver {
            override fun onStart(owner: androidx.lifecycle.LifecycleOwner) {
                scope.launch { refreshAccount() }
            }
        })
    }

    /** Another language (D-115): texts, notification channels and the server's push texts follow. */
    fun setLanguage(choice: LangChoice) {
        appearance.language = choice
        I18n.lang = choice.resolve(systemLanguageTag())
        lang.value = I18n.lang
        notifications.createChannels()
        MainActivity.publishShortcuts(this)
        scope.launch {
            reminders.replan()
            reportLanguage()
        }
    }

    /** Tells the server which language this device shows, so its push texts match. */
    private suspend fun reportLanguage() {
        val s = session.current?.takeUnless { it.isLocal } ?: return
        if (s.device.language == I18n.lang.code) return
        runCatching { updateDevice(buildJsonObject { put("language", I18n.lang.code) }) }
    }

    /** Logs in, registers this device for fetched messages (D-059) and starts syncing. */
    suspend fun login(serverUrl: String, username: String, password: String, code: String? = null) {
        val url = serverUrl.trim().trimEnd('/')
        start(url, Api({ url }, { null }, api.http).login(username.trim(), password, deviceName(), code))
    }

    /** Creates the account from an invitation (D-110) and continues like [login]. */
    suspend fun register(serverUrl: String, code: String, username: String, displayName: String, password: String) {
        val url = serverUrl.trim().trimEnd('/')
        start(url, Api({ url }, { null }, api.http).acceptInvite(code.trim(), username.trim(), displayName.trim(), password, deviceName()))
    }

    private fun deviceName() = listOf(Build.MANUFACTURER.replaceFirstChar { it.uppercase() }, Build.MODEL)
        .distinct().joinToString(" ").take(80)

    /** Starts a local account (D-113): no server, no sync, everything stays on this phone. */
    suspend fun startLocal(displayName: String) {
        val state = LocalAccount.create(displayName, deviceName(), ZoneId.systemDefault().id, isoTimestamp(System.currentTimeMillis()))
        repo.client.clear()
        templates.clear()
        files.clear()
        putLocalUser(state.me)
        session.set(state)
        reminders.replan()
    }

    private suspend fun putLocalUser(me: Me) = db.records().put(RecordRow(Entity.USER, me.id, LocalAccount.userRecord(me).toString()))

    private suspend fun start(url: String, res: LoginResponse) {
        session.current?.takeIf { it.isLocal }?.let { LocalAccount.moveToServer(db, it.me.id, res.user.id) }
        session.lastServerUrl = url
        session.set(SessionState(url, res.token, res.user, res.device))
        runCatching { session.updateDevice(api.registerPoll(res.device.id)) }
        reportLanguage()
        sync.schedulePeriodic()
        sync.restartForeground()
        scope.launch { sync.syncNow() }
    }

    /** Changes my profile: on the server, or only here for a local account. */
    suspend fun updateMe(fields: JsonObject): Me {
        val s = session.current ?: error("Not logged in")
        val me = if (s.isLocal) LocalAccount.patch(Me.serializer(), s.me, fields).also { putLocalUser(it) } else api.updateMe(fields)
        session.updateMe(me)
        return me
    }

    /** Changes this device's settings (notifications, quiet hours): on the server or only here. */
    suspend fun updateDevice(fields: JsonObject): Device {
        val s = session.current ?: error("Not logged in")
        val device = if (s.isLocal) LocalAccount.patch(Device.serializer(), s.device, fields) else api.updateDevice(s.device.id, fields)
        session.updateDevice(device)
        return device
    }

    /** Writes a backup of the local account (D-113) as a ZIP. */
    suspend fun exportBackup(out: OutputStream) = withContext(Dispatchers.IO) {
        val s = session.current ?: error("Not logged in")
        val dao = db.records()
        val (data, pending) = db.withTransaction {
            val pending = dao.pendingFiles()
            BackupData(
                createdAt = isoTimestamp(System.currentTimeMillis()),
                me = s.me,
                device = s.device,
                records = dao.allRows().map(Backup::record),
                outbox = dao.outbox().map(Backup::change),
                meta = dao.allMeta().associate { it.key to it.value },
                files = pending.map(Backup::file),
            ) to pending
        }
        Backup.write(out, data) { f -> pending.firstOrNull { it.id == f.id }?.path?.let(::File) }
    }

    /** Starts a local account from a backup (D-113). Only without a session: it replaces everything. */
    suspend fun restoreBackup(input: InputStream) = withContext(Dispatchers.IO) {
        check(session.current == null) { "Already logged in" }
        // In filesDir, so the files can be moved into uploads without copying.
        val staging = File(filesDir, "restore")
        try {
            val data = Backup.read(input, staging)
            repo.client.clear()
            templates.clear()
            files.clear()
            files.uploadsDir.mkdirs()
            val dao = db.records()
            db.withTransaction {
                dao.putAll(data.records.map { RecordRow(it.entity, it.id, it.data.toString()) })
                // seq 0: Room numbers them again, in the order of the backup.
                data.outbox.forEach { dao.outboxAdd(OutboxRow(opId = it.opId, entity = it.entity, recordId = it.recordId, hlc = it.hlc, fields = it.fields.toString())) }
                data.meta.forEach { (k, v) -> dao.setMeta(MetaRow(k, v)) }
                for (f in data.files) {
                    val target = File(files.uploadsDir, f.id)
                    val staged = File(staging, f.id)
                    if (staged.exists() && !staged.renameTo(target)) staged.copyTo(target, overwrite = true)
                    val path = if (f.kind == FileKind.UPLOAD) target.absolutePath else null
                    dao.putPendingFile(PendingFileRow(f.id, f.taskId, f.kind, f.fileName, f.mimeType, f.sizeBytes, path, f.createdAt, f.error))
                }
            }
            putLocalUser(data.me)
            session.set(SessionState(LOCAL_SERVER, "", data.me, data.device.copy(name = deviceName())))
            reminders.replan()
        } finally {
            staging.deleteRecursively()
        }
    }

    /** Logs out and drops all local data of the account. */
    suspend fun logout(remote: Boolean = true) {
        if (remote && session.current?.isLocal == false) runCatching { api.logout() }
        sync.cancelBackground()
        sync.withoutSync {
            repo.client.clear()
            templates.clear()
            files.clear()
            withContext(Dispatchers.IO) { org.familytasks.app.ui.Avatars.clear(this@MantadoApp) }
            session.set(null)
        }
        reminders.replan()
        NotificationManagerCompat.from(this).cancelAll()
    }

    /** Fresh profile and device settings from the server. */
    suspend fun refreshAccount() {
        val s = session.current?.takeUnless { it.isLocal } ?: return
        runCatching { session.updateMe(api.me()) }
        runCatching { api.devices().firstOrNull { it.id == s.device.id }?.let(session::updateDevice) }
        reportLanguage()
        reminders.replan()
    }
}

val Context.app: MantadoApp get() = applicationContext as MantadoApp

/** Tasks ticked off on this device, for the manta (D-117). */
private const val MANTA_DONE_KEY = "manta_done"

/** Night mode as the system reports it in [config]. */
fun isNight(config: android.content.res.Configuration): Boolean =
    (config.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
