package org.familytasks.app.data

import org.familytasks.app.core.isoTimestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalNetworkTest {
    @Test
    fun recognisesHomeNetworkAddresses() {
        for (url in listOf("http://192.168.178.20:3000", "http://10.0.2.2:3998", "https://172.20.1.5", "http://nas.local:3000",
            "http://mantado.fritz.box", "http://localhost:3000", "http://nas:3000", "http://[fd00::1]:3000", "http://[::1]")) {
            assertTrue(url, LocalNetwork.isLocalAddress(url))
        }
        for (url in listOf("https://mantado.example.org", "https://8.8.8.8", "https://172.32.0.1", "https://[2a00:1450::1]", "kein url")) {
            assertFalse(url, LocalNetwork.isLocalAddress(url))
        }
    }

    @Test
    fun timestampsLookLikeJavaScript() {
        assertEquals("2026-11-21T10:39:09.271Z", isoTimestamp(1795257549271))
        assertEquals("2026-11-21T10:39:09.000Z", isoTimestamp(1795257549000))
    }
}
