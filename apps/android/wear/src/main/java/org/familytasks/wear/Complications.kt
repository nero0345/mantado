package org.familytasks.wear

// Complications for the watch face (D-136): "Mantado: offen heute" shows how many of today's tasks
// are still open (as a number or as a ring of what is done), "Mantado: Diktat" is a microphone that
// starts dictation. Both open the app on a tap. They read the list the phone last sent; every new
// list refreshes them together with the tile (WatchSurfaces).

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.MonochromaticImageComplicationData
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.SmallImage
import androidx.wear.watchface.complications.data.SmallImageComplicationData
import androidx.wear.watchface.complications.data.SmallImageType
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import org.familytasks.wearlink.tr

/** Today's tasks as the complication shows them; null when the phone has no account or sent nothing yet. */
data class TodayProgress(val open: Int, val done: Int) {
    val total get() = open + done
}

fun todayProgress(state: WatchState): TodayProgress? {
    val s = state.shown?.takeIf { it.loggedIn } ?: return null
    return TodayProgress(open = s.tasks.count { !it.done }, done = s.tasks.count { it.done })
}

private fun text(s: String): ComplicationText = PlainComplicationText.Builder(s).build()

private fun tap(context: Context, capture: Boolean): PendingIntent {
    val intent = (if (capture) MainActivity.captureIntent(context) else Intent(context, MainActivity::class.java))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, if (capture) 1 else 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}

/** The data for "offen heute"; separate from the service so it can be tested. */
fun openTasksData(context: Context, type: ComplicationType, progress: TodayProgress?): ComplicationData {
    val icon = MonochromaticImage.Builder(Icon.createWithResource(context, R.drawable.ic_check)).build()
    if (progress == null) return NoDataComplicationData()
    val description = text(
        if (progress.open == 0) tr("Alles geschafft") else tr("{n} offen heute", "n" to progress.open),
    )
    // Nothing left: a tick instead of a zero.
    val number = text(if (progress.open == 0) "✓" else progress.open.toString())
    return when (type) {
        // An empty day is a full ring, not an empty one.
        ComplicationType.RANGED_VALUE -> RangedValueComplicationData.Builder(
            value = if (progress.total == 0) 1f else progress.done.toFloat(),
            min = 0f,
            max = if (progress.total == 0) 1f else progress.total.toFloat(),
            contentDescription = description,
        ).setText(number).setMonochromaticImage(icon).setTapAction(tap(context, false)).build()
        else -> ShortTextComplicationData.Builder(number, description)
            .setTitle(text(if (progress.open == 0) tr("geschafft") else tr("offen")))
            .setMonochromaticImage(icon)
            .setTapAction(tap(context, false))
            .build()
    }
}

class OpenTasksComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData =
        openTasksData(this, request.complicationType, todayProgress(WatchStore.get(this).state.value))

    override fun getPreviewData(type: ComplicationType): ComplicationData = openTasksData(this, type, TodayProgress(open = 3, done = 2))
}

class DictateComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData = data(request.complicationType)

    override fun getPreviewData(type: ComplicationType): ComplicationData = data(type)

    private fun data(type: ComplicationType): ComplicationData {
        val icon = Icon.createWithResource(this, R.drawable.ic_mic)
        val description = text(tr("Aufgabe diktieren"))
        val action = tap(this, capture = true)
        return when (type) {
            ComplicationType.SMALL_IMAGE ->
                SmallImageComplicationData.Builder(SmallImage.Builder(icon, SmallImageType.ICON).build(), description).setTapAction(action).build()
            ComplicationType.SHORT_TEXT -> ShortTextComplicationData.Builder(text(tr("Diktat")), description)
                .setMonochromaticImage(MonochromaticImage.Builder(icon).build()).setTapAction(action).build()
            else -> MonochromaticImageComplicationData.Builder(MonochromaticImage.Builder(icon).build(), description).setTapAction(action).build()
        }
    }
}

/** Everything outside the app that shows the list: tile and complications. */
object WatchSurfaces {
    fun refresh(context: Context) {
        TileService.getUpdater(context).requestUpdate(TodayTileService::class.java)
        runCatching {
            ComplicationDataSourceUpdateRequester.create(context, ComponentName(context, OpenTasksComplicationService::class.java)).requestUpdateAll()
        }
    }
}
