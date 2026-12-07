package org.familytasks.app.wear

// Watch app updates through the phone (D-144). The watch tells its version with every sync; when
// the own server offers a newer watch app, the phone downloads it once, checks size and SHA-256
// and streams it to the watch through the Wear OS ChannelClient (only nearby, no cloud relay).
// The watch checks package name and signature again and installs it itself.

import android.content.Context
import android.util.Log
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.WireJson
import org.familytasks.app.data.Api
import org.familytasks.app.data.ApiException
import org.familytasks.app.data.Session
import org.familytasks.wearlink.WearPaths
import java.io.File
import java.security.MessageDigest

class WatchUpdates(
    private val context: Context,
    private val api: Api,
    private val session: Session,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val prefs = context.getSharedPreferences("watch_updates", Context.MODE_PRIVATE)
    private val lock = Mutex()
    private val dir = File(context.cacheDir, "watch")
    private var release: AppRelease? = null
    private var checkedAt = 0L

    /** Called after each sync with a watch: sends a newer watch app if there is one. */
    suspend fun offer(nodeId: String, watchVersion: Long) = lock.withLock {
        if (watchVersion <= 0) return@withLock // a watch app without self-update
        val current = session.current
        if (current == null || current.isLocal) return@withLock // no server, no updates
        val release = latest() ?: return@withLock
        val last = prefs.getString(KEY_SENT + nodeId, null)?.let(::parseSent)
        if (!shouldSend(release, watchVersion, last, now())) return@withLock
        try {
            val apk = download(release)
            send(nodeId, apk)
            prefs.edit().putString(KEY_SENT + nodeId, "${release.versionCode}:${now()}").apply()
            Log.i(TAG, "watch app ${release.versionName} sent to $nodeId")
        } catch (e: Exception) {
            Log.w(TAG, "watch update ${release.versionName} not sent: ${e.message}")
        }
    }

    /** The server's watch release, asked at most every [CHECK_INTERVAL_MS]. */
    private suspend fun latest(): AppRelease? {
        val t = now()
        if (t - checkedAt < CHECK_INTERVAL_MS) return release
        release = try {
            WireJson.decodeFromString<AppRelease>(api.request("GET", "/apps/wear", auth = false))
        } catch (e: ApiException) {
            if (e.status != 404) return release // try again next time
            null
        } catch (e: Exception) {
            return release
        }
        checkedAt = t
        return release
    }

    /** The APK in the cache, downloaded if missing; only a file that matches size and hash counts. */
    private suspend fun download(release: AppRelease): File = withContext(Dispatchers.IO) {
        val file = File(dir, "mantado-wear-${release.versionCode}.apk")
        if (file.exists() && matches(file, release)) return@withContext file
        dir.listFiles()?.forEach { it.delete() } // older versions
        api.downloadTo(release.url, file)
        if (!matches(file, release)) {
            file.delete()
            throw IllegalStateException("download does not match size or SHA-256")
        }
        file
    }

    private suspend fun send(nodeId: String, apk: File) {
        val channels = Wearable.getChannelClient(context)
        val channel = channels.openChannel(nodeId, WearPaths.UPDATE).await()
        try {
            val out = channels.getOutputStream(channel).await()
            // Closing the stream ends the watch's input: only then does it look at the file.
            withContext(Dispatchers.IO) { out.use { apk.inputStream().use { input -> input.copyTo(it) } } }
        } catch (e: Exception) {
            runCatching { channels.close(channel).await() }
            throw e
        }
    }

    companion object {
        private const val TAG = "WatchUpdates"
        private const val KEY_SENT = "sent:"
        const val CHECK_INTERVAL_MS = 60 * 60 * 1000L

        /** A watch that kept the same version (no permission yet, refused) gets the file again after this. */
        const val RESEND_MS = 12 * 60 * 60 * 1000L

        data class Sent(val versionCode: Long, val at: Long)

        fun parseSent(value: String): Sent? {
            val (code, at) = value.split(':').takeIf { it.size == 2 } ?: return null
            return Sent(code.toLongOrNull() ?: return null, at.toLongOrNull() ?: return null)
        }

        /** Whether the watch running [watchVersion] should get [release] now. */
        fun shouldSend(release: AppRelease?, watchVersion: Long, last: Sent?, now: Long): Boolean {
            if (release == null || release.platform != "wear" || watchVersion <= 0) return false
            if (release.versionCode <= watchVersion) return false
            if (last != null && last.versionCode == release.versionCode && now - last.at in 0 until RESEND_MS) return false
            return true
        }

        fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    digest.update(buffer, 0, n)
                }
            }
            return digest.digest().joinToString("") { "%02x".format(it) }
        }

        /** Size and hash as the server announced them; a release without a hash is never sent. */
        fun matches(file: File, release: AppRelease): Boolean =
            release.sha256.isNotEmpty() && file.length() == release.sizeBytes && sha256(file).equals(release.sha256, ignoreCase = true)
    }
}
