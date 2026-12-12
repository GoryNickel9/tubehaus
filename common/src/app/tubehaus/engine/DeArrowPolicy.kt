package app.tubehaus.engine

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlin.math.floor

@Serializable
data class ArrowOptions(
    val titles: Boolean = true,
    val crowd: Boolean = true,
    val original: Boolean = false,
    val format: String = "sentence",
    val formatOriginal: Boolean = true,
    val formatCustom: Boolean = true,
    val emoji: Boolean = true,
    val untranslated: Boolean = false,
    val lines: Int = 3,
    val fallback: String = "random",
    val avatar: Boolean = true,
    val noAB: Boolean = true,
    val hide: Boolean = true,
    val saturation: Int = 100,
    val service: String = "all",
    val casual: Boolean = false,
    val casualThumb: Boolean = false,
    val casualFormat: Boolean = true,
    val remember: Boolean = true,
    val hover: Boolean = false,
    val privateVotes: Boolean = false,
    val always: Boolean = false,
    val dataServer: String = "https://sponsor.ajay.app",
    val thumbServer: String = "https://dearrow-thumb.ajay.app",
    val thresholds: Map<String, Int> = emptyMap(),
    val channels: Map<String, String> = emptyMap(),
) {
    fun remote(watch: Boolean) = service == "all" || (service == "lists" && !watch)
    fun keepVotes(incognito: Boolean) = this.remember && (!incognito || privateVotes)
    fun host() = ArrowPolicy.server(dataServer) ?: "https://sponsor.ajay.app"
}

object ArrowPolicy {
    val categories = listOf("funny", "creative", "clever", "descriptive", "other")
    private val address = Regex("""https://[a-zA-Z0-9.-]+(?::(\d{1,5}))?(?:/[\w-]+)*""")
    fun server(input: String): String? {
        val s = input.trim().trimEnd('/')
        val m = address.matchEntire(s) ?: return null
        return s.takeIf { it.length <= 300 && (m.groupValues[1].toIntOrNull() ?: 443) in 1..65535 }
    }

    /** First Alea draw, matching the browser's fallback for IDs without a SponsorBlock record. */
    fun fraction(id: String): Double {
        var n = 0xefc8249dL.toDouble()
        val scale = 4294967296.0
        fun mash(s: String): Double {
            for (c in s) {
                var x = 0.02519603282416938 * (n + c.code)
                x = (x - floor(x)) * floor(x)
                n = floor(x) + (x - floor(x)) * scale
            }
            return floor(n) % scale / scale
        }
        val first = mash(" ")
        mash(" ")
        mash(" ")
        val r = (2091639 * ((first - mash(id) + 1) % 1) + 1 / scale) % 1
        return if (r > 0.9) r - 0.9 else r
    }

    private val minor = "a an and as at but by for from in of on or the to with di del da al il la le e o per un una con".split(" ").toSet()
    private val acronyms = "AI IA API TV PC USB USA UK EU UE CPU GPU RAM HD VR URL FIFA NBA WWE GTA PS4 PS5 RTX GTA FAQ DNA PDF CEO DJ BBC F1".split(" ").toSet()
    private val emoji = Regex("""[#*0-9]\uFE0F?\u20E3|[\x{1F000}-\x{1FAFF}\u2600-\u27BF\uFE0F\u200D]""")
    private val words = Regex("""(^|\s)(>?)(\S+)""")
    private val mixed = Regex("""\p{Ll}.*\p{Lu}|^[A-Z]+\d""")
    private val space = Regex("""\s+""")

    fun format(raw: String, mode: String, cleanEmoji: Boolean, custom: Boolean = false): String {
        val s = if (cleanEmoji) raw.replace(emoji, " ").replace(space, " ").trim().ifEmpty { raw } else raw
        if (mode == "none") return if (custom) DeArrow.clean(s) else s.trim()
        var start = true
        return words.replace(s) { m ->
            val (gap, marker, word) = m.destructured
            val first = start
            start = word.last() in ".!?:"
            val token = word.trim { !it.isLetterOrDigit() }
            if (token.isEmpty()) start = first
            fun cap(t: String): String {
                val i = t.indexOfFirst { it.isLetter() }
                return if (i < 0) t else t.replaceRange(i, i + 1, t[i].uppercase())
            }
            val lower = word.lowercase()
            val out = when {
                custom && marker.isNotEmpty() -> word
                token.isEmpty() || word.startsWith("@") || word.startsWith("#") || word.startsWith("http") || word.startsWith("www.") -> word
                mode == "lower" -> lower
                mode == "first" -> if (first) cap(word) else word
                token in acronyms || mixed.containsMatchIn(token) -> word
                first || mode == "words" || mode == "title" && token.lowercase() !in minor -> cap(lower)
                mode == "sentence" && token.any { it.isLowerCase() } -> word
                else -> lower
            }
            gap + (if (custom) "" else marker) + out
        }.trim()
    }

    data class Display(val title: String, val kind: String = "original", val time: Double? = null, val duration: Double = 0.0, val custom: Boolean = false)
    fun trusted(x: JsonElement?) = x.at("locked").bool || (x.at("votes").str?.toDoubleOrNull() ?: -1.0) >= 0
    fun resolve(v: Video, data: JsonObject?, opt: ArrowOptions, saved: JsonObject? = null, uploaded: String? = null): Display {
        val t = saved?.get("title") ?: data.at("titles.0")
        val th = saved?.get("thumbnail") ?: data.at("thumbnails.0")
        val casual = opt.casual && data.at("casualVotes").arr.any {
            val key = it.at("id").str.orEmpty()
            val title = it.at("title").str
            key in categories && (it.at("count").int ?: 0) >= (opt.thresholds[key] ?: 1) &&
                (title.isNullOrEmpty() || title.equals(v.title.trim(), ignoreCase = true))
        }
        val custom = opt.crowd && !casual && trusted(t) && !t.at("original").bool && !t.at("title").str.isNullOrBlank()
        val raw = if (custom) t.at("title").str!! else uploaded?.takeIf { it.isNotBlank() } ?: v.title
        val style = if (custom) opt.formatCustom else opt.formatOriginal && (!casual || opt.casualFormat)
        val title = if (opt.titles) format(raw, if (style) opt.format else "none", style && opt.emoji, custom) else v.title
        val base = Display(title.ifEmpty { v.title }, custom = custom)
        if (v.short || casual && opt.casualThumb) return base
        if (trusted(th)) {
            val sec = th.at("timestamp").str?.toDoubleOrNull()
            return if (!v.live && !th.at("original").bool && sec != null && sec.isFinite() && sec >= 0)
                base.copy(kind = "community", time = sec) else base
        }
        if (opt.fallback == "blank") return base.copy(kind = "blank")
        if (v.live || v.upcoming) return if (opt.avatar && opt.fallback != "original") base.copy(kind = "avatar") else base
        if (opt.fallback != "random") return base.copy(kind = opt.fallback)
        val duration = data.at("videoDuration").str?.toDoubleOrNull()?.takeIf { it > 0 } ?: v.lengthSec.toDouble()
        if (duration <= 0 || duration >= 1000000) return base.copy(kind = "middle")
        val f = data.at("randomTime").str?.toDoubleOrNull()?.takeIf { it >= 0 && it < 1 } ?: fraction(v.id)
        return base.copy(kind = "random", time = f * duration, duration = duration)
    }
}
