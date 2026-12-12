package app.tubehaus.android

import android.media.MediaDataSource
import android.media.MediaMetadataRetriever
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import app.tubehaus.engine.Clients
import app.tubehaus.engine.Hls
import app.tubehaus.engine.Net
import app.tubehaus.engine.YouTube
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.util.concurrent.TimeUnit

/** Explicit local mode, on unmetered connections only. No stream URL reaches the native decoder. */
internal object LocalThumbnail {
    private val cache = LruCache<String, ImageBitmap>(4)
    private val client by lazy {
        Net.client.newBuilder().followRedirects(false).callTimeout(5, TimeUnit.SECONDS).build()
    }

    suspend fun get(id: String, seconds: Double): ImageBitmap? = withContext(Dispatchers.IO) {
        if (!seconds.isFinite() || seconds < 0 || seconds >= 1_000_000) return@withContext null
        val key = "$id/${(seconds * 1000).toLong()}"
        cache.get(key)?.let { return@withContext it }
        try {
            val stream = YouTube.playerWith(id, Clients.VISIONOS)
            val format = Hls.video(stream).filter { it.width == 1280 && it.height == 720 && it.contentLength > 0 }
                .minByOrNull { it.bitrate } ?: return@withContext null
            var request = Request.Builder().url(format.url).header("User-Agent", Clients.VISIONOS.userAgent).build()
            val job = coroutineContext
            fun fetch(start: Long, end: Long): ByteArray {
                // YouTube can move the stream to a different CDN host. Keep the range and
                // remember that host, but never let a redirect leave Google's video network.
                repeat(3) {
                    job.ensureActive()
                    check(request.url.isHttps && request.url.host.endsWith(".googlevideo.com"))
                    val part = request.newBuilder().header("Range", "bytes=$start-$end").build()
                    client.newCall(part).execute().use { r ->
                        if (r.isRedirect) {
                            val target = request.url.resolve(checkNotNull(r.header("Location")))
                            request = request.newBuilder().url(checkNotNull(target)).build()
                        } else {
                            check(r.code == 206 && r.header("Content-Range")?.startsWith("bytes $start-$end/") == true)
                            return r.body.source().readByteArray(end - start + 1)
                        }
                    }
                }
                error("Too many video redirects")
            }
            val source = FrameRanges(format.contentLength, ::fetch)
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(object : MediaDataSource() {
                    override fun getSize() = format.contentLength
                    override fun close() = Unit
                    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int =
                        try { source.readAt(position, buffer, offset, size) } catch (_: Exception) { -1 }
                })
                val frame = retriever.getFrameAtTime((seconds * 1_000_000).toLong(), MediaMetadataRetriever.OPTION_CLOSEST)
                ensureActive()
                frame?.takeIf { it.width == 1280 && it.height == 720 }?.asImageBitmap()?.also { cache.put(key, it) }
            } finally {
                retriever.release()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null // unsupported codec, HTTP or seek failure: leave the original in place
        }
    }
}

/** Native readAt can seek anywhere. Bound both transferred bytes and the time spent on one card. */
internal class FrameRanges(private val length: Long, private val fetch: (Long, Long) -> ByteArray) {
    private val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(12)
    private var remaining = 16 // 16 × 512 KiB = 8 MiB
    private var start = -1L
    private var chunk = byteArrayOf()

    @Synchronized
    fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
        if (position < 0 || position >= length || System.nanoTime() >= deadline) return -1
        if (size == 0) return 0
        if (position < start || position - start >= chunk.size) {
            if (remaining <= 0) return -1
            val end = position + minOf(length - position, 512L * 1024) - 1
            // Some extractors probe many offsets after an error. Stop at the first failed read.
            val left = remaining - 1
            remaining = 0
            val bytes = fetch(position, end)
            if (bytes.size.toLong() != end - position + 1) return -1
            remaining = left
            chunk = bytes
            start = position
        }
        val index = (position - start).toInt()
        val n = minOf(size, chunk.size - index)
        chunk.copyInto(buffer, offset, index, index + n)
        return n
    }
}
