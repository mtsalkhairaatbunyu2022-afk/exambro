package com.example

import android.content.Context
import java.security.MessageDigest

sealed class ExitPasswordUpdateResult {
    data object Success : ExitPasswordUpdateResult()
    data object WrongCurrentPassword : ExitPasswordUpdateResult()
    data object NewPasswordTooShort : ExitPasswordUpdateResult()
    data object PasswordMismatch : ExitPasswordUpdateResult()
}

object ExitPasswordManager {
    private const val PREFS_NAME = "exambro_security_prefs"
    private const val KEY_EXIT_PASSWORD_HASH = "exit_password_hash"
    private const val KEY_EXIT_PASSWORD_ENABLED = "exit_password_enabled"
    private const val DEFAULT_EXIT_PASSWORD = "123456"
    private const val MIN_PASSWORD_LENGTH = 4

    fun isExitPasswordEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_EXIT_PASSWORD_ENABLED, true)
    }

    fun verifyExitPassword(context: Context, input: String): Boolean {
        val normalized = input.trim()
        if (normalized.isEmpty()) return false
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedHash = prefs.getString(KEY_EXIT_PASSWORD_HASH, null)
        val expectedHash = savedHash ?: sha256(DEFAULT_EXIT_PASSWORD)
        return sha256(normalized) == expectedHash
    }

    fun shouldRequireExitPassword(
        context: Context,
        hasFilledFormData: Boolean,
        capturedFormPassword: String?
    ): Boolean {
        if (!isExitPasswordEnabled(context)) return false
        val normalizedFormPassword = capturedFormPassword?.trim().orEmpty()
        return hasFilledFormData || normalizedFormPassword.isNotEmpty()
    }

    fun verifyExamExitInput(
        context: Context,
        input: String,
        capturedFormPassword: String?,
        hasFilledFormData: Boolean = true
    ): Boolean {
        if (!isExitPasswordEnabled(context)) return true
        val normalizedFormPassword = capturedFormPassword?.trim().orEmpty()
        if (!hasFilledFormData && normalizedFormPassword.isEmpty()) {
            return true
        }
        val normalizedInput = input.trim()
        if (normalizedInput.isEmpty()) return false
        if (normalizedFormPassword.isNotEmpty()) {
            return normalizedInput == normalizedFormPassword
        }
        return verifyExitPassword(context, normalizedInput)
    }

    fun setExitPasswordEnabled(
        context: Context,
        currentPassword: String,
        enabled: Boolean
    ): Boolean {
        if (!verifyExitPassword(context, currentPassword)) {
            return false
        }
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_EXIT_PASSWORD_ENABLED, enabled).apply()
        return true
    }

    fun updateExitPassword(
        context: Context,
        currentPassword: String,
        newPassword: String,
        confirmPassword: String
    ): ExitPasswordUpdateResult {
        if (!verifyExitPassword(context, currentPassword)) {
            return ExitPasswordUpdateResult.WrongCurrentPassword
        }
        val trimmedNew = newPassword.trim()
        val trimmedConfirm = confirmPassword.trim()
        if (trimmedNew.length < MIN_PASSWORD_LENGTH) {
            return ExitPasswordUpdateResult.NewPasswordTooShort
        }
        if (trimmedNew != trimmedConfirm) {
            return ExitPasswordUpdateResult.PasswordMismatch
        }
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_EXIT_PASSWORD_HASH, sha256(trimmedNew))
            .putBoolean(KEY_EXIT_PASSWORD_ENABLED, true)
            .apply()
        return ExitPasswordUpdateResult.Success
    }

    private fun sha256(raw: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
