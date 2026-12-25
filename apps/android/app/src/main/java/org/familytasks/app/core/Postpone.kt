package org.familytasks.app.core

import org.familytasks.wearlink.I18n
import org.familytasks.wearlink.Lang

// "Verschieben" (packages/shared/src/postpone.ts, D-053): never pulls a task forward.

sealed interface PostponeTarget {
    data object Tomorrow : PostponeTarget
    data object NextWeek : PostponeTarget
    data class OnDate(val date: String) : PostponeTarget
    /** Leaves out this date of a series (D-209); Repository.skip does it, nothing counts as postponed. */
    data object Skip : PostponeTarget
}

fun postponesFromDueDate(due: String?, today: String): Boolean = due != null && due > today

fun postponeDate(target: PostponeTarget, due: String?, today: String): String = when (target) {
    is PostponeTarget.OnDate -> target.date
    PostponeTarget.Skip -> due ?: today
    PostponeTarget.Tomorrow -> if (postponesFromDueDate(due, today)) addDays(due!!, 1) else addDays(today, 1)
    PostponeTarget.NextWeek -> if (postponesFromDueDate(due, today)) addDays(due!!, 7) else nextWeekStart(today)
}

data class PostponeLabels(val tomorrow: String, val nextWeek: String)

fun postponeLabels(due: String?, today: String, lang: Lang = I18n.lang): PostponeLabels =
    if (postponesFromDueDate(due, today)) PostponeLabels(I18n.translate(lang, "Einen Tag später"), I18n.translate(lang, "Eine Woche später"))
    else PostponeLabels(I18n.translate(lang, "Morgen"), I18n.translate(lang, "Nächste Woche"))
