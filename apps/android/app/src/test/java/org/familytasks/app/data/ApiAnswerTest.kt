package org.familytasks.app.data

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Test

/** Broken answers count as "no connection" instead of ending the app (D-207). */
class ApiAnswerTest {
    private val server = MockWebServer()
    private val api = Api({ server.url("").toString() }, { "token" }, OkHttpClient())

    @After fun close() = server.shutdown()

    private fun failure(answer: MockResponse) = runBlocking {
        server.enqueue(answer)
        runCatching { api.me() }.exceptionOrNull()
    }

    @Test
    fun theSignInPageOfAGuestWifi() {
        assertTrue(failure(MockResponse().setBody("<html>Willkommen im Hotel</html>")) is NetworkException)
    }

    @Test
    fun aConnectionThatBreaksWhileReading() {
        val answer = MockResponse().setBody("{\"id\":\"" + "x".repeat(100_000)).setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY)
        assertTrue(failure(answer) is NetworkException)
    }
}
