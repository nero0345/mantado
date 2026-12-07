package org.familytasks.wear

// The watch app updates itself (D-144). The phone streams a newer APK through the ChannelClient;
// the watch checks package name, version and signing certificate and installs it with a
// PackageInstaller session. Android needs a one-time "Install unknown apps" permission for that;
// after the first update the app is its own installer and later ones run without a prompt.
// While Mantado is open on the watch, the update waits until it is closed: installing ends the
// process, and that should not happen under the user's finger.

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.security.MessageDigest

/** What the watch shows about a received update. */
sealed interface UpdateState {
    data object None : UpdateState

    /** Waiting for "Install unknown apps". */
    data class NeedsPermission(val versionName: String) : UpdateState

    /** Installs as soon as Mantado is closed, or now with a tap. */
    data class Ready(val versionName: String) : UpdateState

    /** Android wants a confirmation (first update, too many in a row, or the dialog was dismissed). */
    data class NeedsConfirm(val versionName: String) : UpdateState
}

object WatchUpdater {
    private const val TAG = "WatchUpdater"
    private const val PREFS = "update"
    private const val KEY_CODE = "code"
    private const val KEY_NAME = "name"
    private const val KEY_CONFIRM = "confirm"

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Mutex()
    private val _state = MutableStateFlow<UpdateState>(UpdateState.None)
    val state: StateFlow<UpdateState> = _state

    /** True while MainActivity is visible. */
    @Volatile var foreground = false

    fun dir(context: Context) = File(context.filesDir, "update")
    fun incoming(context: Context) = File(dir(context), "incoming.apk")
    private fun apk(context: Context) = File(dir(context), "mantado-wear.apk")
    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun installedCode(context: Context): Long =
        context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode

    /** The phone finished sending [incoming]: keep it if it is a newer Mantado from the same signer. */
    fun onReceived(context: Context) {
        val file = incoming(context)
        val info = archiveInfo(context, file)
        val own = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        if (info == null || !acceptable(info.packageName, info.longVersionCode, signers(info), context.packageName, own.longVersionCode, signers(own))) {
            Log.w(TAG, "received file is no newer Mantado watch app, dropped")
            file.delete()
            return
        }
        if (!file.renameTo(apk(context))) {
            file.delete()
            return
        }
        prefs(context).edit()
            .putLong(KEY_CODE, info.longVersionCode)
            .putString(KEY_NAME, info.versionName ?: info.longVersionCode.toString())
            .putBoolean(KEY_CONFIRM, false)
            .apply()
        Log.i(TAG, "update ${info.versionName} received")
        if (foreground) refresh(context) else install(context, interactive = false)
    }

    /** Recomputes the state; drops a file that is no longer newer (installed meanwhile). */
    fun refresh(context: Context) {
        val prefs = prefs(context)
        val code = prefs.getLong(KEY_CODE, 0)
        val file = apk(context)
        if (code <= installedCode(context) || !file.exists()) {
            if (code > 0 || file.exists()) {
                file.delete()
                prefs.edit().clear().apply()
            }
            _state.value = UpdateState.None
            return
        }
        val name = prefs.getString(KEY_NAME, null) ?: code.toString()
        _state.value = when {
            !context.packageManager.canRequestPackageInstalls() -> UpdateState.NeedsPermission(name)
            prefs.getBoolean(KEY_CONFIRM, false) -> UpdateState.NeedsConfirm(name)
            else -> UpdateState.Ready(name)
        }
    }

    /** Opens the system switch "Install unknown apps" for Mantado. */
    fun permissionIntent(context: Context) =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))

    /**
     * Installs a waiting update. [interactive]: the user tapped, so a confirmation dialog may open
     * right away; otherwise it only shows up as a hint the next time Mantado is opened.
     */
    fun install(context: Context, interactive: Boolean) {
        val app = context.applicationContext
        scope.launch {
            lock.withLock {
                refresh(app)
                val state = _state.value
                if (state !is UpdateState.Ready && !(interactive && state is UpdateState.NeedsConfirm)) return@withLock
                try {
                    commit(app, apk(app), interactive)
                } catch (e: Exception) {
                    Log.w(TAG, "install failed to start", e)
                }
            }
        }
    }

    private fun commit(context: Context, file: File, interactive: Boolean) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(file.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("mantado-wear.apk", 0, file.length()).use { out ->
                file.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val result = Intent(context, InstallResultReceiver::class.java).putExtra(InstallResultReceiver.EXTRA_INTERACTIVE, interactive)
            val pending = PendingIntent.getBroadcast(context, id, result, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
            session.commit(pending.intentSender)
        }
        Log.i(TAG, "install session $id committed")
    }

    /** The result of a session (InstallResultReceiver). */
    fun onResult(context: Context, status: Int, confirm: Intent?, interactive: Boolean, message: String?) {
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                prefs(context).edit().putBoolean(KEY_CONFIRM, true).apply()
                if (confirm != null && (interactive || foreground)) {
                    context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }
            PackageInstaller.STATUS_SUCCESS -> Log.i(TAG, "update installed")
            PackageInstaller.STATUS_FAILURE_ABORTED -> Log.i(TAG, "update not confirmed")
            else -> {
                // Broken, incompatible or conflicting: drop it, the phone sends it again later.
                Log.w(TAG, "update failed: $status $message")
                apk(context).delete()
            }
        }
        refresh(context)
    }

    private fun archiveInfo(context: Context, file: File): PackageInfo? =
        if (!file.exists()) null else context.packageManager.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNING_CERTIFICATES)

    private fun signers(info: PackageInfo): Set<String> {
        val signing = info.signingInfo ?: return emptySet()
        val certs = if (signing.hasMultipleSigners()) signing.apkContentsSigners else signing.signingCertificateHistory
        return certs.orEmpty().map { sig ->
            MessageDigest.getInstance("SHA-256").digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
        }.toSet()
    }

    /**
     * Whether a received APK may replace the installed app: same package, higher version, and
     * signed by a key the installed app trusts. Android checks the signature again on install;
     * checking here keeps a foreign file from ever showing up as an update.
     */
    fun acceptable(pkg: String?, code: Long, signers: Set<String>, ownPkg: String, ownCode: Long, ownSigners: Set<String>): Boolean =
        pkg == ownPkg && code > ownCode && signers.isNotEmpty() && signers.any { it in ownSigners }
}
