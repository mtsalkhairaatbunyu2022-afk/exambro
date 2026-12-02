package com.example

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.annotation.DrawableRes

object LogoWatermarkHelper {

    /**
     * Loads a drawable bitmap and removes its outer dark/black background via
     * edge-seeded flood fill so only the emblem remains when drawn as a watermark.
     */
    fun createTransparentWatermarkBitmap(
        context: Context,
        @DrawableRes resId: Int = R.drawable.logo_alkhairaat
    ): Bitmap? {
        val options = BitmapFactory.Options().apply {
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = BitmapFactory.decodeResource(context.resources, resId, options) ?: return null
        val mutable = if (decoded.config == Bitmap.Config.ARGB_8888 && decoded.isMutable) {
            decoded
        } else {
            val copy = decoded.copy(Bitmap.Config.ARGB_8888, true)
            if (copy !== decoded) {
                decoded.recycle()
            }
            copy
        } ?: return null

        stripOuterDarkBackground(mutable)
        return mutable
    }

    internal fun stripOuterDarkBackground(bitmap: Bitmap) {
        val width = bitmap.width
        val height = bitmap.height
        if (width <= 0 || height <= 0) return

        val total = width * height
        val pixels = IntArray(total)
        bitmap.getPixels(pixels, 0, width, 0, 0, width, height)

        val visited = BooleanArray(total)
        val cleared = BooleanArray(total)
        val queue = IntArray(total)
        var head = 0
        var tail = 0

        fun tryEnqueue(x: Int, y: Int) {
            if (x < 0 || x >= width || y < 0 || y >= height) return
            val idx = y * width + x
            if (visited[idx]) return
            visited[idx] = true
            if (isDarkOuterPixel(pixels[idx])) {
                cleared[idx] = true
                pixels[idx] = Color.TRANSPARENT
                queue[tail++] = idx
            }
        }

        for (x in 0 until width) {
            tryEnqueue(x, 0)
            tryEnqueue(x, height - 1)
        }
        for (y in 1 until height - 1) {
            tryEnqueue(0, y)
            tryEnqueue(width - 1, y)
        }

        while (head < tail) {
            val idx = queue[head++]
            val x = idx % width
            val y = idx / width
            tryEnqueue(x - 1, y)
            tryEnqueue(x + 1, y)
            tryEnqueue(x, y - 1)
            tryEnqueue(x, y + 1)
        }

        // Feather 1px dark anti-aliased fringe adjacent to cleared outer pixels
        for (y in 0 until height) {
            for (x in 0 until width) {
                val idx = y * width + x
                if (cleared[idx]) continue
                val touchesCleared =
                    (x > 0 && cleared[idx - 1]) ||
                    (x < width - 1 && cleared[idx + 1]) ||
                    (y > 0 && cleared[idx - width]) ||
                    (y < height - 1 && cleared[idx + width])
                if (touchesCleared) {
                    val c = pixels[idx]
                    val r = Color.red(c)
                    val g = Color.green(c)
                    val b = Color.blue(c)
                    val maxChannel = maxOf(r, g, b)
                    if (maxChannel <= 85) {
                        val a = (Color.alpha(c) * (maxChannel / 85f)).toInt().coerceIn(0, 255)
                        pixels[idx] = Color.argb(a, r, g, b)
                    }
                }
            }
        }

        bitmap.setPixels(pixels, 0, width, 0, 0, width, height)
    }

    private fun isDarkOuterPixel(pixel: Int): Boolean {
        val a = Color.alpha(pixel)
        if (a <= 15) return true
        val r = Color.red(pixel)
        val g = Color.green(pixel)
        val b = Color.blue(pixel)
        return r <= 52 && g <= 52 && b <= 52
    }
}
