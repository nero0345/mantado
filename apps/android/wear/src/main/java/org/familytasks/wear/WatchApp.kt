package org.familytasks.wear

// The watch shows its own system language (D-115), German or English.

import android.app.Application
import android.content.res.Configuration
import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang

class WatchApp : Application() {
    override fun onCreate() {
        super.onCreate()
        applyLanguage(resources.configuration)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyLanguage(newConfig)
    }

    private fun applyLanguage(config: Configuration) {
        I18n.lang = Lang.forTag(config.locales[0].toLanguageTag())
        WatchReminders.createChannel(this)
    }
}
