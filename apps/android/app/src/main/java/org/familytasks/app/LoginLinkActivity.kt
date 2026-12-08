package org.familytasks.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import org.familytasks.app.data.LoginLinks
import org.familytasks.app.ui.withAppLanguage
import org.familytasks.wearlink.tr

/**
 * Receives the sign-in link from the web app (D-153) and hands it to the login form. It has no
 * window and finishes at once. A separate activity, because Android keeps the intent that started
 * a task and would give MainActivity the old link again whenever it restarts the app.
 */
class LoginLinkActivity : Activity() {
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(newBase.withAppLanguage())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        LoginLinks.parse(intent?.dataString)?.let { link ->
            // A local account (D-113) can use it on the connect screen.
            if (app.session.current?.isLocal != false) app.loginLink.value = link
            else Toast.makeText(applicationContext, tr("Du bist in der App schon angemeldet."), Toast.LENGTH_LONG).show()
        }
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
        finish()
    }
}
