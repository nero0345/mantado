package org.familytasks.app.notify

// Quick settings tile "Neue Aufgabe" (D-121): from the pulled-down shade straight into the quick
// entry of the app, like the switches for the torch or Wi-Fi.

import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import org.familytasks.app.MainActivity
import org.familytasks.wearlink.tr

class NewTaskTile : TileService() {
    override fun onStartListening() {
        qsTile?.apply {
            label = tr("Neue Aufgabe")
            if (Build.VERSION.SDK_INT >= 29) subtitle = "Mantado"
            state = Tile.STATE_INACTIVE
            updateTile()
        }
    }

    override fun onClick() {
        val open = MainActivity.newTaskIntent(this).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        } else {
            @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(open)
        }
    }
}
