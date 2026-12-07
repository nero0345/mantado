package org.familytasks.wear

// Snapshots from the phone, also while the app is closed: store them, refresh the tile, plan the
// fallback reminders. When the phone comes back into reach, the waiting queue goes out.

import android.net.Uri
import android.util.Log
import com.google.android.gms.wearable.CapabilityInfo
import com.google.android.gms.wearable.ChannelClient
import com.google.android.gms.wearable.Wearable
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

    /** A newer watch app from the phone (D-144): written straight into a file. */
    override fun onChannelOpened(channel: ChannelClient.Channel) {
        if (channel.path != WearPaths.UPDATE) return
        val file = WatchUpdater.incoming(this)
        file.parentFile?.mkdirs()
        file.delete()
        Wearable.getChannelClient(this).receiveFile(channel, Uri.fromFile(file), false)
    }

    override fun onInputClosed(channel: ChannelClient.Channel, closeReason: Int, appSpecificErrorCode: Int) {
        if (channel.path != WearPaths.UPDATE) return
        if (closeReason == ChannelClient.ChannelCallback.CLOSE_REASON_NORMAL) {
            WatchUpdater.onReceived(this)
        } else {
            Log.i("WatchListener", "update transfer broken off ($closeReason)")
            WatchUpdater.incoming(this).delete()
        }
        Wearable.getChannelClient(this).close(channel)
    }

    companion object {
        fun onSnapshot(context: android.content.Context, snapshot: org.familytasks.wearlink.WatchSnapshot) {
            WatchStore.get(context).onSnapshot(snapshot)
            WatchSurfaces.refresh(context)
            WatchReminders.plan(context, snapshot)
        }
    }
}
