package org.familytasks.app.data

// App updates from the own server (D-125): the server offers the current release APK, the app
// compares its version code with the installed one and shows "Neue Version verfügbar". The
// download opens in the browser; installing works like the first installation.

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.WireJson

class AppUpdates(context: Context, private val api: Api, private val session: Session) {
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

    companion object {
        const val CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000L

        /** The release, if it is newer than what is installed. */
        fun newerRelease(release: AppRelease?, installedCode: Long): AppRelease? =
            release?.takeIf { it.platform == "android" && it.versionCode > installedCode }
    }
}
