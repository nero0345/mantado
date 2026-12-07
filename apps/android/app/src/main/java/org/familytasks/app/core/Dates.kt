package org.familytasks.app.core

// Dates as YYYY-MM-DD strings and wall-clock times in a time zone (packages/shared/src/dates.ts).

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

fun parseDate(value: String): LocalDate = LocalDate.parse(value)

/** Synced dates come from other people's devices: a broken one yields null instead of a crash (D-129). */
fun parseDateOrNull(value: String?): LocalDate? = value?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

fun addDays(value: String, days: Int): String = parseDate(value).plusDays(days.toLong()).toString()

/** ISO weekday: 1 = Monday … 7 = Sunday. */
fun isoWeekday(value: String): Int = parseDate(value).dayOfWeek.value

/** Monday of the following week. */
fun nextWeekStart(value: String): String = addDays(value, 8 - isoWeekday(value))

data class ZonedParts(val date: String, val time: String, val weekday: Int, val minutes: Int)

fun epochToZoned(epoch: Long, timeZone: String): ZonedParts {
    val z = Instant.ofEpochMilli(epoch).atZone(ZoneId.of(timeZone))
    val time = "%02d:%02d".format(z.hour, z.minute)
    return ZonedParts(z.toLocalDate().toString(), time, z.dayOfWeek.value, z.hour * 60 + z.minute)
}

/**
 * Instant of a wall-clock time in a time zone. A time skipped by a DST change maps to one hour
 * later, a repeated time to its first occurrence (java.time does exactly this).
 */
fun zonedTimeToEpoch(date: String, time: String, timeZone: String): Long =
    LocalDateTime.of(parseDate(date), LocalTime.parse(time)).atZone(ZoneId.of(timeZone)).toInstant().toEpochMilli()

/** Like [zonedTimeToEpoch], null for a date or time that does not exist (synced data, D-129). */
fun zonedTimeToEpochOrNull(date: String, time: String, timeZone: String): Long? =
    runCatching { zonedTimeToEpoch(date, time, timeZone) }.getOrNull()

fun zonedToday(epoch: Long, timeZone: String): String = epochToZoned(epoch, timeZone).date

private val ISO_MILLIS = java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(java.time.ZoneOffset.UTC)

/** Same format as JavaScript's toISOString(): always milliseconds, UTC. */
fun isoTimestamp(epochMillis: Long): String = ISO_MILLIS.format(Instant.ofEpochMilli(epochMillis))
