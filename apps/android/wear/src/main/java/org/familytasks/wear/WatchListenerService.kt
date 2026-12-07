package org.familytasks.wear

// Snapshots from the phone, also while the app is closed: store them, refresh the tile, plan the
// fallback reminders. When the phone comes back into reach, the waiting queue goes out.

import android.util.Log
import com.google.android.gms.wearable.CapabilityInfo
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.familytasks.wearlink.WearPaths
import org.familytasks.wearlink.decodeSnapshot

class WatchListenerService : WearableListenerService() {
    override fun onMessageReceived(event: MessageEvent) {
        if (event.path != WearPaths.SNAPSHOT) return
        val snapshot = runCatching { decodeSnapshot(event.data) }.getOrElse {
            Log.w("WatchListener", "unreadable snapshot", it)
            return
        }
        onSnapshot(this, snapshot)
    }

    override fun onCapabilityChanged(info: CapabilityInfo) {
        if (info.name != WearPaths.CAPABILITY_PHONE || info.nodes.none { it.isNearby }) return
        runBlocking { withTimeoutOrNull(10_000) { PhoneLink.sync(this@WatchListenerService) } }
    }

    companion object {
        fun onSnapshot(context: android.content.Context, snapshot: org.familytasks.wearlink.WatchSnapshot) {
            WatchStore.get(context).onSnapshot(snapshot)
            WatchSurfaces.refresh(context)
            WatchReminders.plan(context, snapshot)
        }
    }
}
