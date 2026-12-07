package org.familytasks.wear

// "Mantado Diktat" in the app list (D-136): an entry of its own, so it can be put on a side button
// of the watch. It opens the app straight into dictation and closes itself.

import android.app.Activity
import android.content.Intent
import android.os.Bundle

class DictateActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(MainActivity.captureIntent(this).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
        finish()
    }
}
