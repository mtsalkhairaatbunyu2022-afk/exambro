package com.example

import android.app.Activity
import android.os.Bundle
import android.view.WindowManager
import android.view.KeyEvent
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import android.Manifest
import android.content.pm.PackageManager
import android.speech.tts.TextToSpeech
import java.util.Locale
import android.graphics.Bitmap
import android.media.AudioManager
import android.content.Context
import android.media.ToneGenerator
import android.content.Intent
import android.net.Uri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.platform.LocalLifecycleOwner
import android.content.pm.ApplicationInfo
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Person
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.foundation.border
import androidx.compose.animation.core.*
import android.content.ClipboardManager
import android.content.ClipData
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontStyle
import android.webkit.JavascriptInterface
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.os.BatteryManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.compose.ui.unit.sp
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import com.example.ui.theme.MyApplicationTheme

class MainActivity : ComponentActivity() {

    private var tts: TextToSpeech? = null
    private var isTtsInitialized = false
    private var isTtsInitializing = false
    private var hasTriedSystemDefaultFallback = false
    private var ttsRecoveryCount = 0
    private var welcomeRetryCount = 0
    private var hasPlayedWelcomeThisSession = false
    private var leftAppToBackground = false
    private var isWelcomeAttemptInFlight = false
    private var activeWelcomeUtteranceId: String? = null
    private var activeExitUtteranceId: String? = null
    private var onExitSpeechCompleted: (() -> Unit)? = null
    private var activeTtsPitch: Float = TtsVoiceHelper.SHIFTED_MALE_PITCH
    private var activeTtsSpeechRate: Float = TtsVoiceHelper.MALE_SPEECH_RATE
    private var ttsInitTimeoutRunnable: Runnable? = null
    private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val pendingSpeechQueue = java.util.Collections.synchronizedList(mutableListOf<Pair<String, Int>>())

    companion object {
        private const val KEY_WELCOME_PLAYED = "key_welcome_played"
        private const val KEY_WELCOME_CONFIG_CHANGE = "key_welcome_config_change"
        var isExamActive by mutableStateOf(false)
        var isExamDialogOpen by mutableStateOf(false)
        var violationCount by mutableStateOf(0)
        var hasCheatedLockout by mutableStateOf(false)
        var showWarningDialog by mutableStateOf(false)
        var lastViolationReason by mutableStateOf("")
        var instance: MainActivity? = null
        private var lastViolationEventMs: Long = 0L
        private var lastViolationSpeechMs: Long = 0L

        fun triggerViolation(reason: String) {
            if (!isExamActive) return
            val now = System.currentTimeMillis()
            lastViolationReason = reason
            if (now - lastViolationEventMs > 1200L) {
                lastViolationEventMs = now
                violationCount++
            }
            
            // Force maximum volume and speak loud warning so supervisor hears when student leaves exam
            instance?.forceMaxVolume()
            if (now - lastViolationSpeechMs > 1500L) {
                lastViolationSpeechMs = now
                instance?.speak("Peringatan! Siswa keluar dari ujian!", TextToSpeech.QUEUE_FLUSH)
            }
            
            // Unlimited attempts allowed (no permanent lockout), only show warning dialog
            showWarningDialog = true
        }
    }

    fun forceMaxVolume() {
        try {
            val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            try {
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                    val speaker = audioManager.availableCommunicationDevices.firstOrNull {
                        it.type == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                    }
                    if (speaker != null) {
                        audioManager.setCommunicationDevice(speaker)
                    } else {
                        audioManager.clearCommunicationDevice()
                    }
                }
                @Suppress("DEPRECATION")
                if (audioManager.isBluetoothScoOn) {
                    audioManager.stopBluetoothSco()
                    audioManager.isBluetoothScoOn = false
                }
                @Suppress("DEPRECATION")
                audioManager.isSpeakerphoneOn = true
            } catch (_: Exception) {
            }
            val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, maxVol, 0)
            
            // Request audio focus transiently to ensure TTS sound plays loudly on all Android versions
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                val focusRequest = android.media.AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(
                        android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                    .build()
                audioManager.requestAudioFocus(focusRequest)
            } else {
                @Suppress("DEPRECATION")
                audioManager.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun initTts(forceRecreate: Boolean = false, useSystemDefault: Boolean = false) {
        if (isTtsInitializing && !forceRecreate) return
        isTtsInitializing = true

        ttsInitTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        ttsInitTimeoutRunnable = null

        if (forceRecreate) {
            isTtsInitialized = false
            try {
                tts?.stop()
                tts?.shutdown()
            } catch (_: Exception) {
            }
            tts = null
        }

        var createdTts: TextToSpeech? = null
        val listener = TextToSpeech.OnInitListener { status ->
            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                if (createdTts != null && tts !== createdTts) return@post

                ttsInitTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
                ttsInitTimeoutRunnable = null
                isTtsInitializing = false

                if (status == TextToSpeech.SUCCESS) {
                    ttsRecoveryCount = 0

                val indonesianLocales = listOf(
                    Locale("id", "ID"),
                    Locale("id"),
                    Locale("in", "ID"),
                    Locale("in"),
                    Locale.getDefault(),
                    Locale.US
                )
                for (loc in indonesianLocales) {
                    try {
                        val res = tts?.setLanguage(loc)
                        if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
                            break
                        }
                    } catch (e: Exception) {
                        e.printStackTrace()
                    }
                }

                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
                    try {
                        val attrs = android.media.AudioAttributes.Builder()
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                            .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                            .build()
                        tts?.setAudioAttributes(attrs)
                    } catch (e: Exception) {
                        e.printStackTrace()
                    }
                }

                try {
                    val selection = TtsVoiceHelper.selectMaleIndonesianVoice(tts?.voices)
                    activeTtsPitch = selection.pitch
                    activeTtsSpeechRate = selection.speechRate
                    if (selection.voice != null) {
                        tts?.voice = selection.voice
                    }
                } catch (_: Exception) {
                    activeTtsPitch = TtsVoiceHelper.SHIFTED_MALE_PITCH
                    activeTtsSpeechRate = TtsVoiceHelper.MALE_SPEECH_RATE
                }

                try {
                    tts?.setPitch(activeTtsPitch)
                    tts?.setSpeechRate(activeTtsSpeechRate)
                } catch (e: Exception) {
                    e.printStackTrace()
                }

                try {
                    tts?.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {
                            mainHandler.post {
                                if (utteranceId != null && utteranceId == activeWelcomeUtteranceId) {
                                    hasPlayedWelcomeThisSession = true
                                    isWelcomeAttemptInFlight = false
                                }
                            }
                        }
                        override fun onDone(utteranceId: String?) {
                            mainHandler.post {
                                if (utteranceId != null && utteranceId == activeWelcomeUtteranceId) {
                                    hasPlayedWelcomeThisSession = true
                                    isWelcomeAttemptInFlight = false
                                }
                                if (utteranceId != null && utteranceId == activeExitUtteranceId) {
                                    activeExitUtteranceId = null
                                    val callback = onExitSpeechCompleted
                                    onExitSpeechCompleted = null
                                    callback?.invoke()
                                }
                            }
                        }
                        @Deprecated("Deprecated in Java")
                        override fun onError(utteranceId: String?) {
                            mainHandler.post {
                                handleWelcomeUtteranceError(utteranceId)
                                if (utteranceId != null && utteranceId == activeExitUtteranceId) {
                                    activeExitUtteranceId = null
                                    val callback = onExitSpeechCompleted
                                    onExitSpeechCompleted = null
                                    callback?.invoke()
                                }
                            }
                        }
                        override fun onError(utteranceId: String?, errorCode: Int) {
                            mainHandler.post {
                                handleWelcomeUtteranceError(utteranceId)
                                if (utteranceId != null && utteranceId == activeExitUtteranceId) {
                                    activeExitUtteranceId = null
                                    val callback = onExitSpeechCompleted
                                    onExitSpeechCompleted = null
                                    callback?.invoke()
                                }
                            }
                        }
                    })
                } catch (_: Exception) {
                }

                    isTtsInitialized = true

                    // Drain queued violation/other speeches once TTS is initialized
                    val speechesToRun = synchronized(pendingSpeechQueue) {
                        val copy = pendingSpeechQueue.toList()
                        pendingSpeechQueue.clear()
                        copy
                    }
                    for ((speechText, mode) in speechesToRun) {
                        speakInternal(speechText, mode)
                    }

                    // If initial welcome hasn't played yet in this session, trigger once warm
                    if (!hasPlayedWelcomeThisSession && !isExamActive) {
                        mainHandler.postDelayed({
                            tryPlayWelcomeGreeting()
                        }, 250L)
                    }
                } else if (!useSystemDefault && !hasTriedSystemDefaultFallback) {
                    hasTriedSystemDefaultFallback = true
                    initTts(forceRecreate = true, useSystemDefault = true)
                }
            }
        }

        try {
            createdTts = if (!useSystemDefault) {
                try {
                    TextToSpeech(applicationContext, listener, "com.google.android.tts")
                } catch (_: Exception) {
                    hasTriedSystemDefaultFallback = true
                    TextToSpeech(applicationContext, listener)
                }
            } else {
                TextToSpeech(applicationContext, listener)
            }
            tts = createdTts

            if (!useSystemDefault && !hasTriedSystemDefaultFallback) {
                val timeoutRunnable = Runnable {
                    if (isTtsInitializing && !isTtsInitialized && !isFinishing && !isDestroyed && !hasTriedSystemDefaultFallback) {
                        hasTriedSystemDefaultFallback = true
                        initTts(forceRecreate = true, useSystemDefault = true)
                    }
                }
                ttsInitTimeoutRunnable = timeoutRunnable
                mainHandler.postDelayed(timeoutRunnable, 2500L)
            }
        } catch (e: Exception) {
            isTtsInitializing = false
            e.printStackTrace()
        }
    }

    private fun handleWelcomeUtteranceError(utteranceId: String?) {
        if (utteranceId != null && utteranceId == activeWelcomeUtteranceId) {
            isWelcomeAttemptInFlight = false
            if (welcomeRetryCount < 2) {
                welcomeRetryCount++
                mainHandler.postDelayed({
                    if (!isExamActive && !isFinishing && !isDestroyed && !hasPlayedWelcomeThisSession) {
                        hasTriedSystemDefaultFallback = true
                        initTts(forceRecreate = true, useSystemDefault = true)
                    }
                }, 300L)
            }
        }
    }

    private fun tryPlayWelcomeGreeting() {
        if (hasPlayedWelcomeThisSession || isWelcomeAttemptInFlight || isExamActive || isFinishing || isDestroyed) return
        if (!lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return

        if (isTtsInitialized && tts != null) {
            val utteranceId = "ExambroWelcome_${System.currentTimeMillis()}"
            activeWelcomeUtteranceId = utteranceId
            isWelcomeAttemptInFlight = true
            speakInternal("Selamat datang", TextToSpeech.QUEUE_FLUSH, utteranceId)

            mainHandler.postDelayed({
                if (isWelcomeAttemptInFlight && activeWelcomeUtteranceId == utteranceId) {
                    val stillSpeaking = try {
                        tts?.isSpeaking == true
                    } catch (_: Exception) {
                        false
                    }
                    isWelcomeAttemptInFlight = false
                    if (stillSpeaking) {
                        hasPlayedWelcomeThisSession = true
                    } else if (welcomeRetryCount < 2 && !isExamActive && !isFinishing && !isDestroyed) {
                        welcomeRetryCount++
                        hasTriedSystemDefaultFallback = true
                        initTts(forceRecreate = true, useSystemDefault = true)
                    }
                }
            }, 1800L)
        } else if (!isTtsInitializing) {
            initTts(forceRecreate = true, useSystemDefault = hasTriedSystemDefaultFallback)
        }
    }

    fun markExamEnteredInSession() {
        hasPlayedWelcomeThisSession = true
        leftAppToBackground = false
        isWelcomeAttemptInFlight = false
    }

    fun speakExitAndClose() {
        hasPlayedWelcomeThisSession = true
        isExamActive = false
        isExamDialogOpen = false

        var finished = false
        val closeApp = Runnable {
            if (finished || isFinishing || isDestroyed) return@Runnable
            finished = true
            activeExitUtteranceId = null
            onExitSpeechCompleted = null
            try {
                stopLockTask()
            } catch (_: Exception) {
            }
            try {
                finishAndRemoveTask()
            } catch (_: Exception) {
                finish()
            }
        }

        if (isTtsInitialized && tts != null) {
            val utteranceId = "ExambroExit_${System.currentTimeMillis()}"
            activeExitUtteranceId = utteranceId
            onExitSpeechCompleted = {
                mainHandler.postDelayed(closeApp, 150L)
            }
            speakInternal("Anda keluar dari ujian", TextToSpeech.QUEUE_FLUSH, utteranceId)
            mainHandler.postDelayed(closeApp, 2400L)
        } else {
            mainHandler.postDelayed(closeApp, 150L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        instance = this
        ttsRecoveryCount = 0
        welcomeRetryCount = 0
        hasTriedSystemDefaultFallback = false
        leftAppToBackground = false
        isWelcomeAttemptInFlight = false
        hasPlayedWelcomeThisSession = false

        synchronized(pendingSpeechQueue) {
            pendingSpeechQueue.clear()
        }
        initTts(forceRecreate = true)

        // Note: FLAG_SECURE is applied only when entering ActiveExamScreen so the main menu renders normally in Preview
        enableEdgeToEdge()
        setContent {
            MyApplicationTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    SecureExamApp()
                }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(KEY_WELCOME_PLAYED, hasPlayedWelcomeThisSession)
        outState.putBoolean(KEY_WELCOME_CONFIG_CHANGE, isChangingConfigurations)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations && !isExamActive) {
            leftAppToBackground = true
        }
    }

    override fun onStart() {
        super.onStart()
        if (!isExamActive) {
            hasPlayedWelcomeThisSession = false
            isWelcomeAttemptInFlight = false
        }
    }

    override fun onRestart() {
        super.onRestart()
        if (leftAppToBackground && !isExamActive) {
            leftAppToBackground = false
            if (!isTtsInitialized && !isTtsInitializing) {
                initTts(forceRecreate = true, useSystemDefault = hasTriedSystemDefaultFallback)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (!hasPlayedWelcomeThisSession && !isExamActive) {
            mainHandler.postDelayed({
                tryPlayWelcomeGreeting()
            }, 350L)
        }
        if (isExamActive && !hasCheatedLockout) {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                try {
                    window?.setHideOverlayWindows(true)
                } catch (_: Exception) {}
            }
            if (AntiCheatEngine.isInMultiWindowOrPip(this)) {
                triggerViolation("Mode Layar Terpisah (Split-Screen / PiP) terdeteksi saat ujian!")
            } else if (AntiCheatEngine.getSuspiciousDisplays(this).isNotEmpty()) {
                triggerViolation("Terdeteksi layar tambahan / screen mirroring saat ujian!")
            } else if (AntiCheatEngine.getActiveThirdPartyAccessibilityServices(this).isNotEmpty()) {
                triggerViolation("Layanan Aksesibilitas / Tombol Melayang pihak ketiga aktif saat ujian!")
            } else if (AntiCheatEngine.getConnectedBluetoothAudioDevices(this).isNotEmpty()) {
                triggerViolation("Terdeteksi Headset / Jack Audio kabel atau Bluetooth terhubung saat ujian! Cabut jack/headset dan matikan Bluetooth.")
            }
        }
    }

    override fun onMultiWindowModeChanged(
        isInMultiWindowMode: Boolean,
        newConfig: android.content.res.Configuration
    ) {
        super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig)
        if (isExamActive && isInMultiWindowMode && !hasCheatedLockout) {
            triggerViolation("Mencoba membuka mode Layar Terpisah (Split-Screen / Multi-Window)!")
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: android.content.res.Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        if (isExamActive && isInPictureInPictureMode && !hasCheatedLockout) {
            triggerViolation("Mencoba membuka mode Picture-in-Picture saat ujian!")
        }
    }

    fun speak(text: String, queueMode: Int = TextToSpeech.QUEUE_FLUSH) {
        if (text.isBlank()) return
        if (isTtsInitialized && tts != null) {
            speakInternal(text, queueMode)
        } else {
            synchronized(pendingSpeechQueue) {
                if (queueMode == TextToSpeech.QUEUE_FLUSH) {
                    pendingSpeechQueue.clear()
                }
                pendingSpeechQueue.add(Pair(text, queueMode))
            }
            if (!isTtsInitializing) {
                mainHandler.post {
                    initTts(forceRecreate = true)
                }
            }
        }
    }

    private fun speakInternal(
        text: String,
        queueMode: Int,
        utteranceId: String = "ExambroTTS_${System.currentTimeMillis()}"
    ) {
        if (android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) {
            mainHandler.post { speakInternal(text, queueMode, utteranceId) }
            return
        }
        try {
            forceMaxVolume()
            try {
                tts?.setPitch(activeTtsPitch)
                tts?.setSpeechRate(activeTtsSpeechRate)
            } catch (_: Exception) {
            }
            val result = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
                val params = android.os.Bundle()
                params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC)
                params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
                tts?.speak(text, queueMode, params, utteranceId) ?: TextToSpeech.ERROR
            } else {
                @Suppress("DEPRECATION")
                val params = HashMap<String, String>()
                params[TextToSpeech.Engine.KEY_PARAM_STREAM] = AudioManager.STREAM_MUSIC.toString()
                params[TextToSpeech.Engine.KEY_PARAM_VOLUME] = "1.0"
                @Suppress("DEPRECATION")
                tts?.speak(text, queueMode, params) ?: TextToSpeech.ERROR
            }

            if (result != TextToSpeech.SUCCESS) {
                if (utteranceId == activeWelcomeUtteranceId) {
                    isWelcomeAttemptInFlight = false
                }
                if (ttsRecoveryCount < 2) {
                    ttsRecoveryCount++
                    if (utteranceId != activeWelcomeUtteranceId) {
                        synchronized(pendingSpeechQueue) {
                            pendingSpeechQueue.clear()
                            pendingSpeechQueue.add(Pair(text, queueMode))
                        }
                    }
                    hasTriedSystemDefaultFallback = true
                    initTts(forceRecreate = true, useSystemDefault = true)
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    fun stopSpeaking() {
        try {
            tts?.stop()
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        super.onDestroy()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (e: Exception) {
            e.printStackTrace()
        }
        tts = null
        isTtsInitialized = false
        isTtsInitializing = false
        if (instance == this) {
            instance = null
        }
    }

    override fun onPause() {
        super.onPause()
        if (isExamActive && !hasCheatedLockout) {
            triggerViolation("Menekan Tombol Home / Swipe Keluar Aplikasi / Membuka Recent Apps")
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !hasPlayedWelcomeThisSession && !isExamActive) {
            mainHandler.postDelayed({
                tryPlayWelcomeGreeting()
            }, 250L)
        }
        if (isExamActive && !hasFocus && !hasCheatedLockout && !isExamDialogOpen) {
            triggerViolation("Membuka Menu Recent Apps / Aplikasi Mengambang (Floating App like ChatGPT / AI Bubble) / Menarik Status Bar")
        }
    }

    override fun onActionModeStarted(mode: android.view.ActionMode?) {
        super.onActionModeStarted(mode)
        if (isExamActive) {
            mode?.menu?.clear()
            mode?.finish()
        }
    }

    override fun dispatchTouchEvent(ev: android.view.MotionEvent?): Boolean {
        if (isExamActive && !hasCheatedLockout && !isExamDialogOpen && ev != null) {
            val isObscured = (ev.flags and android.view.MotionEvent.FLAG_WINDOW_IS_OBSCURED) != 0
            val isPartiallyObscured =
                android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q &&
                    (ev.flags and android.view.MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED) != 0
            if (isObscured || isPartiallyObscured) {
                triggerViolation("Terdeteksi tombol atau jendela melayang (Overlay) menutupi layar ujian!")
                return true
            }
        }
        return super.dispatchTouchEvent(ev)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (isExamActive) {
            val isClipboardShortcut =
                event.keyCode == KeyEvent.KEYCODE_COPY ||
                event.keyCode == KeyEvent.KEYCODE_CUT ||
                event.keyCode == KeyEvent.KEYCODE_PASTE ||
                ((event.isCtrlPressed || event.isMetaPressed) && (
                    event.keyCode == KeyEvent.KEYCODE_C ||
                    event.keyCode == KeyEvent.KEYCODE_X ||
                    event.keyCode == KeyEvent.KEYCODE_V ||
                    event.keyCode == KeyEvent.KEYCODE_A ||
                    event.keyCode == KeyEvent.KEYCODE_INSERT
                ))
            if (isClipboardShortcut) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    Toast.makeText(this, "Copy/Paste tidak diizinkan saat ujian!", Toast.LENGTH_SHORT).show()
                }
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (isExamActive && keyCode == KeyEvent.KEYCODE_BACK) {
            Toast.makeText(this, "Navigasi tidak diizinkan!", Toast.LENGTH_SHORT).show()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }
}



data class BlockedApp(val name: String, val packageName: String)

fun getDetectedBlockedApps(context: Context): List<BlockedApp> {
    return AntiCheatEngine.getDetectedBypassApps(context).map {
        BlockedApp(
            name = "${it.name} (${it.category})",
            packageName = it.packageName
        )
    }
}

@Composable
fun RunningText3D() {
    val infiniteTransition = rememberInfiniteTransition(label = "marquee")
    val offsetFraction by infiniteTransition.animateFloat(
        initialValue = 1.2f,
        targetValue = -1.2f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 21000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "offset"
    )

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp)
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
            .background(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFF0F2615), // Deep forest green
                        Color(0xFF051009)  // Dark carbon-green backplate
                    )
                )
            )
            .border(
                width = 1.5.dp,
                color = Color(0xFF2E7D32),
                shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp)
            )
            .padding(vertical = 10.dp, horizontal = 12.dp)
    ) {
        val widthPx = with(LocalDensity.current) { maxWidth.toPx() }
        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center
        ) {
            Box(
                modifier = Modifier.graphicsLayer {
                    translationX = widthPx * offsetFraction
                }
            ) {
                // Layer 3: Backmost 3D drop shadow (Deep forest dark shadow)
                Text(
                    text = "★ CBT MTs Bunyu ★",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        color = Color(0xFF050C06),
                    ),
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.offset(x = 3.dp, y = 3.dp)
                )
                // Layer 2: Main 3D thick bevel (Solid green depth)
                Text(
                    text = "★ CBT MTs Bunyu ★",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        color = Color(0xFF1B5E20),
                    ),
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.offset(x = 1.5.dp, y = 1.5.dp)
                )
                // Layer 1: Frontmost glowing 3D Text (Neon / Lime vivid highlight)
                Text(
                    text = "★ CBT MTs Bunyu ★",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        color = Color(0xFF39FF14), // True Neon Green
                        shadow = Shadow(
                            color = Color(0xFFC2FFB3),
                            offset = Offset(0f, 0f),
                            blurRadius = 6f
                        )
                    ),
                    maxLines = 1,
                    softWrap = false
                )
            }
        }
    }
}

@Composable
fun SecureExamApp() {
    var examUrl by remember { mutableStateOf<String?>(null) }
    var isClosingApp by remember { mutableStateOf(false) }

    when {
        isClosingApp -> {
            MyApplicationTheme(darkTheme = false) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = Color.White
                ) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            CircularProgressIndicator(color = Color(0xFF2E7D32))
                            Text(
                                text = "Keluar dari ujian...",
                                color = Color(0xFF1B5E20),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
        examUrl != null -> {
            MyApplicationTheme(darkTheme = false) {
                ActiveExamScreen(
                    url = examUrl!!,
                    onFinishExam = {
                        isClosingApp = true
                        examUrl = null
                        MainActivity.instance?.speakExitAndClose()
                    }
                )
            }
        }
        else -> {
            DashboardScreen(
                onStartExam = { url ->
                    MainActivity.isExamActive = true
                    MainActivity.instance?.markExamEnteredInSession()
                    examUrl = url
                }
            )
        }
    }
}

class WebAppInterface(
    private val onNameExtracted: (String) -> Unit,
    private val onPasswordExtracted: (String) -> Unit,
    private val onFormFilled: () -> Unit = {}
) {
    private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())

    @JavascriptInterface
    fun sendStudentName(name: String) {
        mainHandler.post { onNameExtracted(name) }
    }

    @JavascriptInterface
    fun sendFormPassword(password: String) {
        mainHandler.post { onPasswordExtracted(password) }
    }

    @JavascriptInterface
    fun sendFormFilled() {
        mainHandler.post { onFormFilled() }
    }
}

class SecureExamWebView(context: Context) : android.webkit.WebView(context) {
    init {
        isLongClickable = false
        isHapticFeedbackEnabled = false
        setOnLongClickListener { true }
        setOnDragListener { _, _ -> true }
    }

    override fun performLongClick(): Boolean = true

    override fun performLongClick(x: Float, y: Float): Boolean = true

    override fun startActionMode(callback: android.view.ActionMode.Callback?): android.view.ActionMode? = null

    override fun startActionMode(callback: android.view.ActionMode.Callback?, type: Int): android.view.ActionMode? = null

    override fun showContextMenu(): Boolean = false

    override fun showContextMenu(x: Float, y: Float): Boolean = false

    override fun onCreateContextMenu(menu: android.view.ContextMenu?) {
        // Blocked during exam
    }
}

fun clearExamClipboard(context: Context) {
    try {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
        val hasContent = try {
            val clip = clipboard.primaryClip
            clip != null && clip.itemCount > 0 && !clip.getItemAt(0).text.isNullOrEmpty()
        } catch (_: Exception) {
            false
        }
        if (hasContent) {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                clipboard.clearPrimaryClip()
            } else {
                clipboard.setPrimaryClip(ClipData.newPlainText("", ""))
            }
        }
    } catch (e: Exception) {
        e.printStackTrace()
    }
}

private fun injectAntiCopyProtection(view: android.webkit.WebView) {
    view.evaluateJavascript(
        """
        (function() {
            function isProtectedText(text) {
                if (!text) return false;
                var t = text.replace(/\s+/g, ' ').trim();
                return t === 'login ke google' ||
                    t === 'sign in to google' ||
                    t === 'pelajari lebih lanjut' ||
                    t === 'learn more' ||
                    t.indexOf('login ke google') !== -1 ||
                    t.indexOf('sign in to google') !== -1 ||
                    t.indexOf('pelajari lebih lanjut') !== -1 ||
                    t.indexOf('learn more') !== -1;
            }

            function isProtectedNoticeLink(el) {
                if (!el || el.nodeType !== 1) return false;
                if (el.getAttribute && el.getAttribute('data-exambro-locked-link') === 'true') {
                    return true;
                }
                var href = (el.getAttribute && (el.getAttribute('href') || el.getAttribute('data-orig-href') || '')) || '';
                var hrefLower = href.toLowerCase();
                if (hrefLower.indexOf('accounts.google.com') !== -1 ||
                    hrefLower.indexOf('support.google.com') !== -1 ||
                    hrefLower.indexOf('policies.google.com') !== -1) {
                    return true;
                }
                if (el.querySelector && el.querySelector('input, textarea, [role="listitem"], [role="radiogroup"], [role="listbox"]')) {
                    return false;
                }
                var text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
                if (text.length > 0 && text.length <= 160 && isProtectedText(text)) {
                    return true;
                }
                return false;
            }

            function neutralizeElement(el) {
                if (!el || el.nodeType !== 1) return;
                if (el.getAttribute && el.getAttribute('data-exambro-locked-link') === 'true') return;
                if (el.querySelector && el.querySelector('input, textarea, [role="listitem"], [role="radiogroup"], [role="listbox"]')) {
                    return;
                }
                try {
                    if (el.tagName && el.tagName.toUpperCase() === 'A') {
                        if (!el.getAttribute('data-exambro-styled')) {
                            el.style.setProperty('text-decoration', 'underline', 'important');
                            el.setAttribute('data-exambro-styled', 'true');
                        }
                        if (el.hasAttribute('href') && el.getAttribute('href') !== 'javascript:void(0)') {
                            el.setAttribute('data-orig-href', el.getAttribute('href'));
                            el.setAttribute('href', 'javascript:void(0)');
                        }
                    }
                    el.setAttribute('data-exambro-locked-link', 'true');
                    el.setAttribute('tabindex', '-1');
                    el.setAttribute('aria-disabled', 'true');
                    el.style.setProperty('pointer-events', 'none', 'important');
                    el.style.setProperty('cursor', 'default', 'important');
                    el.style.setProperty('-webkit-tap-highlight-color', 'transparent', 'important');
                    if (el.hasAttribute('jsaction')) el.removeAttribute('jsaction');
                    if (el.hasAttribute('target')) el.removeAttribute('target');
                    if (el.hasAttribute('role')) el.removeAttribute('role');
                    el.onclick = function(ev) {
                        if (ev) {
                            ev.preventDefault();
                            if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
                            ev.stopPropagation();
                        }
                        return false;
                    };
                } catch (e) {}
            }

            function lockNoticeLinks(doc) {
                if (!doc) return;
                try {
                    var candidates = doc.querySelectorAll('a[href]:not([data-exambro-checked="1"]), [role="link"]:not([data-exambro-checked="1"]), [role="button"]:not([data-exambro-checked="1"]), span[jsaction]:not([data-exambro-checked="1"]), [data-exambro-locked-link="true"]:not([data-exambro-checked="1"])');
                    for (var i = 0; i < candidates.length; i++) {
                        var el = candidates[i];
                        if (el.getAttribute && el.getAttribute('data-exambro-checked') === '1') continue;
                        if (isProtectedNoticeLink(el)) {
                            neutralizeElement(el);
                        }
                        if (el.setAttribute) el.setAttribute('data-exambro-checked', '1');
                    }
                } catch (err) {}
            }

            function findLockedAncestor(node) {
                var cur = node;
                var depth = 0;
                while (cur && depth < 6) {
                    if (cur.nodeType === 1 && cur.getAttribute) {
                        if (cur.getAttribute('data-exambro-locked-link') === 'true') return cur;
                        var href = cur.getAttribute('href') || cur.getAttribute('data-orig-href') || '';
                        if (href) {
                            var hLow = href.toLowerCase();
                            if (hLow.indexOf('accounts.google.com') !== -1 ||
                                hLow.indexOf('support.google.com') !== -1 ||
                                hLow.indexOf('policies.google.com') !== -1) {
                                return cur;
                            }
                        }
                    }
                    cur = cur.parentNode;
                    depth++;
                }
                return null;
            }

            function applyAntiCopyToDoc(doc) {
                if (!doc) return;
                try {
                    if (!doc.getElementById('exambro-anticopy-style')) {
                        var style = doc.createElement('style');
                        style.id = 'exambro-anticopy-style';
                        style.innerHTML = 'html, body, *, *::before, *::after { -webkit-touch-callout: none !important; -webkit-user-select: none !important; user-select: none !important; } input, textarea, [contenteditable="true"] { -webkit-user-select: text !important; user-select: text !important; } a[href*="accounts.google.com"], a[href*="support.google.com"], a[href*="policies.google.com"], [data-exambro-locked-link="true"], [data-exambro-locked-link="true"] * { pointer-events: none !important; cursor: default !important; -webkit-tap-highlight-color: transparent !important; } div.geS5n, div.m7w29c { background-color: #ffffff !important; opacity: 1 !important; border: 1px solid #cbd5e1 !important; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08) !important; } .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c, div[role="listitem"] [role="heading"], div[role="listitem"] p, div.geS5n input:not([type="hidden"]), div.geS5n textarea { color: #0f172a !important; opacity: 1 !important; text-shadow: none !important; -webkit-font-smoothing: antialiased !important; }';
                        var target = doc.head || doc.documentElement;
                        if (target) target.appendChild(style);
                    }
                    lockNoticeLinks(doc);

                    var win = doc.defaultView || window;
                    if (win && !win.__exambroOpenPatched) {
                        win.__exambroOpenPatched = true;
                        var origOpen = win.open;
                        win.open = function(openUrl) {
                            var u = (openUrl || '').toString().toLowerCase();
                            if (u.indexOf('accounts.google.com') !== -1 ||
                                u.indexOf('support.google.com') !== -1 ||
                                u.indexOf('policies.google.com') !== -1) {
                                return null;
                            }
                            return origOpen ? origOpen.apply(win, arguments) : null;
                        };
                    }

                    if (!doc.__exambroAntiCopyAttached) {
                        doc.__exambroAntiCopyAttached = true;
                        var blockEvent = function(e) {
                            e.preventDefault();
                            e.stopPropagation();
                            return false;
                        };
                        var blockLockedLinkEvent = function(e) {
                            if (findLockedAncestor(e.target)) {
                                e.preventDefault();
                                if (e.stopImmediatePropagation) e.stopImmediatePropagation();
                                e.stopPropagation();
                                return false;
                            }
                        };
                        var lockedEvents = ['click', 'auxclick', 'dblclick', 'keydown'];
                        for (var k = 0; k < lockedEvents.length; k++) {
                            doc.addEventListener(lockedEvents[k], blockLockedLinkEvent, true);
                        }
                        doc.addEventListener('copy', blockEvent, true);
                        doc.addEventListener('cut', blockEvent, true);
                        doc.addEventListener('paste', blockEvent, true);
                        doc.addEventListener('contextmenu', blockEvent, true);
                        doc.addEventListener('dragstart', blockEvent, true);
                        doc.addEventListener('beforeinput', function(e) {
                            if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' || e.inputType === 'insertFromYank') {
                                e.preventDefault();
                                e.stopPropagation();
                                return false;
                            }
                        }, true);
                        doc.addEventListener('selectstart', function(e) {
                            var el = e.target;
                            var tag = el && el.tagName ? el.tagName.toUpperCase() : '';
                            var editable = el && el.isContentEditable;
                            if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !editable) {
                                e.preventDefault();
                                e.stopPropagation();
                                return false;
                            }
                        }, true);

                        if (typeof MutationObserver !== 'undefined' && doc.documentElement) {
                            var lockTimer = null;
                            var observer = new MutationObserver(function(mutations) {
                                var hasAdded = false;
                                for (var m = 0; m < mutations.length; m++) {
                                    if (mutations[m].addedNodes && mutations[m].addedNodes.length > 0) {
                                        hasAdded = true;
                                        break;
                                    }
                                }
                                if (!hasAdded || lockTimer) return;
                                lockTimer = setTimeout(function() {
                                    lockTimer = null;
                                    lockNoticeLinks(doc);
                                }, 420);
                            });
                            observer.observe(doc.documentElement, { childList: true, subtree: true });
                        }
                    }
                } catch (err) {}
            }
            applyAntiCopyToDoc(document);
        })();
        """.trimIndent(),
        null
    )
}

@Composable
fun LogoWatermarkOverlay(
    logoOpacity: Float = 0.11f
) {
    val context = LocalContext.current
    val logoBitmap by produceState<ImageBitmap?>(initialValue = null, key1 = context) {
        value = withContext(Dispatchers.Default) {
            LogoWatermarkHelper.createTransparentWatermarkBitmap(context)?.asImageBitmap()
        }
    }
    val readyBitmap = logoBitmap ?: return

    val sharpColorFilter = remember {
        val sat = ColorMatrix().apply { setToSaturation(1.48f) }
        val c = 1.24f
        val t = (-0.5f * c + 0.5f) * 255f
        val contrast = ColorMatrix(
            floatArrayOf(
                c, 0f, 0f, 0f, t,
                0f, c, 0f, 0f, t,
                0f, 0f, c, 0f, t,
                0f, 0f, 0f, 1f, 0f
            )
        )
        sat.timesAssign(contrast)
        ColorFilter.colorMatrix(sat)
    }

    val infiniteTransition = rememberInfiniteTransition(label = "logo_watermark")
    val phase by infiniteTransition.animateFloat(
        initialValue = -1f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 3200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "logo_float_phase"
    )

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(horizontal = 24.dp, vertical = 32.dp)
            .testTag("exam_logo_watermark"),
        contentAlignment = Alignment.Center
    ) {
        val isPortrait = maxHeight >= maxWidth
        val watermarkSize = if (isPortrait) {
            minOf(maxWidth * 0.78f, maxHeight * 0.50f)
        } else {
            minOf(maxHeight * 0.68f, maxWidth * 0.45f)
        }
        Image(
            bitmap = readyBitmap,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            alpha = logoOpacity.coerceIn(0.05f, 0.35f),
            colorFilter = sharpColorFilter,
            modifier = Modifier
                .size(watermarkSize)
                .graphicsLayer {
                    val scale = 1.0f + phase * 0.025f
                    scaleX = scale
                    scaleY = scale
                    translationY = phase * 6.dp.toPx()
                    rotationY = phase * 4.5f
                    cameraDistance = 14f * density
                }
        )
    }
}

@Composable
fun WatermarkOverlay(
    studentName: String,
    opacity: Float = 0.16f,
    textSizeSp: Int = 22,
    speedSeconds: Int = 12
) {
    if (studentName.isBlank()) return

    val infiniteTransition = rememberInfiniteTransition(label = "watermark")
    
    // Animate across the screen, right to left
    val xOffsetFraction by infiniteTransition.animateFloat(
        initialValue = 1.2f, // Start off-screen right
        targetValue = -1.2f, // End off-screen left
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = speedSeconds * 1000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "xOffset"
    )

    BoxWithConstraints(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val screenWidthPx = with(LocalDensity.current) { maxWidth.toPx() }
        
        Text(
            text = studentName.uppercase(),
            fontSize = textSizeSp.sp,
            fontWeight = FontWeight.Bold,
            fontStyle = FontStyle.Italic,
            color = Color(0xFF2E7D32).copy(alpha = opacity), // Green with semi-transparent opacity for legibility
            style = androidx.compose.ui.text.TextStyle(
                shadow = Shadow(
                    color = Color.Black.copy(alpha = opacity * 0.4f),
                    offset = Offset(1f, 1f),
                    blurRadius = 2f
                )
            ),
            modifier = Modifier.graphicsLayer {
                translationX = screenWidthPx * xOffsetFraction
            }
        )
    }
}

@Composable
private fun SecureExamDialogFlag() {
    val view = LocalView.current
    DisposableEffect(view) {
        try {
            (view.parent as? DialogWindowProvider)?.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        } catch (_: Exception) {
        }
        onDispose {}
    }
}

object ExamTextPrefs {
    private const val PREFS_NAME = "exambro_exam_text_prefs"
    fun getFontSize(ctx: Context): String =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("font_size", "115") ?: "115"
    fun setFontSize(ctx: Context, v: String) =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("font_size", v).apply()

    fun getSharpness(ctx: Context): String =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("sharpness", "sharp") ?: "sharp"
    fun setSharpness(ctx: Context, v: String) =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("sharpness", v).apply()

    fun getCardContrast(ctx: Context): String =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("card_contrast", "high") ?: "high"
    fun setCardContrast(ctx: Context, v: String) =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("card_contrast", v).apply()
}

private fun generateExamTextCss(size: String, sharpness: String, contrast: String): String {
    val sizeRules = when (size) {
        "100" -> """
            .M7eMe, [role="heading"] { font-size: 16px !important; line-height: 1.5 !important; }
            .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 14px !important; }
            div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 14px !important; }
        """.trimIndent()
        "130" -> """
            .M7eMe, [role="heading"] { font-size: 22px !important; line-height: 1.6 !important; }
            .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 18.5px !important; }
            div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 18px !important; }
        """.trimIndent()
        "145" -> """
            .M7eMe, [role="heading"] { font-size: 25px !important; line-height: 1.65 !important; }
            .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 21px !important; }
            div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 20px !important; }
        """.trimIndent()
        else -> """
            .M7eMe, [role="heading"] { font-size: 19px !important; line-height: 1.55 !important; }
            .aDTYNe, .ulDsOb, .OIC90c, .vRMGwf, div[role="listitem"] label, div[role="listitem"] span { font-size: 16px !important; }
            div.geS5n input:not([type="hidden"]), div.geS5n textarea { font-size: 16px !important; }
        """.trimIndent()
    }

    val sharpnessRules = when (sharpness) {
        "extra-sharp" -> """
            .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
            div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
            div.geS5n input:not([type="hidden"]), div.geS5n textarea {
                color: #000000 !important;
                font-weight: 750 !important;
                -webkit-font-smoothing: antialiased !important;
                -webkit-text-stroke: 0.35px #000000 !important;
                text-shadow: 0 0 0.5px rgba(0,0,0,0.3) !important;
                letter-spacing: 0.2px !important;
            }
        """.trimIndent()
        "normal" -> """
            .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
            div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
            div.geS5n input:not([type="hidden"]), div.geS5n textarea {
                color: #0f172a !important;
                font-weight: 500 !important;
                -webkit-font-smoothing: antialiased !important;
                -webkit-text-stroke: 0px transparent !important;
            }
        """.trimIndent()
        else -> """
            .M7eMe, .HoXoMd, .gubaDc, .cBGGJ, .aDTYNe, .ulDsOb, .OIC90c,
            div[role="listitem"] [role="heading"], div[role="listitem"] p, div[role="listitem"] label,
            div.geS5n input:not([type="hidden"]), div.geS5n textarea {
                color: #000000 !important;
                font-weight: 650 !important;
                -webkit-font-smoothing: antialiased !important;
                -webkit-text-stroke: 0.2px #000000 !important;
                letter-spacing: 0.15px !important;
            }
        """.trimIndent()
    }

    val cardRules = when (contrast) {
        "standard" -> """
            div.geS5n, div.m7w29c {
                background-color: #ffffff !important;
                opacity: 1 !important;
                border: 1px solid #cbd5e1 !important;
                box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08) !important;
            }
        """.trimIndent()
        else -> """
            div.geS5n, div.m7w29c {
                background-color: #ffffff !important;
                opacity: 1 !important;
                border: 2px solid #475569 !important;
                box-shadow: 0 4px 14px rgba(15, 23, 42, 0.15) !important;
                border-radius: 12px !important;
                margin-bottom: 22px !important;
            }
        """.trimIndent()
    }

    return (sizeRules + " " + sharpnessRules + " " + cardRules).replace(Regex("\\s+"), " ").trim()
}

private fun applyExamTextSettingsToWebView(
    view: android.webkit.WebView?,
    size: String,
    sharpness: String,
    contrast: String
) {
    if (view == null) return
    val zoom = when (size) {
        "100" -> 100
        "115" -> 115
        "130" -> 130
        "145" -> 145
        else -> 115
    }
    try {
        view.settings.textZoom = zoom
    } catch (_: Exception) {}

    val css = generateExamTextCss(size, sharpness, contrast)
    val escapedCss = css.replace("'", "\\'")
    view.evaluateJavascript(
        """
        (function() {
            try {
                var el = document.querySelector('#exambro-exam-custom-text-style');
                if (!el) {
                    el = document.createElement('style');
                    el.id = 'exambro-exam-custom-text-style';
                    (document.head || document.documentElement).appendChild(el);
                }
                el.textContent = '$escapedCss';
            } catch (_) {}
        })();
        """.trimIndent(),
        null
    )
}

@Composable
fun ActiveExamScreen(url: String, onFinishExam: () -> Unit) {
    var studentName by remember { mutableStateOf("") }
    var capturedFormPassword by remember { mutableStateOf("") }
    var hasFilledFormData by remember { mutableStateOf(false) }
    var isWebViewLoading by remember { mutableStateOf(false) }
    var isWebViewUnresponsive by remember { mutableStateOf(false) }
    var lastResponsiveNoticeAt by remember { mutableLongStateOf(0L) }
    val context = LocalContext.current
    val activity = context as? Activity
    var currentWebView by remember { mutableStateOf<android.webkit.WebView?>(null) }

    var examTextSize by remember { mutableStateOf(ExamTextPrefs.getFontSize(context)) }
    var examTextSharpness by remember { mutableStateOf(ExamTextPrefs.getSharpness(context)) }
    var examCardContrast by remember { mutableStateOf(ExamTextPrefs.getCardContrast(context)) }

    // Watermark customization state
    var logoWatermarkOpacity by remember { mutableFloatStateOf(0.11f) }
    var watermarkOpacity by remember { mutableFloatStateOf(0.16f) }
    var watermarkTextSizeSp by remember { mutableIntStateOf(22) }
    var watermarkSpeedSeconds by remember { mutableIntStateOf(12) }

    LaunchedEffect(examTextSize, examTextSharpness, examCardContrast, currentWebView) {
        applyExamTextSettingsToWebView(currentWebView, examTextSize, examTextSharpness, examCardContrast)
    }



    // Settings dialog state
    var showSettingsDialog by remember { mutableStateOf(false) }
    
    // Manage Exam Lifecycle, FLAG_SECURE, hide overlays, display/split-screen watchdog, and lock task
    LaunchedEffect(Unit) {
        MainActivity.isExamActive = true
        MainActivity.violationCount = 0
        MainActivity.hasCheatedLockout = false
        MainActivity.showWarningDialog = false
        clearExamClipboard(context)
        try {
            activity?.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                activity?.window?.setHideOverlayWindows(true)
            }
        } catch (_: Exception) {
        }
        try {
            activity?.startLockTask()
        } catch (e: Exception) {
            Toast.makeText(context, "Lock Task Mode dimulai. Beberapa fitur bawaan HP dinonaktifkan.", Toast.LENGTH_SHORT).show()
        }

        // Lightweight watchdog for secondary displays, split-screen, and LockTask unpinning
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
        var wasLockTaskActive = false
        while (MainActivity.isExamActive) {
            kotlinx.coroutines.delay(2500L)
            if (!MainActivity.isExamActive) break
            if (!MainActivity.showWarningDialog && !MainActivity.hasCheatedLockout) {
                if (AntiCheatEngine.isInMultiWindowOrPip(activity)) {
                    MainActivity.triggerViolation("Mode Layar Terpisah (Split-Screen) terdeteksi saat ujian!")
                } else if (AntiCheatEngine.getSuspiciousDisplays(context).isNotEmpty()) {
                    MainActivity.triggerViolation("Terdeteksi layar tambahan / screen mirroring / perekaman virtual!")
                } else if (AntiCheatEngine.getActiveThirdPartyAccessibilityServices(context).isNotEmpty()) {
                    MainActivity.triggerViolation("Layanan Aksesibilitas / Tombol Melayang pihak ketiga aktif saat ujian!")
                } else if (AntiCheatEngine.getConnectedBluetoothAudioDevices(context).isNotEmpty()) {
                    MainActivity.triggerViolation("Terdeteksi Headset / Jack Audio kabel atau Bluetooth terhubung saat ujian! Cabut jack/headset dan matikan Bluetooth.")
                } else if (am != null) {
                    val currentLockState = am.lockTaskModeState
                    if (currentLockState != android.app.ActivityManager.LOCK_TASK_MODE_NONE) {
                        wasLockTaskActive = true
                    } else if (wasLockTaskActive) {
                        wasLockTaskActive = false
                        MainActivity.triggerViolation("Keluar dari Mode Kunci Layar (Unpin Layar)!")
                    }
                }
            }
        }
    }
    
    val view = LocalView.current

    DisposableEffect(Unit) {
        val window = activity?.window
        val previousBrightness = window?.attributes?.screenBrightness
            ?: WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        val insetsController = window?.let {
            try {
                androidx.core.view.WindowCompat.getInsetsController(it, view)
            } catch (_: Exception) {
                null
            }
        }
        val previousLightStatusBars = insetsController?.isAppearanceLightStatusBars
        val previousLightNavBars = insetsController?.isAppearanceLightNavigationBars

        try {
            window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                window?.setHideOverlayWindows(true)
            }
            window?.decorView?.filterTouchesWhenObscured = true
            window?.let { win ->
                val params = win.attributes
                params.screenBrightness = 0.90f
                win.attributes = params
            }
            insetsController?.isAppearanceLightStatusBars = true
            insetsController?.isAppearanceLightNavigationBars = true
        } catch (_: Exception) {
        }

        val displayManager = context.getSystemService(Context.DISPLAY_SERVICE) as? android.hardware.display.DisplayManager
        val displayListener = object : android.hardware.display.DisplayManager.DisplayListener {
            override fun onDisplayAdded(displayId: Int) {
                if (MainActivity.isExamActive && displayId != android.view.Display.DEFAULT_DISPLAY) {
                    if (AntiCheatEngine.getSuspiciousDisplays(context).isNotEmpty()) {
                        MainActivity.triggerViolation("Terdeteksi layar eksternal / screen mirroring / perekaman virtual!")
                    }
                }
            }

            override fun onDisplayRemoved(displayId: Int) {}

            override fun onDisplayChanged(displayId: Int) {
                if (MainActivity.isExamActive && displayId != android.view.Display.DEFAULT_DISPLAY) {
                    if (AntiCheatEngine.getSuspiciousDisplays(context).isNotEmpty()) {
                        MainActivity.triggerViolation("Perubahan layar tambahan / mirroring terdeteksi saat ujian!")
                    }
                }
            }
        }
        try {
            displayManager?.registerDisplayListener(displayListener, android.os.Handler(android.os.Looper.getMainLooper()))
        } catch (_: Exception) {
        }

        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val audioDeviceCallback = object : android.media.AudioDeviceCallback() {
            override fun onAudioDevicesAdded(addedDevices: Array<out android.media.AudioDeviceInfo>?) {
                if (!MainActivity.isExamActive || addedDevices == null) return
                val hasBt = addedDevices.any { it.isSink && AntiCheatEngine.isBluetoothAudioDeviceType(it.type) }
                if (hasBt) {
                    MainActivity.triggerViolation("Terdeteksi Headset / Audio Bluetooth baru saja dihubungkan saat ujian! Matikan Bluetooth agar suara peringatan terdengar.")
                }
            }
        }
        try {
            audioManager?.registerAudioDeviceCallback(audioDeviceCallback, android.os.Handler(android.os.Looper.getMainLooper()))
        } catch (_: Exception) {
        }

        val clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        val clipListener = ClipboardManager.OnPrimaryClipChangedListener {
            if (MainActivity.isExamActive) {
                try {
                    val clip = clipboardManager?.primaryClip
                    val hasText = clip != null && clip.itemCount > 0 && !clip.getItemAt(0).text.isNullOrEmpty()
                    if (hasText) {
                        clearExamClipboard(context)
                        Toast.makeText(context, "Copy/Paste diblokir selama ujian!", Toast.LENGTH_SHORT).show()
                    }
                } catch (_: Exception) {
                }
            }
        }
        try {
            clipboardManager?.addPrimaryClipChangedListener(clipListener)
        } catch (_: Exception) {
        }

        onDispose {
            MainActivity.isExamActive = false
            MainActivity.isExamDialogOpen = false
            try {
                window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                    window?.setHideOverlayWindows(false)
                }
                window?.decorView?.filterTouchesWhenObscured = false
                window?.let { win ->
                    val params = win.attributes
                    params.screenBrightness = previousBrightness
                    win.attributes = params
                }
                if (previousLightStatusBars != null) {
                    insetsController?.isAppearanceLightStatusBars = previousLightStatusBars
                }
                if (previousLightNavBars != null) {
                    insetsController?.isAppearanceLightNavigationBars = previousLightNavBars
                }
            } catch (_: Exception) {
            }
            try {
                displayManager?.unregisterDisplayListener(displayListener)
            } catch (_: Exception) {
            }
            try {
                audioManager?.unregisterAudioDeviceCallback(audioDeviceCallback)
            } catch (_: Exception) {
            }
            try {
                clipboardManager?.removePrimaryClipChangedListener(clipListener)
            } catch (_: Exception) {
            }
            clearExamClipboard(context)
            try {
                activity?.stopLockTask()
            } catch (e: Exception) {
                // Ignore
            }
        }
    }

    var showExitDialog by remember { mutableStateOf(false) }
    var exitPasswordInput by remember { mutableStateOf("") }
    var exitPasswordError by remember { mutableStateOf<String?>(null) }
    var showExitPasswordText by remember { mutableStateOf(false) }
    val requireExitPassword = remember(showExitDialog, hasFilledFormData, capturedFormPassword) {
        ExitPasswordManager.shouldRequireExitPassword(
            context = context,
            hasFilledFormData = hasFilledFormData,
            capturedFormPassword = capturedFormPassword
        )
    }

    fun attemptExamExit() {
        if (ExitPasswordManager.verifyExamExitInput(context, exitPasswordInput, capturedFormPassword, hasFilledFormData)) {
            MainActivity.isExamActive = false
            MainActivity.isExamDialogOpen = false
            exitPasswordInput = ""
            exitPasswordError = null
            showExitDialog = false
            onFinishExam()
        } else {
            exitPasswordError = when {
                exitPasswordInput.isBlank() -> "Password wajib diisi."
                capturedFormPassword.isNotBlank() -> "Password salah! Masukkan password yang sama dengan di Google Form."
                else -> "Password salah! Hubungi pengawas ujian."
            }
            Toast.makeText(context, exitPasswordError, Toast.LENGTH_SHORT).show()
        }
    }

    LaunchedEffect(showExitDialog, showSettingsDialog, MainActivity.showWarningDialog) {
        MainActivity.isExamDialogOpen = showExitDialog || showSettingsDialog || MainActivity.showWarningDialog
    }

    // Intercept physical Back button press during an active exam to prevent student from exiting (Lock it completely)
    BackHandler(enabled = true) {
        Toast.makeText(context, "Navigasi tidak diizinkan!", Toast.LENGTH_SHORT).show()
    }

    if (showExitDialog) {
        val usingFormPassword = capturedFormPassword.isNotBlank()
        AlertDialog(
            onDismissRequest = {
                exitPasswordInput = ""
                exitPasswordError = null
                showExitDialog = false
            },
            icon = {
                Icon(
                    imageVector = Icons.Filled.Lock,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary
                )
            },
            title = {
                SecureExamDialogFlag()
                Text("Keluar Ujian", fontWeight = FontWeight.Bold)
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = when {
                            !requireExitPassword -> "Apakah Anda yakin ingin keluar dari halaman ujian yang aman?"
                            usingFormPassword -> "Masukkan password jenjang yang dipilih saat mengisi Google Form untuk keluar (password pengawas tidak berlaku)."
                            else -> "Masukkan password pengawas untuk keluar dari halaman ujian."
                        },
                        style = MaterialTheme.typography.bodyMedium
                    )
                    if (requireExitPassword) {
                        OutlinedTextField(
                            value = exitPasswordInput,
                            onValueChange = {
                                exitPasswordInput = it
                                exitPasswordError = null
                            },
                            label = {
                                Text(if (usingFormPassword) "Password Jenjang / Form" else "Password Pengawas")
                            },
                            placeholder = { Text("Masukkan password keluar") },
                            singleLine = true,
                            isError = exitPasswordError != null,
                            supportingText = exitPasswordError?.let { err ->
                                {
                                    Text(
                                        text = err,
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                            },
                            visualTransformation = if (showExitPasswordText) {
                                VisualTransformation.None
                            } else {
                                PasswordVisualTransformation()
                            },
                            trailingIcon = {
                                IconButton(
                                    onClick = { showExitPasswordText = !showExitPasswordText },
                                    modifier = Modifier
                                        .size(48.dp)
                                        .testTag("toggle_exit_password_visibility")
                                ) {
                                    Icon(
                                        imageVector = if (showExitPasswordText) {
                                            Icons.Filled.VisibilityOff
                                        } else {
                                            Icons.Filled.Visibility
                                        },
                                        contentDescription = if (showExitPasswordText) {
                                            "Sembunyikan password"
                                        } else {
                                            "Tampilkan password"
                                        }
                                    )
                                }
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password,
                                imeAction = ImeAction.Done
                            ),
                            keyboardActions = KeyboardActions(
                                onDone = { attemptExamExit() }
                            ),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("exit_exam_password_input")
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = { attemptExamExit() },
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .testTag("confirm_exit_exam_button")
                ) {
                    Text("Keluar")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        MainActivity.instance?.stopSpeaking()
                        exitPasswordInput = ""
                        exitPasswordError = null
                        showExitDialog = false
                    },
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .testTag("cancel_exit_exam_button")
                ) {
                    Text("Batal")
                }
            }
        )
    }

    // Settings Dialog for Watermark, Running Text, and Question Text adjustments
    if (showSettingsDialog) {
        AlertDialog(
            onDismissRequest = { showSettingsDialog = false },
            title = {
                SecureExamDialogFlag()
                Text("⚙️ Pengaturan Tampilan & Soal Ujian", fontWeight = FontWeight.Bold)
            },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                    Text(
                        "📝 Teks Soal Google Form",
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    Text("Ukuran Huruf Soal:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        FilterChip(
                            selected = examTextSize == "100",
                            onClick = {
                                examTextSize = "100"
                                ExamTextPrefs.setFontSize(context, "100")
                            },
                            label = { Text("Normal (100%)") }
                        )
                        FilterChip(
                            selected = examTextSize == "115",
                            onClick = {
                                examTextSize = "115"
                                ExamTextPrefs.setFontSize(context, "115")
                            },
                            label = { Text("Sedang (115%)") }
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        FilterChip(
                            selected = examTextSize == "130",
                            onClick = {
                                examTextSize = "130"
                                ExamTextPrefs.setFontSize(context, "130")
                            },
                            label = { Text("Besar (130%)") }
                        )
                        FilterChip(
                            selected = examTextSize == "145",
                            onClick = {
                                examTextSize = "145"
                                ExamTextPrefs.setFontSize(context, "145")
                            },
                            label = { Text("Ekstra (145%)") }
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Ketajaman & Ketebalan Huruf:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        FilterChip(
                            selected = examTextSharpness == "normal",
                            onClick = {
                                examTextSharpness = "normal"
                                ExamTextPrefs.setSharpness(context, "normal")
                            },
                            label = { Text("Standar") }
                        )
                        FilterChip(
                            selected = examTextSharpness == "sharp",
                            onClick = {
                                examTextSharpness = "sharp"
                                ExamTextPrefs.setSharpness(context, "sharp")
                            },
                            label = { Text("Tajam & Tebal") }
                        )
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    FilterChip(
                        selected = examTextSharpness == "extra-sharp",
                        onClick = {
                            examTextSharpness = "extra-sharp"
                            ExamTextPrefs.setSharpness(context, "extra-sharp")
                        },
                        label = { Text("Ekstra Tajam (Paling Jelas)") }
                    )

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Kontras Kotak Soal:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        FilterChip(
                            selected = examCardContrast == "standard",
                            onClick = {
                                examCardContrast = "standard"
                                ExamTextPrefs.setCardContrast(context, "standard")
                            },
                            label = { Text("Putih Bersih") }
                        )
                        FilterChip(
                            selected = examCardContrast == "high",
                            onClick = {
                                examCardContrast = "high"
                                ExamTextPrefs.setCardContrast(context, "high")
                            },
                            label = { Text("Kontras Tinggi (Tegas)") }
                        )
                    }

                    HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp))

                    Text(
                        "🛡️ Tampilan Watermark",
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))

                    Text("Nama Siswa (Running Text):", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    OutlinedTextField(
                        value = studentName,
                        onValueChange = { studentName = it },
                        label = { Text("Nama Siswa") },
                        placeholder = { Text("Otomatis dari Google Form / Ketik Nama") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Transparansi Watermark Logo Al Khairaat:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = logoWatermarkOpacity == 0.07f, onClick = { logoWatermarkOpacity = 0.07f }, label = { Text("Tipis (7%)") })
                        FilterChip(selected = logoWatermarkOpacity == 0.11f, onClick = { logoWatermarkOpacity = 0.11f }, label = { Text("Nyaman (11%)") })
                        FilterChip(selected = logoWatermarkOpacity == 0.16f, onClick = { logoWatermarkOpacity = 0.16f }, label = { Text("Jelas (16%)") })
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Transparansi Watermark Nama:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = watermarkOpacity == 0.10f, onClick = { watermarkOpacity = 0.10f }, label = { Text("Tipis (10%)") })
                        FilterChip(selected = watermarkOpacity == 0.16f, onClick = { watermarkOpacity = 0.16f }, label = { Text("Nyaman (16%)") })
                        FilterChip(selected = watermarkOpacity == 0.24f, onClick = { watermarkOpacity = 0.24f }, label = { Text("Jelas (24%)") })
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Ukuran Teks Watermark Nama:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = watermarkTextSizeSp == 18, onClick = { watermarkTextSizeSp = 18 }, label = { Text("Kecil") })
                        FilterChip(selected = watermarkTextSizeSp == 22, onClick = { watermarkTextSizeSp = 22 }, label = { Text("Sedang") })
                        FilterChip(selected = watermarkTextSizeSp == 28, onClick = { watermarkTextSizeSp = 28 }, label = { Text("Besar") })
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Kecepatan Running Text:", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                    Spacer(modifier = Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = watermarkSpeedSeconds == 16, onClick = { watermarkSpeedSeconds = 16 }, label = { Text("Lambat") })
                        FilterChip(selected = watermarkSpeedSeconds == 12, onClick = { watermarkSpeedSeconds = 12 }, label = { Text("Sedang") })
                        FilterChip(selected = watermarkSpeedSeconds == 8, onClick = { watermarkSpeedSeconds = 8 }, label = { Text("Cepat") })
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSettingsDialog = false }) {
                    Text("Selesai")
                }
            }
        )
    }

    // Violation Warning Dialog (Unlimited count, no lockout)
    if (MainActivity.showWarningDialog) {
        AlertDialog(
            onDismissRequest = { /* forces student to click button */ },
            title = {
                SecureExamDialogFlag()
                Text("⚠️ Peringatan Pelanggaran (Ke-${MainActivity.violationCount})")
            },
            text = { 
                Text(
                    "Anda terdeteksi keluar dari aplikasi atau mencoba melakukan kecurangan!\n\n" +
                    "Tindakan: ${MainActivity.lastViolationReason}\n\n" +
                    "Harap tetap berada di dalam aplikasi ini selama ujian berlangsung demi keandalan nilai Anda."
                ) 
            },
            confirmButton = {
                Button(
                    onClick = { MainActivity.showWarningDialog = false },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                ) {
                    Text("Saya Mengerti & Kembali ke Ujian")
                }
            }
        )
    }

    Box(modifier = Modifier.fillMaxSize().background(Color.White)) {
        androidx.compose.ui.viewinterop.AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .imePadding(),
            factory = { ctx ->
                SecureExamWebView(ctx).apply {
                    currentWebView = this
                    filterTouchesWhenObscured = true
                    setBackgroundColor(android.graphics.Color.WHITE)
                    setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null)
                    isVerticalScrollBarEnabled = true
                    overScrollMode = android.view.View.OVER_SCROLL_IF_CONTENT_SCROLLS
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.databaseEnabled = true
                    settings.loadsImagesAutomatically = true
                    settings.loadWithOverviewMode = true
                    settings.useWideViewPort = true
                    settings.cacheMode = if (AppUpdateRepository.isNetworkAvailable(ctx)) {
                        android.webkit.WebSettings.LOAD_DEFAULT
                    } else {
                        android.webkit.WebSettings.LOAD_CACHE_ELSE_NETWORK
                    }
                    settings.setSupportZoom(true)
                    settings.builtInZoomControls = true
                    settings.displayZoomControls = false
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                        try {
                            setRendererPriorityPolicy(android.webkit.WebView.RENDERER_PRIORITY_IMPORTANT, true)
                        } catch (_: Exception) {}
                    }
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
                        settings.isAlgorithmicDarkeningAllowed = false
                    } else if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                        @Suppress("DEPRECATION")
                        settings.forceDark = android.webkit.WebSettings.FORCE_DARK_OFF
                    }
                    
                    addJavascriptInterface(
                        WebAppInterface(
                            onNameExtracted = { name ->
                                studentName = name
                                if (name.isNotBlank()) hasFilledFormData = true
                            },
                            onPasswordExtracted = { pwd ->
                                val trimmed = pwd.trim()
                                if (trimmed.isNotEmpty()) {
                                    capturedFormPassword = trimmed
                                    hasFilledFormData = true
                                }
                            },
                            onFormFilled = { hasFilledFormData = true }
                        ),
                        "Android"
                    )

                    fun injectFormFieldExtractor(view: android.webkit.WebView) {
                        view.evaluateJavascript(
                            """
                            (function() {
                                function matchesPasswordKeyword(text) {
                                    if (!text) return false;
                                    var t = text.replace(/\s+/g, ' ').trim().toLowerCase();
                                    return t.indexOf('password') !== -1 ||
                                        t.indexOf('pasword') !== -1 ||
                                        t.indexOf('passcode') !== -1 ||
                                        t.indexOf('kata sandi') !== -1 ||
                                        t.indexOf('sandi') !== -1 ||
                                        t.indexOf('token') !== -1 ||
                                        t.indexOf('kode ujian') !== -1 ||
                                        t.indexOf('kode akses') !== -1 ||
                                        t.indexOf('kode masuk') !== -1 ||
                                        t.indexOf('kode soal') !== -1 ||
                                        t.indexOf('kode jenjang') !== -1 ||
                                        t.indexOf('pin ujian') !== -1 ||
                                        t.indexOf('pin akses') !== -1 ||
                                        t.indexOf('pin jenjang') !== -1;
                                }

                                function isLikelyQuizQuestion(titleLower) {
                                    if (!titleLower) return false;
                                    if (titleLower.indexOf('?') !== -1) return true;
                                    if (/^\d+[.)\s]/.test(titleLower)) return true;
                                    return titleLower.indexOf('apa ') !== -1 ||
                                        titleLower.indexOf('apakah') !== -1 ||
                                        titleLower.indexOf('mengapa') !== -1 ||
                                        titleLower.indexOf('bagaimana') !== -1 ||
                                        titleLower.indexOf('manakah') !== -1 ||
                                        titleLower.indexOf('berikut') !== -1 ||
                                        titleLower.indexOf('fungsi ') !== -1 ||
                                        titleLower.indexOf('pengertian ') !== -1 ||
                                        titleLower.indexOf('kecuali') !== -1 ||
                                        titleLower.indexOf('yang dimaksud') !== -1;
                                }

                                function notifyName(val) {
                                    var t = (val || '').trim();
                                    if (t && window.__exambroLastSentName !== t) {
                                        window.__exambroLastSentName = t;
                                        window.Android.sendStudentName(t);
                                    }
                                }

                                function notifyPassword(val) {
                                    var t = (val || '').trim();
                                    if (t && t.length <= 40 && window.__exambroLastSentPwd !== t) {
                                        window.__exambroLastSentPwd = t;
                                        window.Android.sendFormPassword(t);
                                    }
                                }

                                function notifyFormFilled() {
                                    if (!window.__exambroFormFilledNotified) {
                                        window.__exambroFormFilledNotified = true;
                                        window.Android.sendFormFilled();
                                    }
                                }

                                function cleanChoiceText(raw) {
                                    var v = String(raw || '').replace(/\s+/g, ' ').trim();
                                    if (!v || v.length > 80) return '';
                                    var low = v.toLowerCase();
                                    if (
                                        low === 'pilih' ||
                                        low === 'choose' ||
                                        low === 'select' ||
                                        low.indexOf('-- pilih') !== -1 ||
                                        low.indexOf('pilih ') === 0 ||
                                        low.indexOf('opsi ') === 0 ||
                                        low.indexOf('yang lain') === 0
                                    ) {
                                        return '';
                                    }
                                    return v;
                                }

                                function isVisibleControl(el) {
                                    if (!el || el.nodeType !== 1 || el.disabled) return false;
                                    if (el.offsetParent === null && (!el.getClientRects || el.getClientRects().length === 0)) {
                                        return false;
                                    }
                                    return true;
                                }

                                function hasAnyFilledFormData() {
                                    try {
                                        if (window.location && String(window.location.href || '').toLowerCase().indexOf('/formresponse') !== -1) {
                                            return true;
                                        }
                                        var textFields = document.querySelectorAll(
                                            'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), textarea, [contenteditable="true"], [contenteditable=""]'
                                        );
                                        for (var i = 0; i < textFields.length; i++) {
                                            var tf = textFields[i];
                                            if (!isVisibleControl(tf)) continue;
                                            var rawVal = tf.isContentEditable ? (tf.textContent || '') : (tf.value || '');
                                            if (rawVal.trim().length > 0) return true;
                                        }
                                        var listItems = document.querySelectorAll('div[role="listitem"]');
                                        var choiceScope = listItems.length > 0 ? listItems : [document];
                                        for (var s = 0; s < choiceScope.length; s++) {
                                            var root = choiceScope[s];
                                            var checked = root.querySelectorAll(
                                                'div[role="radio"][aria-checked="true"], div[role="checkbox"][aria-checked="true"], input[type="radio"]:checked, input[type="checkbox"]:checked'
                                            );
                                            for (var c = 0; c < checked.length; c++) {
                                                if (isVisibleControl(checked[c])) return true;
                                            }
                                            var selectedOpts = root.querySelectorAll(
                                                'div[role="option"][aria-selected="true"], div[role="listbox"] div[aria-selected="true"], div[role="listbox"] .KKjvXb'
                                            );
                                            for (var o = 0; o < selectedOpts.length; o++) {
                                                var opt = selectedOpts[o];
                                                var labelSpan = opt.querySelector('.vRMGwf, span');
                                                var rawOpt = opt.getAttribute('data-value') || (labelSpan ? labelSpan.textContent : '') || opt.textContent;
                                                if (cleanChoiceText(rawOpt)) return true;
                                            }
                                            var selects = root.querySelectorAll('select');
                                            for (var sl = 0; sl < selects.length; sl++) {
                                                var selEl = selects[sl];
                                                if (isVisibleControl(selEl) && selEl.selectedIndex > 0 && cleanChoiceText(selEl.value)) {
                                                    return true;
                                                }
                                            }
                                        }
                                    } catch (_) {}
                                    return false;
                                }

                                function extractFormFields() {
                                    var nameSent = Boolean(window.__exambroLastSentName);
                                    var passwordSent = Boolean(window.__exambroLastSentPwd);
                                    var formFilledSent = Boolean(window.__exambroFormFilledNotified);
                                    if (nameSent && passwordSent && formFilledSent) {
                                        return;
                                    }
                                    if (!formFilledSent && hasAnyFilledFormData()) {
                                        notifyFormFilled();
                                    }
                                    if (nameSent && passwordSent) {
                                        return;
                                    }
                                    var items = document.querySelectorAll('div[role="listitem"], div[data-params], div[role="list"] > div');
                                    for (var i = 0; i < items.length; i++) {
                                        var item = items[i];
                                        var headingEl = item.querySelector('[role="heading"], .M7eMe, .HoXoMd');
                                        var headingText = headingEl ? (headingEl.textContent || '') : '';
                                        var titleText = (headingText || item.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
                                        var textInput = item.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea');
                                        var inputHint = textInput ? ((textInput.getAttribute('aria-label') || '') + ' ' + (textInput.getAttribute('placeholder') || '')).toLowerCase() : '';

                                        if (!passwordSent && !item.querySelector('div[role="checkbox"]')) {
                                            var hasRadioChoice = Boolean(item.querySelector('div[role="radio"]'));
                                            var isPasswordTitle = (titleText.length > 0 && titleText.length <= 80 && matchesPasswordKeyword(titleText) && (!hasRadioChoice || !isLikelyQuizQuestion(titleText))) ||
                                                matchesPasswordKeyword(inputHint);
                                            if (isPasswordTitle) {
                                                var pwdVal = '';
                                                if (textInput && textInput.value && textInput.value.trim() !== '') {
                                                    pwdVal = textInput.value.trim();
                                                } else {
                                                    var pwdRadio = item.querySelector('div[role="radio"][aria-checked="true"]');
                                                    if (pwdRadio) {
                                                        var radioVal = cleanChoiceText(pwdRadio.getAttribute('data-value') || pwdRadio.textContent || '');
                                                        if (radioVal) pwdVal = radioVal;
                                                    }
                                                }
                                                if (!pwdVal) {
                                                    var pwdOpt = item.querySelector('div[role="option"][aria-selected="true"], div[role="listbox"] div[aria-selected="true"]');
                                                    if (pwdOpt) {
                                                        var optVal = cleanChoiceText(pwdOpt.getAttribute('data-value') || pwdOpt.textContent || '');
                                                        if (optVal) pwdVal = optVal;
                                                    } else {
                                                        var pwdCombo = item.querySelector('div[role="combobox"]');
                                                        if (pwdCombo) {
                                                            var comboVal = cleanChoiceText(pwdCombo.textContent || '');
                                                            if (comboVal) pwdVal = comboVal;
                                                        } else {
                                                            var pwdSelect = item.querySelector('select');
                                                            if (pwdSelect && pwdSelect.selectedIndex > 0) {
                                                                var selectVal = cleanChoiceText(pwdSelect.value || '');
                                                                if (selectVal) pwdVal = selectVal;
                                                            }
                                                        }
                                                    }
                                                }
                                                if (pwdVal.length > 0 && pwdVal.length <= 40) {
                                                    notifyPassword(pwdVal);
                                                    notifyFormFilled();
                                                    passwordSent = true;
                                                }
                                            }
                                        }

                                        if (!nameSent && (titleText.indexOf('nama') !== -1 || titleText.indexOf('siswa') !== -1 || titleText.indexOf('peserta') !== -1)) {
                                            if (textInput && textInput.value && textInput.value.trim() !== '') {
                                                notifyName(textInput.value);
                                                notifyFormFilled();
                                                nameSent = true;
                                                continue;
                                            }
                                            var radio = item.querySelector('div[role="radio"][aria-checked="true"]');
                                            if (radio) {
                                                var rVal = radio.getAttribute('data-value') || radio.textContent;
                                                if (rVal && rVal.trim() !== '') {
                                                    notifyName(rVal);
                                                    notifyFormFilled();
                                                    nameSent = true;
                                                    continue;
                                                }
                                            }
                                            var option = item.querySelector('div[role="option"][aria-selected="true"], div[role="listbox"] div[aria-selected="true"]');
                                            if (option) {
                                                var oVal = option.getAttribute('data-value') || option.textContent;
                                                if (oVal && oVal.trim() !== '' && oVal.toLowerCase().indexOf('pilih') === -1) {
                                                    notifyName(oVal);
                                                    notifyFormFilled();
                                                    nameSent = true;
                                                    continue;
                                                }
                                            }
                                            var combobox = item.querySelector('div[role="combobox"]');
                                            if (combobox) {
                                                var cVal = combobox.textContent;
                                                if (cVal && cVal.trim() !== '' && cVal.toLowerCase().indexOf('pilih') === -1) {
                                                    notifyName(cVal);
                                                    notifyFormFilled();
                                                    nameSent = true;
                                                    continue;
                                                }
                                            }
                                        }
                                    }

                                    if (!passwordSent) {
                                        var directPwd = document.querySelector('input[type="password"], input[name*="pass" i], input[name*="token" i], input[id*="pass" i], input[id*="token" i]');
                                        if (directPwd && directPwd.value) {
                                            notifyPassword(directPwd.value);
                                            notifyFormFilled();
                                        }
                                    }
                                }

                                extractFormFields();
                                if (!window.__exambroFieldExtractorInstalled) {
                                    window.__exambroFieldExtractorInstalled = true;
                                    var extractDebounce = null;
                                    var scheduleExtract = function() {
                                        if (!window.__exambroFormFilledNotified && hasAnyFilledFormData()) {
                                            notifyFormFilled();
                                        }
                                        if (extractDebounce) clearTimeout(extractDebounce);
                                        extractDebounce = setTimeout(function() {
                                            extractDebounce = null;
                                            extractFormFields();
                                        }, 320);
                                    };
                                    var markUserChange = function(ev) {
                                        var t = ev && ev.target;
                                        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
                                            if (t.type === 'checkbox' || t.type === 'radio') {
                                                if (t.checked) notifyFormFilled();
                                            } else {
                                                var val = t.isContentEditable ? (t.textContent || '') : (t.value || '');
                                                if (val.trim().length > 0) notifyFormFilled();
                                            }
                                        }
                                        scheduleExtract();
                                    };
                                    document.addEventListener('input', markUserChange, true);
                                    document.addEventListener('change', markUserChange, true);
                                    document.addEventListener('click', scheduleExtract, true);
                                    document.addEventListener('submit', function() {
                                        notifyFormFilled();
                                    }, true);
                                    setInterval(extractFormFields, 6000);
                                }
                            })();
                            """.trimIndent(),
                            null
                        )
                    }

                    var lastScriptInjectUrl = ""
                    var lastScriptInjectMs = 0L

                    fun injectAllScriptsIfNeeded(view: android.webkit.WebView, targetUrl: String?, force: Boolean = false) {
                        val safeUrl = targetUrl ?: view.url.orEmpty()
                        val now = android.os.SystemClock.elapsedRealtime()
                        if (!force && safeUrl == lastScriptInjectUrl && now - lastScriptInjectMs < 700L) {
                            return
                        }
                        lastScriptInjectUrl = safeUrl
                        lastScriptInjectMs = now
                        injectAntiCopyProtection(view)
                        injectFormFieldExtractor(view)
                        applyExamTextSettingsToWebView(view, examTextSize, examTextSharpness, examCardContrast)
                    }

                    webViewClient = object : android.webkit.WebViewClient() {
                        private var hasRenderedExamForm = false

                        override fun shouldOverrideUrlLoading(
                            view: android.webkit.WebView?,
                            request: android.webkit.WebResourceRequest?
                        ): Boolean {
                            val rawUrl = request?.url?.toString()?.lowercase().orEmpty()
                            val host = request?.url?.host?.lowercase().orEmpty()
                            if (host.contains("support.google.com") || host.contains("policies.google.com")) {
                                return true
                            }
                            if (rawUrl.contains("google.com/url") &&
                                (rawUrl.contains("accounts.google.com") ||
                                    rawUrl.contains("support.google.com") ||
                                    rawUrl.contains("policies.google.com"))
                            ) {
                                return true
                            }
                            if (host.contains("accounts.google.com")) {
                                val currentUrl = view?.url?.lowercase().orEmpty()
                                val isOnForm = currentUrl.contains("docs.google.com/forms")
                                if (request?.hasGesture() == true || hasRenderedExamForm || (isOnForm && request?.isRedirect == false)) {
                                    return true
                                }
                            }
                            return false
                        }

                        override fun onPageStarted(view: android.webkit.WebView, url: String?, favicon: Bitmap?) {
                            super.onPageStarted(view, url, favicon)
                            isWebViewLoading = true
                            lastScriptInjectUrl = ""
                            injectAntiCopyProtection(view)
                        }

                        override fun doUpdateVisitedHistory(view: android.webkit.WebView, url: String?, isReload: Boolean) {
                            super.doUpdateVisitedHistory(view, url, isReload)
                            if (url != null && url.lowercase().contains("/formresponse")) {
                                hasFilledFormData = true
                            }
                            injectAllScriptsIfNeeded(view, url, force = false)
                        }

                        override fun onPageFinished(view: android.webkit.WebView, url: String) {
                            super.onPageFinished(view, url)
                            isWebViewLoading = false
                            isWebViewUnresponsive = false
                            val lower = url.lowercase()
                            if (lower.contains("docs.google.com/forms")) {
                                hasRenderedExamForm = true
                            }
                            if (lower.contains("/formresponse")) {
                                hasFilledFormData = true
                            }
                            injectAllScriptsIfNeeded(view, url, force = true)
                        }

                        override fun onReceivedError(
                            view: android.webkit.WebView?,
                            request: android.webkit.WebResourceRequest?,
                            error: android.webkit.WebResourceError?
                        ) {
                            super.onReceivedError(view, request, error)
                            if (request?.isForMainFrame == true) {
                                isWebViewLoading = false
                                isWebViewUnresponsive = true
                            }
                        }

                        override fun onRenderProcessGone(
                            view: android.webkit.WebView?,
                            detail: android.webkit.RenderProcessGoneDetail?
                        ): Boolean {
                            isWebViewLoading = false
                            isWebViewUnresponsive = true
                            return true
                        }
                    }
                    webChromeClient = object : android.webkit.WebChromeClient() {
                        private var lastProgressInjectUrl: String? = null
                        override fun onProgressChanged(view: android.webkit.WebView?, newProgress: Int) {
                            super.onProgressChanged(view, newProgress)
                            if (view != null && newProgress >= 85 && view.url != lastProgressInjectUrl) {
                                lastProgressInjectUrl = view.url
                                injectAllScriptsIfNeeded(view, view.url, force = false)
                            }
                        }
                    }
                    loadUrl(url)
                }
            },
            update = { webView ->
                // Ensure it loads the URL on update if needed
            }
        )
        
        // Watermark Logo Al Khairaat (transparan di atas layar ujian tanpa menutupi teks soal)
        LogoWatermarkOverlay(logoOpacity = logoWatermarkOpacity)

        // Watermark Nama Siswa (Running Text)
        WatermarkOverlay(
            studentName = studentName,
            opacity = watermarkOpacity,
            textSizeSp = watermarkTextSizeSp,
            speedSeconds = watermarkSpeedSeconds
        )
        
        // Status Bar (Settings) di pojok kiri atas (48dp touch target + safeDrawing)
        androidx.compose.material3.IconButton(
            onClick = { showSettingsDialog = true },
            modifier = Modifier
                .align(Alignment.TopStart)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(12.dp)
                .size(48.dp)
                .background(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f),
                    shape = androidx.compose.foundation.shape.CircleShape
                )
                .testTag("exam_display_settings_button")
        ) {
            androidx.compose.material3.Icon(
                imageVector = Icons.Filled.Tune,
                contentDescription = "Pengaturan Display",
                tint = MaterialTheme.colorScheme.primary
            )
        }

        // Tombol Refresh Cepat di pojok kiri atas (hanya difungsikan saat halaman tidak merespon)
        val refreshProbeHandler = remember { android.os.Handler(android.os.Looper.getMainLooper()) }
        androidx.compose.material3.IconButton(
            onClick = {
                val webView = currentWebView ?: return@IconButton
                webView.settings.cacheMode = if (AppUpdateRepository.isNetworkAvailable(context)) {
                    android.webkit.WebSettings.LOAD_DEFAULT
                } else {
                    android.webkit.WebSettings.LOAD_CACHE_ELSE_NETWORK
                }
                if (isWebViewUnresponsive || isWebViewLoading) {
                    isWebViewUnresponsive = false
                    webView.reload()
                    return@IconButton
                }
                var settled = false
                val timeoutRunnable = Runnable {
                    if (!settled) {
                        settled = true
                        isWebViewUnresponsive = true
                        webView.reload()
                    }
                }
                refreshProbeHandler.postDelayed(timeoutRunnable, 900L)
                webView.evaluateJavascript("1") { result ->
                    if (settled) return@evaluateJavascript
                    settled = true
                    refreshProbeHandler.removeCallbacks(timeoutRunnable)
                    if (result == null) {
                        isWebViewUnresponsive = true
                        webView.reload()
                    } else {
                        val now = System.currentTimeMillis()
                        if (now - lastResponsiveNoticeAt <= 4000L) {
                            lastResponsiveNoticeAt = 0L
                            webView.reload()
                        } else {
                            lastResponsiveNoticeAt = now
                            Toast.makeText(
                                context,
                                "Halaman masih merespon normal (ketuk lagi jika macet)",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                }
            },
            modifier = Modifier
                .align(Alignment.TopStart)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(start = 68.dp, top = 12.dp)
                .size(48.dp)
                .background(
                    color = if (isWebViewUnresponsive) {
                        Color(0xFFFFEBEE)
                    } else {
                        MaterialTheme.colorScheme.surface.copy(alpha = 0.88f)
                    },
                    shape = androidx.compose.foundation.shape.CircleShape
                )
                .testTag("exam_refresh_button")
        ) {
            androidx.compose.material3.Icon(
                imageVector = Icons.Filled.Refresh,
                contentDescription = "Muat ulang jika halaman tidak merespon",
                tint = if (isWebViewUnresponsive) Color(0xFFC62828) else Color(0xFF1565C0)
            )
        }

        // Tombol Exit di pojok kanan atas dengan icon panah merah
        androidx.compose.material3.IconButton(
            onClick = {
                val mustRequirePassword = ExitPasswordManager.shouldRequireExitPassword(
                    context = context,
                    hasFilledFormData = hasFilledFormData,
                    capturedFormPassword = capturedFormPassword
                )
                if (!mustRequirePassword) {
                    MainActivity.isExamActive = false
                    MainActivity.isExamDialogOpen = false
                    exitPasswordInput = ""
                    exitPasswordError = null
                    showExitDialog = false
                    onFinishExam()
                } else {
                    exitPasswordInput = ""
                    exitPasswordError = null
                    showExitPasswordText = false
                    MainActivity.isExamDialogOpen = true
                    showExitDialog = true
                }
            },
            modifier = Modifier
                .align(Alignment.TopEnd)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .padding(12.dp)
                .size(48.dp)
                .background(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f),
                    shape = androidx.compose.foundation.shape.CircleShape
                )
                .testTag("exit_exam_arrow_button")
        ) {
            androidx.compose.material3.Icon(
                imageVector = Icons.Filled.ArrowForward,
                contentDescription = "Exit Ujian",
                tint = Color.Red
            )
        }
    }
}
