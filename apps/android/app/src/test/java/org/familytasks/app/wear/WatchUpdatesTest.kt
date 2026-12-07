package org.familytasks.app.wear

import org.familytasks.app.core.AppRelease
import org.familytasks.app.wear.WatchUpdates.Companion.Sent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Watch app updates through the phone (D-144). */
class WatchUpdatesTest {
    @get:Rule val tmp = TemporaryFolder()

    private val release = AppRelease("wear", 90071, "0.9.7", 5, "", "/apps/wear/download")
    private val hour = 60 * 60 * 1000L

    @Test
    fun onlyANewerReleaseGoesToAWatchThatCanUpdateItself() {
        assertTrue(WatchUpdates.shouldSend(release, 90061, null, 0))
        assertFalse(WatchUpdates.shouldSend(release, 90071, null, 0))
        assertFalse(WatchUpdates.shouldSend(release, 90081, null, 0))
        // 0: a watch app from before D-144 that would not know what to do with the file.
        assertFalse(WatchUpdates.shouldSend(release, 0, null, 0))
        assertFalse(WatchUpdates.shouldSend(null, 90061, null, 0))
        assertFalse(WatchUpdates.shouldSend(release.copy(platform = "android"), 90061, null, 0))
    }

    @Test
    fun theSameVersionIsSentAgainOnlyAfterAWhile() {
        val now = 100 * hour
        val justSent = Sent(90071, now - hour)
        assertFalse(WatchUpdates.shouldSend(release, 90061, justSent, now))
        assertTrue(WatchUpdates.shouldSend(release, 90061, justSent, now + WatchUpdates.RESEND_MS))
        // An even newer release does not wait for the old one.
        assertTrue(WatchUpdates.shouldSend(release.copy(versionCode = 90081), 90061, justSent, now))
        // A clock set back does not block it forever.
        assertTrue(WatchUpdates.shouldSend(release, 90061, Sent(90071, now + hour), now))
    }

    @Test
    fun readsWhatWasSent() {
        assertEquals(Sent(90071, 1234), WatchUpdates.parseSent("90071:1234"))
        assertNull(WatchUpdates.parseSent("90071"))
        assertNull(WatchUpdates.parseSent("x:1"))
    }

    @Test
    fun aDownloadMustMatchSizeAndHash() {
        val file = tmp.newFile("w.apk").apply { writeText("hello") }
        val hash = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        assertEquals(hash, WatchUpdates.sha256(file))
        assertTrue(WatchUpdates.matches(file, release.copy(sha256 = hash)))
        assertTrue(WatchUpdates.matches(file, release.copy(sha256 = hash.uppercase())))
        assertFalse(WatchUpdates.matches(file, release.copy(sha256 = hash, sizeBytes = 6)))
        assertFalse(WatchUpdates.matches(file, release.copy(sha256 = "00$hash".take(64))))
        // Without a hash from the server nothing reaches the watch.
        assertFalse(WatchUpdates.matches(file, release))
    }
}
