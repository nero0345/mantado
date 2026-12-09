package org.familytasks.wear

// Sends the watch's queue to the phone (D-080). The phone answers with a snapshot through
// WatchListenerService. Only nearby phones count: nothing goes through the Google cloud relay,
// and without the phone the watch works from its last snapshot (D-081).

import android.content.Context
import android.util.Log
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Node
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import org.familytasks.wearlink.WatchActions
import org.familytasks.wearlink.WearPaths
import org.familytasks.wearlink.encode

object PhoneLink {
    private const val TAG = "PhoneLink"
    private val lock = Mutex()

    suspend fun phone(context: Context): Node? = try {
        Wearable.getCapabilityClient(context)
            .getCapability(WearPaths.CAPABILITY_PHONE, CapabilityClient.FILTER_REACHABLE).await()
            .nodes.filter { it.isNearby }
            .minByOrNull { it.id }
    } catch (e: Exception) {
        Log.i(TAG, "no phone: ${e.message}")
        null
    }

    /**
     * Sends all unconfirmed actions (or just a request for a fresh snapshot). Returns false when no
     * phone is reachable; the queue then stays and goes out with the next attempt. [checkUpdate]:
     * the phone asks the server for a newer watch app right away (D-176).
     */
    suspend fun sync(context: Context, checkUpdate: Boolean = false): Boolean = lock.withLock {
        val store = WatchStore.get(context)
        val node = phone(context)
        if (node == null) {
            store.setReachable(false)
            return@withLock false
        }
        val ok = try {
            Wearable.getMessageClient(context).sendMessage(node.id, WearPaths.ACTIONS, WatchActions(actions = store.state.value.pending, appVersion = WatchUpdater.installedCode(context), checkUpdate = checkUpdate).encode()).await()
            true
        } catch (e: Exception) {
            Log.i(TAG, "sending failed: ${e.message}")
            false
        }
        store.setReachable(ok)
        ok
    }
}
