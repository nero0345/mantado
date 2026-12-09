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
import org.familytasks.wearlink.WatchProgress
import org.familytasks.wearlink.progress
import org.familytasks.wearlink.tr

/** Today's tasks as the complication shows them; null when the phone has no account or sent nothing yet. */
fun todayProgress(state: WatchState): WatchProgress? = state.shown?.takeIf { it.loggedIn }?.progress()

private fun text(s: String): ComplicationText = PlainComplicationText.Builder(s).build()

private fun tap(context: Context, capture: Boolean): PendingIntent {
    val intent = (if (capture) MainActivity.captureIntent(context) else Intent(context, MainActivity::class.java))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, if (capture) 1 else 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}

/**
 * The data for "offen heute"; separate from the service so it can be tested. The tick is only the
 * picture when nothing is left: many watch faces show the picture instead of the number, and a
 * tick next to open tasks read as "all done" (D-175).
 */
fun openTasksData(context: Context, type: ComplicationType, progress: WatchProgress?): ComplicationData {
    if (progress == null) return NoDataComplicationData()
    val allDone = progress.open == 0
    val description = text(if (allDone) tr("Alles geschafft") else tr("{n} offen heute", "n" to progress.open))
    val number = text(if (allDone) "✓" else progress.open.toString())
    val check = MonochromaticImage.Builder(Icon.createWithResource(context, R.drawable.ic_check)).build()
    return when (type) {
        // The ring fills with what is done; an empty day is a full ring, not an empty one. Without
        // a picture the face shows the number inside the ring.
        ComplicationType.RANGED_VALUE -> RangedValueComplicationData.Builder(
            value = if (progress.total == 0) 1f else progress.done.toFloat(),
            min = 0f,
            max = if (progress.total == 0) 1f else progress.total.toFloat(),
            contentDescription = description,
        ).setText(number).apply { if (allDone) setMonochromaticImage(check) }.setTapAction(tap(context, false)).build()
        else -> ShortTextComplicationData.Builder(number, description)
            .setTitle(text(if (allDone) tr("geschafft") else tr("offen")))
            .setMonochromaticImage(
                if (allDone) check else MonochromaticImage.Builder(Icon.createWithResource(context, R.drawable.ic_notification)).build(),
            )
            .setTapAction(tap(context, false))
            .build()
    }
}

class OpenTasksComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData =
        openTasksData(this, request.complicationType, todayProgress(WatchStore.get(this).state.value))

    override fun getPreviewData(type: ComplicationType): ComplicationData = openTasksData(this, type, WatchProgress(open = 3, done = 2))
}

/**
 * "Mantado: Diktat" (D-175): where the face allows a coloured picture, a blue badge with the
 * microphone; otherwise the microphone alone. No text: "Diktat" next to a microphone said the
 * same thing twice and looked cramped.
 */
class DictateComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData = data(request.complicationType)

    override fun getPreviewData(type: ComplicationType): ComplicationData = data(type)

    private fun data(type: ComplicationType): ComplicationData {
        val description = text(tr("Aufgabe diktieren"))
        val action = tap(this, capture = true)
        return when (type) {
            ComplicationType.SMALL_IMAGE -> SmallImageComplicationData.Builder(
                SmallImage.Builder(Icon.createWithResource(this, R.drawable.complication_dictate), SmallImageType.PHOTO).build(),
                description,
            ).setTapAction(action).build()
            else -> MonochromaticImageComplicationData.Builder(
                MonochromaticImage.Builder(Icon.createWithResource(this, R.drawable.ic_mic)).build(), description,
            ).setTapAction(action).build()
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
