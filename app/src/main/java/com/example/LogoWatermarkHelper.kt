package com.example

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.annotation.DrawableRes

object LogoWatermarkHelper {

    @Volatile
    private var cachedResId: Int = 0

    @Volatile
    private var cachedBitmap: Bitmap? = null

    /**
     * Loads a drawable bitmap and removes its outer dark/black background via
     * edge-seeded flood fill so only the emblem remains when drawn as a watermark.
     */
    fun createTransparentWatermarkBitmap(
        context: Context,
        @DrawableRes resId: Int = R.drawable.ic_launcher_alkhairaat
    ): Bitmap? {
        val existing = cachedBitmap
        if (existing != null && !existing.isRecycled && cachedResId == resId) {
            return existing
        }

        val boundsOptions = BitmapFactory.Options().apply {
            inJustDecodeBounds = true
        }
        BitmapFactory.decodeResource(context.resources, resId, boundsOptions)

        var sampleSize = 1
        val maxDim = maxOf(boundsOptions.outWidth, boundsOptions.outHeight)
        if (maxDim > 512) {
            while (maxDim / (sampleSize * 2) >= 384) {
                sampleSize *= 2
            }
        }

        val options = BitmapFactory.Options().apply {
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inSampleSize = sampleSize
        }
        val decoded = BitmapFactory.decodeResource(context.resources, resId, options) ?: return null

        // Main app icon drawable already has crisp transparent corners and vibrant glass colors
        if (resId == R.drawable.ic_launcher_alkhairaat) {
            cachedResId = resId
            cachedBitmap = decoded
            return decoded
        }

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
        val trimmed = trimTransparentBounds(mutable)
        cachedResId = resId
        cachedBitmap = trimmed
        return trimmed
    }

    private fun trimTransparentBounds(bitmap: Bitmap): Bitmap {
        val width = bitmap.width
        val height = bitmap.height
        if (width <= 0 || height <= 0) return bitmap

        val pixels = IntArray(width * height)
        bitmap.getPixels(pixels, 0, width, 0, 0, width, height)

        var minX = width
        var minY = height
        var maxX = -1
        var maxY = -1

        for (y in 0 until height) {
            val rowOffset = y * width
            for (x in 0 until width) {
                if (Color.alpha(pixels[rowOffset + x]) > 8) {
                    if (x < minX) minX = x
                    if (x > maxX) maxX = x
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
        }

        if (maxX < minX || maxY < minY) return bitmap
        val croppedWidth = maxX - minX + 1
        val croppedHeight = maxY - minY + 1
        if (croppedWidth == width && croppedHeight == height) return bitmap

        val cropped = Bitmap.createBitmap(bitmap, minX, minY, croppedWidth, croppedHeight)
        if (cropped !== bitmap) {
            bitmap.recycle()
        }
        return cropped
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

        enhanceWatermarkColors(pixels)
        bitmap.setPixels(pixels, 0, width, 0, 0, width, height)
    }

    private fun enhanceWatermarkColors(pixels: IntArray) {
        val hsv = FloatArray(3)
        for (i in pixels.indices) {
            val c = pixels[i]
            val a = Color.alpha(c)
            if (a == 0) continue

            val r = Color.red(c)
            val g = Color.green(c)
            val b = Color.blue(c)
            Color.RGBToHSV(r, g, b, hsv)

            val sat = hsv[1]
            if (sat > 0.15f) {
                hsv[1] = (sat * 1.45f).coerceIn(0f, 1f)
                val hue = hsv[0]
                if (hue in 40f..75f) {
                    // Shift bright neon yellow toward richer golden-yellow so it stays visible over white forms
                    hsv[0] = (hue - 8f).coerceAtLeast(36f)
                    hsv[2] = (hsv[2] * 0.86f).coerceIn(0f, 1f)
                } else if (hue in 85f..165f) {
                    // Deepen green slightly for vibrant emerald contrast
                    hsv[2] = (hsv[2] * 0.90f).coerceIn(0f, 1f)
                }
                pixels[i] = Color.HSVToColor(a, hsv)
            }
        }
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
