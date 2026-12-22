package org.familytasks.wear

import android.content.Intent
import android.speech.RecognizerIntent
import org.familytasks.wear.Dictation.Next
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import java.util.concurrent.TimeUnit

/** A speech input that stays black is closed, tried again and then replaced by the keyboard (D-198). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "de")
class DictationTest {
    @Test
    fun aDictationThatListensIsLeftAlone() {
        val d = Dictation(canSeeRecordings = true)
        d.started()
        d.recording()
        assertFalse(d.timeout(5_000))
        assertTrue(d.open)
        assertEquals(Next.NOTHING, d.closed(60_000))
        assertFalse(d.open)
    }

    @Test
    fun stuckTwiceEndsAtTheKeyboard() {
        val d = Dictation(canSeeRecordings = true)
        d.started()
        assertTrue(d.timeout(5_000))
        assertFalse(d.open)
        assertEquals(Next.RETRY, d.closed(5_100))
        d.started(retry = true)
        assertTrue(d.timeout(10_100))
        assertEquals(Next.KEYBOARD, d.closed(10_200))
        // The next tap starts from the beginning.
        d.started()
        assertTrue(d.timeout(20_000))
        assertEquals(Next.RETRY, d.closed(20_100))
    }

    @Test
    fun aWatchThatNeverShowedARecordingIsNotCutOff() {
        val d = Dictation(canSeeRecordings = false)
        d.started()
        assertFalse(d.timeout(5_000))
        d.recording()
        assertTrue(d.canSeeRecordings)
        d.closed(6_000)
        d.started()
        assertTrue(d.timeout(12_000))
    }

    @Test
    fun cancellingOrComingBackLateStartsNothing() {
        val d = Dictation(canSeeRecordings = true)
        d.started()
        assertEquals(Next.NOTHING, d.closed(1_000))
        assertFalse(d.timeout(5_000))
        d.started()
        assertTrue(d.timeout(10_000))
        assertEquals(Next.NOTHING, d.closed(10_000 + Dictation.RETURN_MS + 1))
    }

    @Test
    fun theActivityClosesAStuckSpeechInputAndStartsItOnceMore() {
        val context = androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        context.getSharedPreferences("dictation", 0).edit().putBoolean("recordings_seen", true).commit()
        val activity = Robolectric.buildActivity(MainActivity::class.java, MainActivity.captureIntent(context)).setup().get()
        val shadow = shadowOf(activity)
        ShadowLooper.idleMainLooper()
        fun nextSpeech(): Intent? = generateSequence { shadow.nextStartedActivityForResult }
            .map { it.intent }.firstOrNull { it.action == RecognizerIntent.ACTION_RECOGNIZE_SPEECH }
        val first = nextSpeech()!!
        assertNull(nextSpeech())
        ShadowLooper.idleMainLooper(Dictation.START_MS, TimeUnit.MILLISECONDS)
        shadow.receiveResult(first, android.app.Activity.RESULT_CANCELED, null)
        assertEquals(RecognizerIntent.ACTION_RECOGNIZE_SPEECH, nextSpeech()?.action)
    }
}
