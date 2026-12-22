package org.familytasks.wear

// Watches over a dictation (D-198). The speech input is a foreign activity on top of Mantado. After
// a long sleep it sometimes comes up empty: a black screen that neither listens nor closes. From
// outside, the one sign that it works is that a microphone recording starts. When none does,
// Mantado closes the speech input and starts it once more; after that it offers its own keyboard.

/**
 * The decisions, without Android. [canSeeRecordings]: a recording has been noticed on this watch
 * before. Until then a missing one says nothing, and a dictation is never cut off.
 */
class Dictation(canSeeRecordings: Boolean) {
    enum class Next { NOTHING, RETRY, KEYBOARD }

    private enum class Phase { IDLE, WAITING, WORKING, STALLED }

    var canSeeRecordings = canSeeRecordings
        private set
    private var phase = Phase.IDLE
    private var retried = false
    private var stalledAt = 0L

    /** The speech input is open and has not been given up. */
    val open: Boolean get() = phase == Phase.WAITING || phase == Phase.WORKING

    fun started(retry: Boolean = false) {
        phase = Phase.WAITING
        retried = retry
    }

    /** A new recording began: the speech input listens, from here on it is left alone. */
    fun recording() {
        if (phase != Phase.WAITING) return
        phase = Phase.WORKING
        canSeeRecordings = true
    }

    /** [START_MS] are over. True: the speech input is stuck and has to be closed. */
    fun timeout(now: Long): Boolean {
        if (phase != Phase.WAITING || !canSeeRecordings) return false
        phase = Phase.STALLED
        stalledAt = now
        return true
    }

    /**
     * The speech input is gone and Mantado is in front again. That can be much later, when the
     * watch face was opened meanwhile; then nothing starts by itself any more.
     */
    fun closed(now: Long): Next {
        val stalled = phase == Phase.STALLED && now - stalledAt <= RETURN_MS
        phase = Phase.IDLE
        return when {
            !stalled -> Next.NOTHING
            retried -> Next.KEYBOARD
            else -> Next.RETRY
        }
    }

    companion object {
        /** A cold start of the speech input takes up to about three seconds. */
        const val START_MS = 5_000L
        const val RETURN_MS = 30_000L
    }
}
