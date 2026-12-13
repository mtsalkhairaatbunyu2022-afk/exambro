package com.example

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import android.view.Display
import android.view.accessibility.AccessibilityManager
import java.io.BufferedReader
import java.io.File
import java.io.FileReader
import java.io.InputStreamReader

data class BypassAppInfo(
    val name: String,
    val packageName: String,
    val category: String
)

data class PreExamSecurityReport(
    val isAllowedToStartExam: Boolean,
    val blockingReasons: List<String>,
    val environmentViolations: List<String>,
    val detectedBypassApps: List<BypassAppInfo>,
    val suspiciousDisplays: List<String>
)

object AntiCheatEngine {

    @Volatile
    private var cachedRooted: Boolean? = null

    @Volatile
    private var cachedEmulator: Boolean? = null

    @Volatile
    private var cachedVirtualSpace: Boolean? = null

    private val virtualSpacePathMarkers = listOf(
        "parallel",
        "dualspace",
        "dual_app",
        "dualapp",
        "vmos",
        "virtualapp",
        "virtualxposed",
        "x8sandbox",
        "f1vm",
        "twoyi",
        "lbe_parallel",
        "dkplugin",
        "excelliance",
        "multiapp",
        "cloneapp",
        "appcloner",
        "blackbox",
        "gspace",
        "ludashi"
    )

    private val hookMemoryMarkers = listOf(
        "frida",
        "xposed",
        "lsposed",
        "edxposed",
        "substrate",
        "virtualapp",
        "libepic",
        "libwhale",
        "sandhook",
        "pine"
    )

    private val bypassAppCatalog = listOf(
        // AI & Homework Solvers
        BypassAppInfo("ChatGPT", "com.openai.chatgpt", "AI"),
        BypassAppInfo("Copilot", "com.microsoft.copilot", "AI"),
        BypassAppInfo("Perplexity", "ai.perplexity.app.android", "AI"),
        BypassAppInfo("Gemini", "com.google.android.apps.bard", "AI"),
        BypassAppInfo("Claude", "com.anthropic.claude", "AI"),
        BypassAppInfo("Brainly", "co.brainly", "AI"),
        BypassAppInfo("Quora", "com.quora.android", "AI"),
        BypassAppInfo("Meta AI", "com.meta.ai", "AI"),
        // App Cloners & Virtual Space
        BypassAppInfo("Parallel Space", "com.lbe.parallel.intl", "Kloner / Ruang Virtual"),
        BypassAppInfo("Parallel Space 64Bit", "com.lbe.parallel.intl.arm64", "Kloner / Ruang Virtual"),
        BypassAppInfo("Parallel Space Lite", "com.parallel.space.lite", "Kloner / Ruang Virtual"),
        BypassAppInfo("Dual Space", "com.ludashi.dualspace", "Kloner / Ruang Virtual"),
        BypassAppInfo("Dual Space Lite", "com.dual.dualspace", "Kloner / Ruang Virtual"),
        BypassAppInfo("Dual Aid", "com.excelliance.dualaid", "Kloner / Ruang Virtual"),
        BypassAppInfo("Super Clone", "com.polestar.super.clone", "Kloner / Ruang Virtual"),
        BypassAppInfo("Clone App", "com.cloneapp.parallelspace.dualspace", "Kloner / Ruang Virtual"),
        BypassAppInfo("App Cloner", "com.applisto.appcloner", "Kloner / Ruang Virtual"),
        BypassAppInfo("DK Plugin / Cloner", "com.bly.dkplat", "Kloner / Ruang Virtual"),
        BypassAppInfo("VMOS Pro", "com.vmos.pro", "Kloner / Ruang Virtual"),
        BypassAppInfo("VMOS Lite", "com.vmos.lit", "Kloner / Ruang Virtual"),
        BypassAppInfo("VMOS", "com.vmos.ggp", "Kloner / Ruang Virtual"),
        BypassAppInfo("X8 Sandbox", "com.x8zs.sandbox", "Kloner / Ruang Virtual"),
        BypassAppInfo("F1 VM", "com.f1player", "Kloner / Ruang Virtual"),
        BypassAppInfo("Gspace", "com.gspace.android", "Kloner / Ruang Virtual"),
        BypassAppInfo("VirtualXposed", "io.va.exposed", "Kloner / Ruang Virtual"),
        BypassAppInfo("LSPosed", "org.lsposed.manager", "Kloner / Ruang Virtual"),
        BypassAppInfo("BlackBox64", "top.niunaijun.blackboxa64", "Kloner / Ruang Virtual"),
        BypassAppInfo("BlackBox32", "top.niunaijun.blackboxa32", "Kloner / Ruang Virtual"),
        // Root Managers
        BypassAppInfo("Magisk", "com.topjohnwu.magisk", "Akses Root"),
        BypassAppInfo("KernelSU", "me.weishu.kernelsu", "Akses Root"),
        BypassAppInfo("APatch", "me.bmax.apatch", "Akses Root"),
        // Floating Windows, Assistive Touch & Remote Mirroring
        BypassAppInfo("Floating Apps", "com.lwi.android.flapps", "Tombol / Jendela Melayang"),
        BypassAppInfo("Floating Apps Full", "com.lwi.android.flappsfull", "Tombol / Jendela Melayang"),
        BypassAppInfo("Floating Browser", "com.apps.floatingbrowser", "Tombol / Jendela Melayang"),
        BypassAppInfo("AirBrowser Floating", "com.myboyfriendisageek.airbrowser", "Tombol / Jendela Melayang"),
        BypassAppInfo("FooView Floating Ball", "com.fooview.android.fooview", "Tombol / Jendela Melayang"),
        BypassAppInfo("Assistive Touch", "com.luutinhit.assistivetouch", "Tombol / Jendela Melayang"),
        BypassAppInfo("EasyTouch", "com.easytouch.assistivetouch", "Tombol / Jendela Melayang"),
        BypassAppInfo("Floating Notes", "com.mishka.floatingnotes", "Tombol / Jendela Melayang"),
        BypassAppInfo("AirDroid", "com.sand.airdroid", "Remote / Mirroring"),
        BypassAppInfo("TeamViewer QuickSupport", "com.teamviewer.quicksupport.market", "Remote / Mirroring"),
        BypassAppInfo("AnyDesk", "com.anydesk.anydeskandroid", "Remote / Mirroring"),
        BypassAppInfo("ApowerMirror", "com.apowersoft.mirror", "Remote / Mirroring")
    )

    // Root / Magisk / KernelSU Detection
    fun isDeviceRooted(): Boolean {
        cachedRooted?.let { return it }
        val paths = arrayOf(
            "/system/app/Superuser.apk",
            "/sbin/su",
            "/system/bin/su",
            "/system/xbin/su",
            "/data/local/xbin/su",
            "/data/local/bin/su",
            "/system/sd/xbin/su",
            "/system/bin/failsafe/su",
            "/data/local/su",
            "/su/bin/su",
            "/system/bin/.ext/.su",
            "/system/xbin/daemonsu",
            "/sbin/.magisk",
            "/data/adb/magisk",
            "/data/adb/ksu",
            "/data/adb/ap"
        )
        var detected = false
        for (path in paths) {
            try {
                if (File(path).exists()) {
                    detected = true
                    break
                }
            } catch (_: Throwable) {
            }
        }
        if (!detected) {
            detected = checkRootMethod2() || checkRootMethod3()
        }
        cachedRooted = detected
        return detected
    }

    private fun checkRootMethod2(): Boolean {
        val buildTags = Build.TAGS
        return buildTags != null && buildTags.contains("test-keys")
    }

    private fun checkRootMethod3(): Boolean {
        val whichBinary = File("/system/xbin/which")
        if (!whichBinary.exists()) return false
        var process: java.lang.Process? = null
        return try {
            process = Runtime.getRuntime().exec(arrayOf("/system/xbin/which", "su"))
            val reader = BufferedReader(InputStreamReader(process.inputStream))
            reader.readLine() != null
        } catch (_: Throwable) {
            false
        } finally {
            process?.destroy()
        }
    }

    // Developer Options & USB Debugging Detection (Dinonaktifkan sesuai permintaan pengguna)
    fun isDeveloperOptionsEnabled(context: Context): Boolean {
        return false
    }

    fun isAdbEnabled(context: Context): Boolean {
        return false
    }

    // Emulator Detection (Basic)
    fun isEmulator(): Boolean {
        cachedEmulator?.let { return it }
        val detected = (Build.FINGERPRINT.startsWith("generic")
                || Build.FINGERPRINT.startsWith("unknown")
                || Build.MODEL.contains("google_sdk")
                || Build.MODEL.contains("Emulator")
                || Build.MODEL.contains("Android SDK built for x86")
                || Build.MANUFACTURER.contains("Genymotion")
                || (Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic"))
                || "google_sdk" == Build.PRODUCT)
        cachedEmulator = detected
        return detected
    }

    // Virtual Space / App Cloner / Hooking Framework Detection
    fun isRunningInVirtualSpace(context: Context): Boolean {
        cachedVirtualSpace?.let { return it }

        var detected = false
        try {
            val filesPath = context.filesDir?.absolutePath?.lowercase().orEmpty()
            if (virtualSpacePathMarkers.any { filesPath.contains(it) }) {
                detected = true
            }

            if (!detected) {
                val userId = android.os.Process.myUid() / 100000
                // Common OEM Dual Apps / Second Space clone UIDs (Xiaomi 999, Samsung Dual Messenger 95)
                if (userId == 999 || userId == 95) {
                    detected = true
                }
            }

            if (!detected) {
                val hookClasses = arrayOf(
                    "de.robv.android.xposed.XposedBridge",
                    "com.saurik.substrate.MS",
                    "io.virtualapp.VApp"
                )
                for (cls in hookClasses) {
                    try {
                        Class.forName(cls)
                        detected = true
                        break
                    } catch (_: Throwable) {
                    }
                }
            }

            if (!detected) {
                val mapsFile = File("/proc/self/maps")
                if (mapsFile.exists() && mapsFile.canRead()) {
                    BufferedReader(FileReader(mapsFile)).use { reader ->
                        var line = reader.readLine()
                        var count = 0
                        while (line != null && count < 1500) {
                            val lowerLine = line.lowercase()
                            if (hookMemoryMarkers.any { lowerLine.contains(it) }) {
                                detected = true
                                break
                            }
                            line = reader.readLine()
                            count++
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        }

        cachedVirtualSpace = detected
        return detected
    }

    fun getDetectedBypassApps(context: Context): List<BypassAppInfo> {
        val pm = context.packageManager
        val found = mutableListOf<BypassAppInfo>()
        for (app in bypassAppCatalog) {
            try {
                pm.getPackageInfo(app.packageName, 0)
                found.add(app)
            } catch (_: PackageManager.NameNotFoundException) {
            } catch (_: Throwable) {
            }
        }
        return found
    }

    fun getSuspiciousDisplays(context: Context): List<String> {
        val suspicious = mutableListOf<String>()
        try {
            val dm = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return emptyList()
            val displays = dm.displays ?: return emptyList()
            for (display in displays) {
                if (display.displayId == Display.DEFAULT_DISPLAY) continue
                val isPresentation = (display.flags and Display.FLAG_PRESENTATION) != 0
                val isOff = display.state == Display.STATE_OFF
                if (!isOff || isPresentation) {
                    val label = display.name?.takeIf { it.isNotBlank() } ?: "Layar Tambahan #${display.displayId}"
                    suspicious.add(label)
                }
            }
        } catch (_: Throwable) {
        }
        return suspicious
    }

    fun isInMultiWindowOrPip(activity: Activity?): Boolean {
        if (activity == null) return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            activity.isInMultiWindowMode || activity.isInPictureInPictureMode
        } else {
            false
        }
    }

    private val allowedSystemScreenReaderPackages = setOf(
        "com.google.android.marvin.talkback",
        "com.samsung.android.accessibility.talkback",
        "com.android.talkback",
        "com.android.switchaccess"
    )

    fun getActiveThirdPartyAccessibilityServices(context: Context): List<String> {
        val activeServices = mutableListOf<String>()
        try {
            val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
                ?: return emptyList()
            val pm = context.packageManager
            val enabledList = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
                ?: return emptyList()
            for (info in enabledList) {
                val serviceInfo = info.resolveInfo?.serviceInfo ?: continue
                val pkg = serviceInfo.packageName ?: continue
                if (pkg == context.packageName || pkg in allowedSystemScreenReaderPackages) continue
                val appInfo = serviceInfo.applicationInfo
                val isSystemApp = appInfo != null && (
                    (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0 ||
                    (appInfo.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
                )
                if (!isSystemApp) {
                    val label = try {
                        serviceInfo.loadLabel(pm).toString().takeIf { it.isNotBlank() } ?: pkg
                    } catch (_: Throwable) {
                        pkg
                    }
                    activeServices.add(label)
                }
            }
        } catch (_: Throwable) {
        }
        return activeServices.distinct()
    }

    fun isBluetoothAudioDeviceType(type: Int): Boolean {
        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
            return true
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                type == AudioDeviceInfo.TYPE_BLE_SPEAKER ||
                type == AudioDeviceInfo.TYPE_BLE_BROADCAST
            ) {
                return true
            }
        }
        return false
    }

    fun isWiredHeadsetDeviceType(type: Int): Boolean {
        return type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
            type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
            type == AudioDeviceInfo.TYPE_USB_HEADSET ||
            type == AudioDeviceInfo.TYPE_USB_DEVICE
    }

    fun getConnectedAudioDevices(context: Context): List<String> {
        val detected = mutableListOf<String>()
        try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return emptyList()
            val outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
            for (device in outputs) {
                if (isBluetoothAudioDeviceType(device.type)) {
                    val name = device.productName?.toString()?.trim()?.takeIf { it.isNotBlank() }
                        ?: "Headset / Audio Bluetooth"
                    detected.add(name)
                } else if (isWiredHeadsetDeviceType(device.type)) {
                    val name = device.productName?.toString()?.trim()?.takeIf { it.isNotBlank() }
                        ?: "Headset / Jack Audio Kabel"
                    detected.add(name)
                }
            }
            @Suppress("DEPRECATION")
            if (am.isWiredHeadsetOn && detected.none { it.contains("Kabel", ignoreCase = true) || it.contains("Jack", ignoreCase = true) }) {
                detected.add("Colokan Jack Audio / Earphone Kabel")
            }
        } catch (_: Throwable) {
        }
        return detected.distinct()
    }

    fun getConnectedBluetoothAudioDevices(context: Context): List<String> {
        return getConnectedAudioDevices(context)
    }

    fun scanEnvironment(context: Context, activity: Activity? = null): List<String> {
        val violations = mutableListOf<String>()
        if (isDeviceRooted()) violations.add("Perangkat Root / Magisk Terdeteksi")
        if (isRunningInVirtualSpace(context)) violations.add("Aplikasi Kloner / Ruang Virtual Terdeteksi")
        if (isEmulator()) violations.add("Lingkungan Emulator Terdeteksi")
        val displays = getSuspiciousDisplays(context)
        if (displays.isNotEmpty()) {
            violations.add("Layar Ganda / Screen Mirroring Aktif (${displays.joinToString()})")
        }
        val a11yServices = getActiveThirdPartyAccessibilityServices(context)
        if (a11yServices.isNotEmpty()) {
            violations.add("Layanan Aksesibilitas / Tombol Melayang Aktif (${a11yServices.joinToString()})")
        }
        val btAudio = getConnectedBluetoothAudioDevices(context)
        if (btAudio.isNotEmpty()) {
            violations.add("Headset / Audio Bluetooth Terhubung (${btAudio.joinToString()})")
        }
        if (isInMultiWindowOrPip(activity)) {
            violations.add("Mode Layar Terpisah (Split-Screen) Aktif")
        }
        return violations
    }

    fun scanPreExamSecurity(context: Context, activity: Activity? = null): PreExamSecurityReport {
        val envViolations = scanEnvironment(context, activity)
        val bypassApps = getDetectedBypassApps(context)
        val displays = getSuspiciousDisplays(context)
        val a11yServices = getActiveThirdPartyAccessibilityServices(context)
        val btAudio = getConnectedBluetoothAudioDevices(context)

        val blockingReasons = mutableListOf<String>()
        if (isDeviceRooted()) {
            blockingReasons.add("Perangkat terdeteksi dalam kondisi Root / Magisk.")
        }
        if (isRunningInVirtualSpace(context)) {
            blockingReasons.add("Aplikasi dijalankan melalui Ruang Virtual / App Cloner. Pasang dan buka Exambro langsung dari sistem utama HP.")
        }
        if (isEmulator()) {
            blockingReasons.add("Aplikasi tidak diizinkan dijalankan melalui Emulator.")
        }
        if (displays.isNotEmpty()) {
            blockingReasons.add("Terdeteksi layar tambahan / screen mirroring (${displays.joinToString()}). Matikan Cast / layar eksternal sebelum ujian.")
        }
        if (a11yServices.isNotEmpty()) {
            blockingReasons.add("Layanan Aksesibilitas / tombol melayang pihak ketiga sedang aktif (${a11yServices.joinToString()}). Matikan di Pengaturan -> Aksesibilitas sebelum ujian.")
        }
        if (btAudio.isNotEmpty()) {
            blockingReasons.add("Headset atau perangkat audio Bluetooth terdeteksi terhubung (${btAudio.joinToString()}). Putuskan koneksi Bluetooth dan lepas headset agar suara peringatan pengawas terdengar jelas.")
        }
        if (isInMultiWindowOrPip(activity)) {
            blockingReasons.add("Mode layar terpisah (Split-Screen) sedang aktif. Kembalikan ke layar penuh.")
        }
        if (bypassApps.isNotEmpty()) {
            val groupedNames = bypassApps.joinToString(", ") { "${it.name} (${it.category})" }
            blockingReasons.add("Aplikasi terlarang terpasang di perangkat: $groupedNames. Hapus terlebih dahulu sebelum memulai ujian.")
        }

        return PreExamSecurityReport(
            isAllowedToStartExam = blockingReasons.isEmpty(),
            blockingReasons = blockingReasons,
            environmentViolations = envViolations,
            detectedBypassApps = bypassApps,
            suspiciousDisplays = displays
        )
    }
}
