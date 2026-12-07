package org.familytasks.app

import android.net.Uri
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.familytasks.app.data.copyAtMost
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Sharing into Mantado (D-131): only foreign content, and no endless copies. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ShareUriTest {
    private val own = "org.mantado.app"

    @Test
    fun `files of other apps are accepted`() {
        assertTrue(acceptsSharedUri(Uri.parse("content://com.android.providers.media.documents/document/image%3A12"), own))
        assertTrue(acceptsSharedUri(Uri.parse("content://com.whatsapp.provider.media/item/3"), own))
    }

    @Test
    fun `own private files and plain paths are refused`() {
        assertFalse(acceptsSharedUri(Uri.parse("file:///data/user/0/org.mantado.app/shared_prefs/session.xml"), own))
        assertFalse(acceptsSharedUri(Uri.parse("/data/data/org.mantado.app/databases/mantado.db"), own))
        assertFalse(acceptsSharedUri(Uri.parse("content://org.mantado.app.files/cache/attachments/x"), own))
        assertFalse(acceptsSharedUri(Uri.parse("CONTENT://ORG.MANTADO.APP.FILES/cache/camera/y.jpg"), own))
        assertFalse(acceptsSharedUri(Uri.parse("content:///no-authority"), own))
        assertFalse(acceptsSharedUri(Uri.parse("http://example.org/x.pdf"), own))
    }

    @Test
    fun `a copy stops once it gets too large`() {
        val out = ByteArrayOutputStream()
        assertTrue(copyAtMost(ByteArrayInputStream(ByteArray(100_000)), out, 100_000))
        assertEquals(100_000, out.size())
        assertFalse(copyAtMost(ByteArrayInputStream(ByteArray(100_001)), ByteArrayOutputStream(), 100_000))
    }
}
