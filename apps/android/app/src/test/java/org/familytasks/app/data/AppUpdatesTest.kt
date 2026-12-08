package org.familytasks.app.data

import org.familytasks.app.core.AppRelease
import org.familytasks.app.core.WireJson
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** App updates from the own server (D-125), installed inside the app (D-156). */
class AppUpdatesTest {
    private val release = AppRelease("android", 14, "0.8.4", 1234, "ab", "/apps/android/download")

    @Test
    fun onlyAHigherVersionCodeIsAnUpdate() {
        assertEquals(release, AppUpdates.newerRelease(release, 13))
        assertNull(AppUpdates.newerRelease(release, 14))
        assertNull(AppUpdates.newerRelease(release, 15))
        assertNull(AppUpdates.newerRelease(null, 13))
        assertNull(AppUpdates.newerRelease(release.copy(platform = "ios"), 13))
    }

    @Test
    fun readsTheServerAnswer() {
        val json = """{"platform":"android","version_code":14,"version_name":"0.8.4","size_bytes":1234,"sha256":"ab","url":"/apps/android/download"}"""
        assertEquals(release, WireJson.decodeFromString<AppRelease>(json))
    }

    private val own = "org.mantado.app"

    @Test
    fun onlyANewerVersionOfItselfMayBeInstalled() {
        assertTrue(AppUpdates.isNewerSelf(own, 21, own, 20))
        assertFalse(AppUpdates.isNewerSelf(own, 20, own, 20))
        assertFalse(AppUpdates.isNewerSelf(own, 19, own, 20))
        assertFalse(AppUpdates.isNewerSelf("org.mantado.wear", 99, own, 20))
        assertFalse(AppUpdates.isNewerSelf(null, 99, own, 20))
    }
}
