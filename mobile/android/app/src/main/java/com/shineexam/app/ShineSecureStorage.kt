package com.shineexam.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.*
import com.facebook.react.ReactPackage
import com.facebook.react.uimanager.ViewManager
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class ShineSecureStorage(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "ShineSecureStorage"
    private val preferences = context.getSharedPreferences("shine_secure", 0)
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("shine_session_key", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("shine_session_key", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @ReactMethod fun getItem(name: String, promise: Promise) {
        try {
            val encoded = preferences.getString(name, null)
            if (encoded == null) { promise.resolve(null); return }
            val parts = encoded.split(":")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)))
            promise.resolve(String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), Charsets.UTF_8))
        } catch (error: Exception) { promise.reject("SECURE_STORAGE", "Unable to decrypt session", error) }
    }
    @ReactMethod fun setItem(name: String, value: String, promise: Promise) {
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val encoded = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
            if (!preferences.edit().putString(name, encoded).commit()) throw IllegalStateException("Persistence failed")
            promise.resolve(null)
        } catch (error: Exception) { promise.reject("SECURE_STORAGE", "Unable to save session", error) }
    }
    @ReactMethod fun removeItem(name: String, promise: Promise) {
        if (preferences.edit().remove(name).commit()) promise.resolve(null)
        else promise.reject("SECURE_STORAGE", "Unable to remove session")
    }
}

class ShineSecureStoragePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ShineSecureStorage(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
