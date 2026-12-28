package org.familytasks.app.core

import org.familytasks.wearlink.Lang

// Runs the shared test cases generated from the TypeScript rules (packages/shared/fixtures/rules.json)
// against the Kotlin port. Same input, same output, or the platforms disagree.

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class SharedFixturesTest {
    private val root: JsonObject by lazy {
        val dir = System.getProperty("fixtures.dir") ?: "../../../packages/shared/fixtures"
        Json.parseToJsonElement(File(dir, "rules.json").readText()).jsonObject
    }

    private fun JsonElement.str(): String? = if (this is JsonNull) null else jsonPrimitive.content
    private fun JsonObject.arr(key: String): JsonArray = getValue(key).jsonArray
    private fun JsonObject.obj(key: String): JsonObject = getValue(key).jsonObject
    private fun JsonObject.s(key: String): String? = getValue(key).str()
    private fun strings(e: JsonElement) = e.jsonArray.map { it.jsonPrimitive.content }

    @Test
    fun hlc() {
        val hlc = root.obj("hlc")
        var physical = 0L
        val clock = HybridLogicalClock(hlc.s("node")!!, { physical })
        for (step in hlc.arr("steps").map { it.jsonObject }) {
            physical = step.getValue("physical").jsonPrimitive.long
            val result = if (step.s("op") == "now") clock.now() else clock.receive(step.s("remote")!!).let { clock.current() }
            assertEquals(step.toString(), step.s("result"), result)
        }
    }

    @Test
    fun sortKeys() {
        val sort = root.obj("sort")
        for (c in sort.arr("between").map { it.jsonObject }) {
            assertEquals(c.toString(), c.s("result"), sortKeyBetween(c.s("before"), c.s("after")))
        }
        var key: String? = null
        for (expected in strings(sort.getValue("chain"))) {
            key = sortKeyBetween(key, null)
            assertEquals(expected, key)
        }
        for (c in sort.arr("after_all").map { it.jsonObject }) {
            assertEquals(c.s("result"), sortKeyAfterAll(strings(c.getValue("keys"))))
        }
    }

    @Test
    fun dates() {
        val dates = root.obj("dates")
        val tz = dates.s("time_zone")!!
        for (c in dates.arr("add_days").map { it.jsonObject }) {
            assertEquals(c.s("result"), addDays(c.s("date")!!, c.getValue("days").jsonPrimitive.int))
        }
        for (c in dates.arr("weeks").map { it.jsonObject }) {
            assertEquals(c.s("next_week"), nextWeekStart(c.s("date")!!))
            assertEquals(c.getValue("weekday").jsonPrimitive.int, isoWeekday(c.s("date")!!))
        }
        for (c in dates.arr("zoned").map { it.jsonObject }) {
            val epoch = zonedTimeToEpoch(c.s("date")!!, c.s("time")!!, tz)
            assertEquals(c.toString(), c.getValue("epoch").jsonPrimitive.long, epoch)
            val back = c.obj("back")
            val z = epochToZoned(epoch, tz)
            assertEquals(back.s("date"), z.date)
            assertEquals(back.s("time"), z.time)
            assertEquals(back.getValue("weekday").jsonPrimitive.int, z.weekday)
            assertEquals(back.getValue("minutes").jsonPrimitive.int, z.minutes)
        }
    }

    @Test
    fun views() {
        val v = root.obj("views")
        val me = v.s("me")!!
        val today = v.s("today")!!
        val tasks = v.arr("tasks").map { it.jsonObject.decode<Task>() }
        fun ids(list: List<Task>) = list.map { it.id }
        for ((key, scope) in listOf("start_mine" to StartScope.MINE, "start_delegated" to StartScope.DELEGATED)) {
            val expected = v.obj(key)
            val view = buildStartView(tasks, today, me, scope)
            assertEquals(key, strings(expected.getValue("overdue")), ids(view.overdue))
            assertEquals(key, strings(expected.getValue("today")), ids(view.today))
            assertEquals(key, strings(expected.getValue("tomorrow")), ids(view.tomorrow))
        }
        val inbox = v.obj("inbox")
        assertEquals(strings(inbox.getValue("result")), ids(buildInbox(tasks, strings(inbox.getValue("visible_topic_ids")).toSet(), me)))
        for ((name, sort) in listOf("manual" to TopicSort.MANUAL, "date" to TopicSort.DATE, "priority" to TopicSort.PRIORITY)) {
            val c = v.obj("topic").obj(name)
            val list = buildTopicList(tasks, c.s("topic_id")!!, sort)
            assertEquals(name, strings(c.getValue("open")), ids(list.open))
            assertEquals(name, strings(c.getValue("done")), ids(list.done))
        }
        val sub = v.obj("subtasks")
        assertEquals(strings(sub.getValue("result")), ids(subtasksOf(tasks, sub.s("parent_id")!!)))
        val topic = v.obj("topic").obj("manual").s("topic_id")!!
        for (c in v.arr("filters").map { it.jsonObject }) {
            val f = c.obj("filter")
            val filter = TopicFilter(f.s("assignee"), f.s("label"))
            val board = buildKanban(tasks, topic, filter, me)
            val k = c.obj("kanban")
            assertEquals("$filter open", strings(k.getValue("open")), ids(board.open))
            assertEquals("$filter in progress", strings(k.getValue("in_progress")), ids(board.inProgress))
            assertEquals("$filter done", strings(k.getValue("done")), ids(board.done))
            val list = buildTopicList(tasks, topic, TopicSort.MANUAL, filter, me)
            assertEquals("$filter list", strings(c.obj("list").getValue("open")), ids(list.open))
            assertEquals("$filter list done", strings(c.obj("list").getValue("done")), ids(list.done))
        }
        val board = buildKanban(tasks, topic)
        val byId = tasks.associateBy { it.id }
        for (c in v.arr("kanban_moves").map { it.jsonObject }) {
            val move = kanbanMove(board, byId.getValue(c.s("task_id")!!), c.s("to")!!, c.getValue("index").jsonPrimitive.int)
            val expected = c["result"]?.takeIf { it !is JsonNull }?.jsonObject
            val label = "move ${c.s("task_id")} to ${c.s("to")} at ${c.getValue("index")}"
            assertEquals(label, expected?.get("status")?.jsonPrimitive?.content, move?.status)
            assertEquals(label, expected?.get("sort_key")?.jsonPrimitive?.content, move?.sortKey)
            assertEquals(label, expected == null, move == null)
        }
    }

    @Test
    fun reminders() {
        val r = root.obj("reminders")
        val me = r.s("me")!!
        val tz = r.s("time_zone")!!
        for (c in r.arr("cases").map { it.jsonObject }) {
            val task = c.obj("task").decode<Task>()
            val items = (c.getValue("items") as? JsonArray)?.let { arr -> WireJson.decodeFromJsonElement(kotlinx.serialization.builtins.ListSerializer(ReminderItem.serializer()), arr) }
            val p = c.obj("prefs")
            val prefs = ReminderPrefs(
                (p.getValue("default_reminder_min") as? JsonPrimitive)?.takeIf { it !is JsonNull }?.int,
                p.s("allday_reminder_time"),
                p.getValue("allday_reminder_days_before").jsonPrimitive.int,
            )
            val expected = c.arr("result").map { it.jsonPrimitive.long }
            val repeat = (c.getValue("repeat") as? JsonPrimitive)?.takeIf { it !is JsonNull }?.int
            val planned = remindersForTask(task, items, me, prefs, tz, repeat)
            assertEquals(c.toString(), expected, planned.map { it.fireAt })
            assertEquals(c.toString(), strings(c.getValue("tags")), planned.map { it.tag }.distinct())
        }
        for (c in r.arr("quiet").map { it.jsonObject }) {
            val s = c.obj("settings")
            val settings = QuietSettings(s.arr("notify_days").map { it.jsonPrimitive.int }, s.s("quiet_start"), s.s("quiet_end"))
            assertEquals(c.toString(), c.getValue("result").jsonPrimitive.boolean, isQuietTime(settings, c.getValue("epoch").jsonPrimitive.long, tz))
        }
    }

    @Test
    fun templates() {
        for (c in root.arr("templates").map { it.jsonObject }) {
            val tasks = c.arr("tasks").map { it.jsonObject.decode<Task>() }
            val roots = strings(c.getValue("roots"))
            val active = strings(c.getValue("active"))
            val expected = c.arr("items").map { it.jsonObject.decode<TemplateItem>() }
            val items = templateItems(tasks.filter { it.id in roots }, tasks)
            assertEquals(expected, items)
            assertEquals(c.getValue("has_dates").jsonPrimitive.boolean, templateHasDates(items))
            for (p in c.arr("plans").map { it.jsonObject }) {
                val plan = planTemplate(items, p.s("date"), p.s("today")!!) { it in active }
                val result = p.arr("result").map { it.jsonObject }
                assertEquals(p.toString(), result.size, plan.size)
                for ((e, a) in result.zip(plan)) {
                    val f = e.obj("fields")
                    assertEquals(p.toString(), listOf(f.s("title"), f.s("due_date"), f.s("due_time"), f.s("assignee_id")), listOf(a.item.title, a.dueDate, a.dueTime, a.assigneeId))
                    assertEquals(p.toString(), e.arr("subtasks").map { it.jsonObject.s("title") to it.jsonObject.s("due_date") }, a.subtasks.map { it.title to it.dueDate })
                }
            }
        }
    }

    @Test
    fun review() {
        val r = root.obj("review")
        val tasks = r.arr("tasks").map { it.jsonObject.decode<Task>() }
        val topics = r.arr("topics").map { it.jsonObject }.map {
            Topic(id = it.s("id")!!, name = "", ownerId = "me", createdAt = "", shopping = it.getValue("shopping").jsonPrimitive.boolean, archived = it.getValue("archived").jsonPrimitive.boolean)
        }
        for (c in r.arr("cases").map { it.jsonObject }) {
            val w = weekReview(tasks, topics, root.obj("reminders").s("me")!!, c.s("scope") == "mine", c.s("start")!!, c.s("today")!!, r.s("time_zone")!!)
            assertEquals(c.toString(), c.s("end"), w.end)
            assertEquals(c.toString(), strings(c.getValue("done")), w.done.map { it.id })
            assertEquals(c.toString(), c.arr("days").map { it.jsonPrimitive.int }, w.days)
            assertEquals(c.toString(), c.getValue("before").jsonPrimitive.int, w.before)
            assertEquals(c.toString(), strings(c.getValue("left")), w.left.map { it.id })
            assertEquals(c.toString(), strings(c.getValue("postponed")), w.postponed.map { it.id })
        }
    }

    @Test
    fun sameTask() {
        val r = root.obj("sameTask")
        assertEquals(r.arr("same_meaning").map { strings(it) }, SAME_MEANING)
        assertEquals(r.obj("own_words").mapValues { it.value.jsonPrimitive.content }, OWN_WORDS)
        for (c in r.arr("pairs").map { it.jsonObject }) {
            val (a, b) = titleWords(c.s("a")!!) to titleWords(c.s("b")!!)
            assertEquals(c.toString(), c.getValue("same").jsonPrimitive.boolean, sameWords(a, b))
            assertEquals(c.toString(), c.getValue("same").jsonPrimitive.boolean, sameWords(b, a))
        }
        for (c in r.arr("words").map { it.jsonObject }) {
            assertEquals(c.arr("words").map { it.jsonObject }.map { TitleWord(it.s("word")!!, it.s("stem")!!) }, titleWords(c.s("title")!!))
        }
        val topics = r.arr("topics").map { it.jsonObject }.map {
            Topic(id = it.s("id")!!, name = "", ownerId = "me", createdAt = "", shopping = it.getValue("shopping").jsonPrimitive.boolean, archived = it.getValue("archived").jsonPrimitive.boolean)
        }
        val open = openTitles(r.arr("tasks").map { it.jsonObject.decode<Task>() }, topics)
        for (c in r.arr("found").map { it.jsonObject }) assertEquals(c.toString(), strings(c.getValue("ids")), sameOpenTasks(c.s("title")!!, open).map { it.id })
    }

    @Test
    fun postpone() {
        for (c in root.arr("postpone").map { it.jsonObject }) {
            val t = c.getValue("target")
            val target = when {
                t is JsonObject -> PostponeTarget.OnDate(t.s("date")!!)
                t.jsonPrimitive.content == "tomorrow" -> PostponeTarget.Tomorrow
                else -> PostponeTarget.NextWeek
            }
            assertEquals(c.toString(), c.s("date"), postponeDate(target, c.s("due"), c.s("today")!!))
            for ((lang, key) in listOf(Lang.DE to "labels", Lang.EN to "labels_en")) {
                val labels = postponeLabels(c.s("due"), c.s("today")!!, lang)
                assertEquals(c.obj(key).s("tomorrow"), labels.tomorrow)
                assertEquals(c.obj(key).s("next_week"), labels.nextWeek)
            }
        }
    }

    @Test
    fun texts() {
        val t = root.obj("texts")
        val tz = t.s("time_zone")!!
        for (c in t.arr("days").map { it.jsonObject }) {
            assertEquals(c.s("result"), describeDay(c.s("date")!!, c.s("today")!!, Lang.DE))
            assertEquals(c.s("result_en"), describeDay(c.s("date")!!, c.s("today")!!, Lang.EN))
        }
        for (c in t.arr("due").map { it.jsonObject }) {
            assertEquals(c.s("result"), describeDue(c.s("due_date"), c.s("due_time"), c.getValue("now").jsonPrimitive.long, tz, Lang.DE))
            assertEquals(c.s("result_en"), describeDue(c.s("due_date"), c.s("due_time"), c.getValue("now").jsonPrimitive.long, tz, Lang.EN))
        }
        for (c in t.arr("reminders").map { it.jsonObject }) {
            val task = c.obj("task").decode<Task>()
            val fireAt = c.getValue("fire_at").jsonPrimitive.long
            val m = reminderMessage(task, reminderKey(task.id, fireAt), fireAt, tz, Lang.DE)
            assertEquals(c.s("title"), m.title)
            assertEquals(c.s("body"), m.body)
            assertEquals(c.s("postpone_title"), m.postponeTitle)
            val e = reminderMessage(task, reminderKey(task.id, fireAt), fireAt, tz, Lang.EN)
            assertEquals(c.s("body_en"), e.body)
            assertEquals(c.s("postpone_title_en"), e.postponeTitle)
            assertEquals(c.s("tag"), m.tag)
        }
    }

    @Test
    fun recurrence() {
        val r = root.obj("recurrence")
        for (c in r.arr("rotation").map { it.jsonObject }) {
            val inactive = strings(c.getValue("inactive"))
            assertEquals(c.toString(), c.s("result"), nextInRotation(strings(c.getValue("ids")), c.s("current")) { it !in inactive })
        }
        for (c in r.arr("skip").map { it.jsonObject }) {
            assertEquals(c.toString(), c.s("result"), skipDate(Task(id = "t", title = "t", creatorId = "me", createdAt = "", recurrence = c.s("recurrence"), dueDate = c.s("due_date")), c.s("today")!!))
        }
        for (c in r.arr("rules").map { it.jsonObject }) {
            val rule = parseRule(c.s("text"))
            assertEquals(c.s("text"), c.s("canonical"), rule?.let(::formatRule))
            assertEquals(c.s("description"), describeRule(rule!!, Lang.DE))
            assertEquals(c.s("description_en"), describeRule(rule, Lang.EN))
            for (n in c.arr("next").map { it.jsonObject }) {
                assertEquals("${c.s("text")} $n", n.s("result"), nextDueDate(rule, n.s("due"), n.s("today")!!))
            }
        }
        for (text in strings(r.getValue("invalid"))) assertEquals(text, null, parseRule(text))
        for (c in r.arr("ids").map { it.jsonObject }) {
            assertEquals(c.s("follow_up"), followUpId(c.s("id")!!))
            assertEquals(true, isFollowUpId(c.s("follow_up")!!))
        }
        for (c in r.arr("rule_for_date").map { it.jsonObject }) {
            val freq = Frequency.valueOf(c.s("freq")!!.uppercase())
            assertEquals(c.s("result"), formatRule(ruleForDate(freq, c.s("date")!!)))
        }
    }

    @Test
    fun search() {
        val v = root.obj("views")
        val me = v.s("me")!!
        val today = v.s("today")!!
        val s = v.obj("search")
        val tasks = s.arr("tasks").map { it.jsonObject.decode<Task>() }
        val visible = strings(s.getValue("visible_topic_ids")).toSet()
        val comments = s.arr("comments").map { it.jsonObject.decode<Comment>() }
        for (n in s.arr("normalize").map { it.jsonObject }) assertEquals(n.s("result"), normalizeSearchText(n.s("value")!!))
        assertEquals(strings(s.getValue("inbox")), tasks.filter { isInInbox(it, visible, me) }.map { it.id })
        assertEquals(s.s("inbox_count")!!.toInt(), countInbox(tasks, visible, me))
        for (c in s.arr("cases").map { it.jsonObject }) {
            val q = c.obj("search")
            val search = TaskSearch(
                preset = TaskPreset.of(q.s("preset")!!),
                text = q.s("text")!!,
                topic = q.s("topic"),
                label = q.s("label"),
                assignee = q.s("assignee"),
                due = DueFilter.of(q.s("due")!!),
                from = q.s("from"),
                to = q.s("to"),
            )
            val result = searchTasks(tasks, search, visible, me, today, comments)
            assertEquals("$q open", strings(c.getValue("open")), result.open.map { it.id })
            assertEquals("$q done", strings(c.getValue("done")), result.done.map { it.id })
        }
    }

    @Test
    fun calendar() {
        val c = root.obj("calendar")
        val me = c.s("me")!!
        val tasks = c.arr("tasks").map { it.jsonObject.decode<Task>() }
        val byDate = c.obj("by_date")
        for ((key, scope) in listOf("all" to CalendarScope.ALL, "mine" to CalendarScope.MINE)) {
            val expected = byDate.obj(key).mapValues { strings(it.value) }
            val actual = tasksByDate(tasks, byDate.s("from")!!, byDate.s("to")!!, me, scope).mapValues { (_, l) -> l.map { it.id } }
            assertEquals(key, expected, actual)
        }
        val day = c.obj("day")
        val layout = layoutDay(tasksByDate(tasks, "2026-11-21", "2026-11-21", me, CalendarScope.ALL)["2026-11-21"].orEmpty())
        assertEquals(strings(day.getValue("all_day")), layout.allDay.map { it.id })
        assertEquals(
            day.arr("timed").map { val b = it.jsonObject; listOf(b.s("id"), b.s("start"), b.s("end"), b.s("column"), b.s("columns")) },
            layout.timed.map { listOf(it.task.id, "${it.start}", "${it.end}", "${it.column}", "${it.columns}") },
        )
        assertEquals(strings(c.getValue("week_days")), weekDays("2026-11-21"))
        for (g in c.arr("weeks_grids")) {
            val o = g.jsonObject
            assertEquals(o.arr("weeks").map { strings(it) }, weeksGrid(o.s("date")!!, o.s("count")!!.toInt()))
        }
        for (d in c.arr("days_from").map { it.jsonObject }) {
            assertEquals(strings(d.getValue("days")), daysFrom(d.s("date")!!, d.s("count")!!.toInt()))
        }
        for (w in c.arr("calendar_weeks").map { it.jsonObject }) {
            val mode = CalendarMode.valueOf(w.s("mode")!!.uppercase())
            assertEquals("$mode", w.arr("weeks").map { strings(it) }, calendarWeeks(w.s("date")!!, mode))
        }
        for (p in c.arr("periods")) {
            val o = p.jsonObject
            val mode = CalendarMode.valueOf(o.s("mode")!!.uppercase())
            val date = o.s("date")!!
            val step = o.s("step")!!.toInt()
            assertEquals("$date $mode $step", o.s("shifted"), shiftPeriod(date, mode, step))
            val range = periodRange(date, mode)
            assertEquals("$date $mode", o.obj("range").s("from") to o.obj("range").s("to"), range)
        }
    }

    @Test
    fun tasksSurviveTheRoundTrip() {
        val raw = root.obj("views").arr("tasks").first().jsonObject
        // The two newest fields are missing in records of an older server and get their defaults (D-208, D-209).
        assertEquals(raw, JsonObject(raw.decode<Task>().toJsonObject() - "rotation_ids" - "skip_count"))
    }

    @Test
    fun shopping() {
        val shopping = root.obj("shopping")
        fun map(e: JsonElement) = e.jsonObject.mapValues { it.value.jsonPrimitive.content }
        for (c in shopping.arr("items").map { it.jsonObject }) {
            val title = c.s("title")!!
            val parsed = c.obj("parsed")
            val expected = ShoppingItem(parsed.s("name")!!, parsed.getValue("count").str()?.toInt(), parsed.s("amount"))
            assertEquals(c.toString(), expected, Shopping.parse(title))
            assertEquals(c.toString(), c.s("key"), Shopping.key(title))
            assertEquals(c.toString(), c.s("section"), Shopping.guess(title))
            assertEquals(c.toString(), c.s("plus"), Shopping.step(title, 1))
            assertEquals(c.toString(), c.s("minus"), Shopping.step(title, -1))
        }
        val open = shopping.arr("open").map { it.jsonObject.s("id")!! to it.jsonObject.s("title")!! }
        for (c in shopping.arr("merge").map { it.jsonObject }) {
            val result = c.getValue("result").takeIf { it !is JsonNull }?.jsonObject?.let { it.s("id")!! to it.s("title")!! }
            assertEquals(c.toString(), result, Shopping.merge(open, c.s("title")!!))
        }
        val known = strings(shopping.getValue("known"))
        for (c in shopping.arr("suggest").map { it.jsonObject }) {
            assertEquals(c.toString(), strings(c.getValue("result")), Shopping.suggest(c.s("text")!!, listOf("2× Mais"), listOf("Minze", "mehl"), known))
            assertEquals(c.toString(), c.s("open"), Shopping.openItem(c.s("text")!!, listOf("2× Mais", "Milch")))
        }
        for (c in shopping.arr("remember").map { it.jsonObject }) {
            assertEquals(c.toString(), strings(c.getValue("result")), Shopping.remember(strings(c.getValue("known")), strings(c.getValue("titles"))))
        }
        for (c in shopping.arr("overrides").map { it.jsonObject }) {
            val result = Shopping.withOverride(map(c.getValue("overrides")), c.s("title")!!, c.s("section"))
            assertEquals(c.toString(), map(c.getValue("result")), result)
            assertEquals(c.toString(), c.s("section_of"), Shopping.sectionOf(c.s("title")!!, result))
            assertEquals(c.toString(), c.s("unknown_kept"), Shopping.sectionOf("Milch", mapOf("milch" to "garden")))
        }
    }

    @Test
    fun darkColors() {
        for (c in root.arr("darkColors").map { it.jsonObject }) {
            assertEquals(c.toString(), c.s("dark"), org.familytasks.wearlink.Colors.darkVariant(c.s("color")!!))
        }
    }

    @Test
    fun topicIcons() {
        val icons = root.obj("topicIcons")
        assertEquals(icons.arr("keys").map { it.jsonPrimitive.content }, TopicIcons.KEYS)
        for (c in icons.arr("cases").map { it.jsonObject }) {
            val expected = c.getValue("icon").takeIf { it !is JsonNull }?.jsonPrimitive?.content
            assertEquals(c.toString(), expected, TopicIcons.guess(c.s("name")!!, c.getValue("shopping").jsonPrimitive.boolean))
        }
        for (key in TopicIcons.KEYS) assertNotNull(key, org.familytasks.app.ui.topicIconVector(key))
    }

    @Test
    fun quickAdd() {
        val quick = root.obj("quick")
        val today = quick.s("today")!!
        val topics = quick.arr("topics").map { it.jsonObject.s("id")!! to it.jsonObject.s("name")!! }
        for (c in quick.arr("cases").map { it.jsonObject }) {
            val ignore = strings(c.getValue("ignore")).map { k -> QuickPartKind.entries.first { it.key == k } }.toSet()
            val r = c.obj("result")
            val expected = QuickParse(
                title = r.s("title")!!,
                dueDate = r.s("due_date"),
                dueTime = r.s("due_time"),
                priority = r.s("priority")?.toInt(),
                topicId = r.s("topic_id"),
                parts = r.arr("parts").map { it.jsonObject }.map { p ->
                    QuickPart(QuickPartKind.entries.first { it.key == p.s("kind") }, p.s("text")!!, p.s("start")!!.toInt(), p.s("end")!!.toInt())
                },
            )
            assertEquals(c.toString(), expected, QuickParser.parse(c.s("text")!!, today, topics, ignore))
        }
    }

    @Test
    fun richText() {
        val rich = root.obj("richText")
        val users = rich.arr("users").map { it.jsonObject }.map { SyncUser(it.s("id")!!, it.s("username")!!, it.s("display_name")!!) }
        for (c in rich.arr("texts").map { it.jsonObject }) {
            val expected = c.arr("parts").map { it.jsonObject }.map { p ->
                when (p.s("kind")) {
                    "link" -> TextPart.Link(p.s("text")!!, p.s("href")!!)
                    "mention" -> TextPart.Mention(p.s("text")!!, strings(p.getValue("user_ids")))
                    else -> TextPart.Plain(p.s("text")!!)
                }
            }
            assertEquals(c.s("text"), expected, RichText.parse(c.s("text")!!, users))
            assertEquals(c.s("text"), c.arr("links").map { it.jsonObject.s("href") }, RichText.links(c.s("text")!!).map { it.href })
        }
        for (c in rich.arr("names").map { it.jsonObject }) {
            assertEquals(c.s("name"), RichText.mentionName(users.first { it.id == c.s("id") }, users))
        }
        for (c in rich.arr("suggestions").map { it.jsonObject }) {
            val expected = c.getValue("result").takeIf { it !is JsonNull }?.jsonObject
            val actual = RichText.suggestions(c.s("text")!!, c.getValue("caret").jsonPrimitive.int, users)
            assertEquals(c.toString(), expected?.getValue("start")?.jsonPrimitive?.int, actual?.start)
            assertEquals(c.toString(), expected?.let { strings(it.getValue("users")) }, actual?.users?.map { it.id })
        }
    }

    @Test
    fun sharedText() {
        for (c in root.arr("sharedText").map { it.jsonObject }) {
            val r = c.obj("result")
            assertEquals(c.toString(), SharedTask(r.s("title")!!, r.s("description")), SharedText.parse(c.s("subject"), c.s("text")))
        }
    }

    @Test
    fun summary() {
        val summary = root.obj("summary")
        val tasks = summary.arr("tasks").map { it.jsonObject.decode<Task>() }
        for (c in summary.arr("cases").map { it.jsonObject }) {
            val lang = if (c.s("lang") == "en") Lang.EN else Lang.DE
            val actual = dailySummary(tasks, c.s("today")!!, summary.s("me")!!, 1, lang)
            val expected = c.getValue("result").takeIf { it !is JsonNull }?.jsonObject
            assertEquals(c.toString(), expected?.s("title"), actual?.title)
            assertEquals(c.toString(), expected?.s("body"), actual?.body)
            assertEquals(c.toString(), expected?.s("tag"), actual?.tag)
        }
    }

    @Test
    fun nextSummaryIsTodayOrTomorrowAndOffWithoutATime() {
        val me = Me("me", "anna", "Anna", timezone = "Europe/Berlin", dailySummaryTime = "07:30")
        val morning = zonedTimeToEpoch("2026-11-21", "07:00", "Europe/Berlin")
        assertEquals(zonedTimeToEpoch("2026-11-21", "07:30", "Europe/Berlin"), nextSummaryAt(me, morning))
        assertEquals(zonedTimeToEpoch("2026-11-22", "07:30", "Europe/Berlin"), nextSummaryAt(me, morning + 3_600_000))
        assertEquals(null, nextSummaryAt(me.copy(dailySummaryTime = null), morning))
        assertEquals(null, nextSummaryAt(me.copy(dailySummaryTime = SUMMARY_UNKNOWN), morning))
    }
}
