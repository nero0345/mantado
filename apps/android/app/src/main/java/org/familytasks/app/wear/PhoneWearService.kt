package org.familytasks.app.wear

// Receives the watch's messages, also when the app is not open (D-080).

import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.familytasks.app.app
import org.familytasks.wearlink.WearPaths

class PhoneWearService : WearableListenerService() {
    override fun onMessageReceived(event: MessageEvent) {
        if (event.path != WearPaths.ACTIONS) return
        // Called on a background thread of the service; the work is a few local writes.
        runBlocking { withTimeoutOrNull(15_000) { app.wear.onActions(event.sourceNodeId, event.data) } }
    }
}
