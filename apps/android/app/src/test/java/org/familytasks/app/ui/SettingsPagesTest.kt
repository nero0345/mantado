package org.familytasks.app.ui

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.familytasks.wearlink.tr

/** The settings overview with its sub pages, like the web client (D-184). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SettingsPagesTest {
    private fun source(name: String) = File("src/main/java/org/familytasks/app/ui/$name").readText()

    @Test
    fun everyRowOfTheOverviewOpensAScreenWithATitle() {
        val routes = Regex("""open\("(settings/[a-z]+)"\)""").findAll(source("SettingsScreen.kt")).map { it.groupValues[1] }.toSet()
        assertTrue(routes.containsAll(listOf("settings/storage", "settings/appearance", "settings/notifications", "settings/reminders", "settings/reliability")))
        val root = source("AppRoot.kt")
        for (route in routes) {
            assertTrue("$route has no screen", root.contains("composable(\"$route") )
            assertTrue("$route has no title", root.contains("route == \"$route\"") || root.contains("route.startsWith(\"$route\")"))
        }
    }

    @Test
    fun reliabilityRowNamesWhatIsMissingFirst() {
        val all = Reliability(localNeeded = false, exact = true, unrestricted = true)
        assertEquals(tr("Exakte Wecker und Akku-Optimierung") to false, reliabilitySummary(all, local = false))
        assertEquals(tr("Zugriff aufs Heimnetz fehlt") to true, reliabilitySummary(all.copy(localNeeded = true, exact = false), local = false))
        assertEquals(tr("Exakte Wecker sind nicht erlaubt") to true, reliabilitySummary(all.copy(exact = false, unrestricted = false), local = false))
        assertEquals(tr("Akku-Optimierung ist an") to true, reliabilitySummary(all.copy(unrestricted = false), local = false))
        // Without a server nothing syncs in the background, so the battery saver does not matter.
        assertFalse(reliabilitySummary(all.copy(unrestricted = false), local = true).second)
    }
}
