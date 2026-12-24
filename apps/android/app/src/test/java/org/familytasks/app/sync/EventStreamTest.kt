package org.familytasks.app.sync

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Going to the background must close the event stream (D-199). */
class EventStreamTest {
    @Test
    fun cancellingEndsABlockedReadAndClosesTheConnection() = runBlocking {
        val server = MockWebServer()
        // One event, then the stream stays open without sending anything.
        server.enqueue(MockResponse().setBody("event: hello\n" + "x".repeat(1000)).throttleBody(13, 1, TimeUnit.HOURS))
        server.start()
        val http = OkHttpClient.Builder().readTimeout(0, TimeUnit.SECONDS).build()
        val reading = CountDownLatch(1)
        val job = launch(Dispatchers.Default) {
            http.newCall(Request.Builder().url(server.url("/events")).build()).executeCancellable { res ->
                val source = res.body.source()
                source.readUtf8Line()
                reading.countDown()
                source.readUtf8Line()
            }
        }
        assertTrue(reading.await(10, TimeUnit.SECONDS))
        withTimeout(5_000) { job.cancelAndJoin() }
        assertEquals(0, http.dispatcher.runningCallsCount())
        assertEquals(0, http.connectionPool.connectionCount())
    }

    @Test
    fun returnsWhatWasRead() = runBlocking {
        val server = MockWebServer()
        server.enqueue(MockResponse().setBody("hello"))
        server.start()
        val text = OkHttpClient().newCall(Request.Builder().url(server.url("/")).build()).executeCancellable { it.body.string() }
        assertEquals("hello", text)
        server.shutdown()
    }
}
