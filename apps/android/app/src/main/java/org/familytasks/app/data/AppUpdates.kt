package org.familytasks.app.data

// App updates from the own server (D-125): the server offers the current release APK, the app
// compares its version code with the installed one and shows "Neue Version verfügbar".
// "Installieren" downloads it inside the app, checks size, SHA-256, package and version and hands
// it to a PackageInstaller session, like the watch app does (D-144, D-156). The first time Android
// asks once whether Mantado may install apps, and it shows its own confirmation. Installing ends
// the app; afterwards a notification opens the new version.

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.WireJson
import org.familytasks.app.wear.WatchUpdates
import java.io.File

/** Where an update started from the settings stands. */
sealed interface InstallState {
    data object Idle : InstallState

    /** [fraction] from 0 to 1, null while the size is unknown. */
    data class Downloading(val fraction: Float?) : InstallState

    /** Android first needs "Install unknown apps" for Mantado. */
    data object NeedsPermission : InstallState

    /** Handed to Android; its confirmation may be showing. */
    data object Installing : InstallState

    data class Failed(val reason: Reason) : InstallState

    enum class Reason { DOWNLOAD, CHECK, INSTALL }
}

class AppUpdates(private val context: Context, private val api: Api, private val session: Session) {
    enum class Result { NEWER, CURRENT, NONE, FAILED }

    private val info = context.packageManager.getPackageInfo(context.packageName, 0)
    val installedCode: Long = info.longVersionCode
    val installedName: String = info.versionName ?: "?"

    private val _available = MutableStateFlow<AppRelease?>(null)
    /** A newer release on the server, or null. */
    val available: StateFlow<AppRelease?> = _available

    private var checkedAt = 0L

    /** Asks the server, at most every few hours unless [force]. A local account has no server. */
    suspend fun check(force: Boolean = false): Result {
        val current = session.current
        if (current == null || current.isLocal) {
            _available.value = null
            return Result.NONE
        }
        val now = System.currentTimeMillis()
        if (!force && now - checkedAt < CHECK_INTERVAL_MS) return if (_available.value != null) Result.NEWER else Result.CURRENT
        val release = try {
            WireJson.decodeFromString<AppRelease>(api.request("GET", "/apps/android", auth = false))
        } catch (e: ApiException) {
            if (e.status != 404) return Result.FAILED
            null
        } catch (e: Exception) {
            return Result.FAILED
        }
        checkedAt = now
        _available.value = newerRelease(release, installedCode)
        return when {
            release == null -> Result.NONE
            _available.value != null -> Result.NEWER
            else -> Result.CURRENT
        }
    }

    fun downloadUrl(release: AppRelease): String = api.url(release.url)

    private val _install = MutableStateFlow<InstallState>(InstallState.Idle)
    val install: StateFlow<InstallState> = _install
    private val lock = Mutex()
    private val dir = File(context.cacheDir, "update")
    private val prefs = context.getSharedPreferences("app_update", Context.MODE_PRIVATE)

    fun canInstall(): Boolean = context.packageManager.canRequestPackageInstalls()

    /** The system switch "Install unknown apps" for Mantado. */
    fun permissionIntent(): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))

    /**
     * Downloads [release] (or takes it from the cache) and starts the installation. Without the
     * permission it stops at [InstallState.NeedsPermission]; call again after the user allowed it.
     */
    suspend fun installUpdate(release: AppRelease) = lock.withLock {
        if (_install.value is InstallState.Installing) return@withLock
        val apk = try {
            download(release)
        } catch (e: Exception) {
            Log.w(TAG, "update download failed: ${e.message}")
            _install.value = InstallState.Failed(if (e is IllegalStateException) InstallState.Reason.CHECK else InstallState.Reason.DOWNLOAD)
            return@withLock
        }
        if (!acceptable(apk)) {
            apk.delete()
            _install.value = InstallState.Failed(InstallState.Reason.CHECK)
            return@withLock
        }
        if (!canInstall()) {
            _install.value = InstallState.NeedsPermission
            return@withLock
        }
        _install.value = InstallState.Installing
        // Written first and synchronously: a silent install may end the process right after commit.
        prefs.edit().putString(KEY_PENDING, release.versionName).commit()
        try {
            withContext(Dispatchers.IO) { commit(apk) }
        } catch (e: Exception) {
            Log.w(TAG, "install session failed", e)
            prefs.edit().remove(KEY_PENDING).apply()
            _install.value = InstallState.Failed(InstallState.Reason.INSTALL)
        }
    }

    private suspend fun download(release: AppRelease): File = withContext(Dispatchers.IO) {
        val file = File(dir, "mantado-${release.versionCode}.apk")
        if (file.exists() && WatchUpdates.matches(file, release)) return@withContext file
        dir.listFiles()?.forEach { it.delete() } // older versions
        _install.value = InstallState.Downloading(if (release.sizeBytes > 0) 0f else null)
        var shown = -1
        api.downloadTo(release.url, file) { done ->
            if (release.sizeBytes <= 0) return@downloadTo
            val percent = (done * 100 / release.sizeBytes).toInt().coerceIn(0, 100)
            if (percent != shown) {
                shown = percent
                _install.value = InstallState.Downloading(percent / 100f)
            }
        }
        if (!WatchUpdates.matches(file, release)) {
            file.delete()
            throw IllegalStateException("download does not match size or SHA-256")
        }
        file
    }

    /** Only a newer Mantado; Android itself refuses an APK signed with another key. */
    private fun acceptable(apk: File): Boolean {
        val info = context.packageManager.getPackageArchiveInfo(apk.path, 0) ?: return false
        return isNewerSelf(info.packageName, info.longVersionCode, context.packageName, installedCode)
    }

    private fun commit(apk: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("mantado.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val result = Intent(context, UpdateResultReceiver::class.java)
            val pending = PendingIntent.getBroadcast(context, id, result, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
            session.commit(pending.intentSender)
        }
        Log.i(TAG, "install session $id committed")
    }

    /** The result of the session, from [UpdateResultReceiver]. Success ends the process, so it rarely arrives. */
    fun onResult(status: Int, confirm: Intent?, message: String?) {
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                // The user just tapped "Installieren", so Android's confirmation may open now.
                if (confirm != null) context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> Log.i(TAG, "update installed")
            PackageInstaller.STATUS_FAILURE_ABORTED -> {
                prefs.edit().remove(KEY_PENDING).apply()
                _install.value = InstallState.Idle
            }
            else -> {
                Log.w(TAG, "update failed: $status $message")
                prefs.edit().remove(KEY_PENDING).apply()
                dir.listFiles()?.forEach { it.delete() }
                _install.value = InstallState.Failed(InstallState.Reason.INSTALL)
            }
        }
    }

    /**
     * After the app was replaced: the version, if the update was started from the app, so a
     * notification can say it is done. Clears the mark and the downloaded file.
     */
    fun takeInstalled(): String? {
        val name = prefs.getString(KEY_PENDING, null) ?: return null
        prefs.edit().remove(KEY_PENDING).apply()
        dir.listFiles()?.forEach { it.delete() }
        return name.takeIf { it == installedName }
    }

    companion object {
        const val CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000L
        private const val TAG = "AppUpdates"
        private const val KEY_PENDING = "pending"

        /** Whether a downloaded APK may replace this app: same package, higher version. */
        fun isNewerSelf(pkg: String?, code: Long, ownPkg: String, ownCode: Long): Boolean = pkg == ownPkg && code > ownCode

        /** The release, if it is newer than what is installed. */
        fun newerRelease(release: AppRelease?, installedCode: Long): AppRelease? =
            release?.takeIf { it.platform == "android" && it.versionCode > installedCode }
    }
}

/** Receives the result of an update session (D-156). */
class UpdateResultReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        @Suppress("DEPRECATION")
        val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra(Intent.EXTRA_INTENT)
        (context.applicationContext as org.familytasks.app.MantadoApp).updates.onResult(
            status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE),
            confirm = confirm,
            message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE),
        )
    }
}

