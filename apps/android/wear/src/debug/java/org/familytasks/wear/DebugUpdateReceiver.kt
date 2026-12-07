package org.familytasks.wear

// Debug builds only: acts as if the phone had just sent files/update/incoming.apk (D-144).
//   adb push mantado-wear.apk /data/local/tmp/w.apk
//   adb shell run-as org.mantado.app sh -c 'mkdir -p files/update && cp /data/local/tmp/w.apk files/update/incoming.apk'
//   adb shell am broadcast -n org.mantado.app/org.familytasks.wear.DebugUpdateReceiver -a org.mantado.debug.UPDATE_RECEIVED

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class DebugUpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = goAsync()
        Thread {
            try {
                WatchUpdater.onReceived(context)
            } finally {
                result.finish()
            }
        }.start()
    }
}
