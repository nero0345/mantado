package org.familytasks.app

import android.content.Intent
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** onCreate acts on a link or notification only once, not again after rotating or from recents. */
class FreshIntentTest {
    @Test fun newLaunchIsHandled() = assertTrue(MainActivity.isFreshIntent(recreated = false, flags = 0))

    @Test fun recreatedActivityIgnoresIntent() = assertFalse(MainActivity.isFreshIntent(recreated = true, flags = 0))

    @Test fun launchFromRecentsIgnoresIntent() =
        assertFalse(MainActivity.isFreshIntent(recreated = false, flags = Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY or Intent.FLAG_ACTIVITY_NEW_TASK))
}
