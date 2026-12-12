package app.tubehaus.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.graphicsLayer
import coil3.size.Size
import coil3.request.ImageRequest
import coil3.compose.LocalPlatformContext
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tubehaus.engine.*
import app.tubehaus.rec.Lengths
import coil3.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

private val boards = Sys.concurrentMap<String, Storyboard>()
private val previewGate = Semaphore(2)
private val titleGate = Semaphore(3)
private val uploadedTitles = Sys.concurrentMap<String, String>()

internal fun AppState.flipArrow(id: String) {
    if (arrowFlips.remove(id) == null) arrowFlips[id] = true
}

@Composable
internal fun arrowLines(app: AppState): Int {
    val s by app.store.settings.state.collectAsState()
    return if (s.dearrow && s.arrow.titles) s.arrow.lines.coerceIn(1, 6) else 2
}

@Composable
private fun resolveArrow(v: Video, app: AppState, image: Boolean): ArrowPolicy.Display? {
    val s by app.store.settings.state.collectAsState()
    val a = s.arrow
    val rule = a.channels[v.channelId]
    if (!s.dearrow || rule == "off" || (a.original xor (app.arrowFlips[v.id] == true))) return null
    if (image && (!s.dearrowThumbs || s.hideThumbs || rule == "titles" || v.short)) return null
    if (!image && (!a.titles || rule == "thumbs")) return null
    val host = a.host()
    val rev = app.arrowRevision[v.id]
    val fetch = image || a.crowd || a.casual
    val votes by app.store.arrowVotes.state.collectAsState()
    val incognito by app.store.incognito.collectAsState()
    val saved = votes["$host/${v.id}"].takeIf { a.keepVotes(incognito) }
    var data by remember(v.id, host, rev) { mutableStateOf(DeArrow.cached(v.id, host)) }
    var loading by remember(v.id, host, rev, fetch) { mutableStateOf(fetch && data == null) }
    LaunchedEffect(v.id, host, rev, fetch) {
        if (fetch) data = DeArrow.suggestions(v.id, host)
        loading = false
    }
    if (loading && a.hide) {
        LaunchedEffect(v.id, host, rev, fetch) { delay(1600); loading = false }
        return ArrowPolicy.Display(" ", "pending")
    }
    if (image && loading) return null
    val video = if (image && v.lengthSec <= 0) v.copy(lengthSec = Lengths.of(v)) else v
    val result = remember(video, data, a, saved) { ArrowPolicy.resolve(video, data, a, saved) }
    if (image || !a.untranslated || result.custom || loading) return result
    var uploaded by remember(v.id) { mutableStateOf(uploadedTitles[v.id]) }
    LaunchedEffect(v.id) {
        if (uploaded == null) try {
            val value = titleGate.withPermit {
                parse(Net.get("https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${v.id}")).at("title").str
            }
            if (!value.isNullOrBlank()) {
                if (uploadedTitles.size >= 1000) uploadedTitles.clear()
                uploadedTitles[v.id] = value
                uploaded = value
            }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { /* keep list title */ }
    }
    return uploaded?.let { ArrowPolicy.resolve(v, data, a, saved, it) } ?: result
}

@Composable
fun titleOf(v: Video, app: AppState): String = resolveArrow(v, app, false)?.title ?: v.title

@Composable
internal fun BoxScope.DeArrowFrame(v: Video, app: AppState, hovered: Boolean = false) {
    val s by app.store.settings.state.collectAsState()
    val a = s.arrow
    if (!s.dearrow || a.channels[v.channelId] == "off" || s.hideThumbs || v.short) return
    val original = a.original xor (app.arrowFlips[v.id] == true)
    val d = resolveArrow(v, app, true)
    if (d != null && !(a.hover && hovered)) {
        val sat = a.saturation.coerceIn(0, 100)
        val filter = remember(sat) {
            if (sat == 100) null else ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(sat / 100f) })
        }
        val root = "https://i.ytimg.com/vi/${v.id}/"
        when (d.kind) {
            "pending", "blank" -> Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant))
            "avatar" -> {
                val url = channelAvatar(app, v.channelId, v.avatar)
                if (url.isNotEmpty()) AsyncImage(url, null, Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant),
                    contentScale = ContentScale.Fit, colorFilter = filter)
            }
            "start", "middle", "end" -> {
                val n = when (d.kind) { "start" -> 1; "end" -> 3; else -> 2 }
                AsyncImage(root + "hq$n.jpg", null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, colorFilter = filter)
            }
            "original" -> {
                val variant = v.experimentThumb.takeIf { !a.noAB && it.isNotBlank() }
                if (variant != null || filter != null) AsyncImage(variant?.let { root + it + ".jpg" } ?: v.thumb,
                    null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, colorFilter = filter)
            }
            else -> if (d.time != null) {
                val host = ArrowPolicy.server(a.thumbServer) ?: ArrowOptions().thumbServer
                val remote = a.remote(app.current is Screen.Watch || app.playback.video?.id == v.id)
                val url = DeArrow.thumbUrl(v.id, d.time, host)
                key(url, remote) {
                    var failed by remember { mutableStateOf(!remote) }
                    if (!failed) AsyncImage(url, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
                        colorFilter = filter, onError = { failed = true })
                    else LocalPreview(v, d, filter)
                }
            }
        }
    }
    if (!app.platform.tv && (a.always || original || hovered || a.original) && !(hovered && a.hover)) {
        Text(if (original) "DeArrow" else daText("Originale", "Original"),
            color = Color.White, fontSize = 12.sp,
            modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).clip(Round(14.dp)).background(Color(0xD0000000))
                .clickable { app.flipArrow(v.id) }.padding(horizontal = 10.dp, vertical = 6.dp))
    }
}

@Composable
private fun LocalPreview(v: Video, d: ArrowPolicy.Display, filter: ColorFilter?) {
    val sec = d.time ?: return
    if (d.kind == "random") {
        val pos = 1 + (3 * sec / d.duration).toInt().coerceIn(0, 2)
        AsyncImage("https://i.ytimg.com/vi/${v.id}/hq$pos.jpg", null, Modifier.fillMaxSize(),
            contentScale = ContentScale.Crop, colorFilter = filter)
    }
    var board by remember(v.id) { mutableStateOf(boards[v.id]) }
    LaunchedEffect(v.id) {
        if (board != null) return@LaunchedEffect
        delay(400) // ignore cards scrolling past
        try {
            board = previewGate.withPermit {
                val data = InnerTube.call("player", mapOf("videoId" to v.id, "contentCheckOk" to true, "racyCheckOk" to true), Clients.VISIONOS)
                Storyboard.parse(data.at("storyboards.playerStoryboardSpecRenderer.spec").str)?.also {
                    if (boards.size >= 300) boards.clear()
                    boards[v.id] = it
                }
            }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { /* keep the still */ }
    }
    val b = board ?: return
    if (b.cols !in 1..20 || b.rows !in 1..20) return
    val frame = b.frame((sec * 1000).toLong(), (d.duration.toLong().takeIf { it > 0 } ?: v.lengthSec.toLong()) * 1000)
    if (!frame.url.startsWith("https://i.ytimg.com/sb/${v.id}/")) return
    Box(Modifier.fillMaxSize().clip(Round(0.dp))) {
        val context = LocalPlatformContext.current
        val request = remember(frame.url, context) {
            ImageRequest.Builder(context).data(frame.url).size(Size.ORIGINAL).build()
        }
        AsyncImage(request, null, Modifier.fillMaxSize().graphicsLayer {
            transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0f, 0f)
            scaleX = b.cols.toFloat()
            scaleY = b.rows.toFloat()
            translationX = -frame.col * size.width
            translationY = -frame.row * size.height
        }, contentScale = ContentScale.FillBounds, colorFilter = filter)
    }
}
