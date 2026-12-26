package com.familyjeopardy.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("fj_tv", Context.MODE_PRIVATE) }

    private var boardUrl: String
        get() = prefs.getString("board_url", BuildConfig.DEFAULT_BOARD_URL) ?: BuildConfig.DEFAULT_BOARD_URL
        set(value) { prefs.edit().putString("board_url", value.trim()).apply() }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#020414"))
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError,
                ) {
                    if (!request.isForMainFrame) return
                    val html = """
                        <html><body style="margin:0;height:100vh;display:grid;place-content:center;
                        background:#050a2e;color:#f4f7ff;font:24px sans-serif;text-align:center;">
                        <h1 style="color:#ffe58f;margin:0 0 12px;">Family Jeopardy</h1>
                        <p style="margin:0 0 8px;">Could not reach $boardUrl</p>
                        <p style="opacity:.7;font-size:18px;">Start the server on your Mac, then press Enter to retry or Menu to change URL.</p>
                        </body></html>
                    """.trimIndent()
                    view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
                }
            }
        }

        setContentView(webView)
        enterImmersiveMode()
        webView.requestFocus()
        webView.loadUrl(boardUrl)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enterImmersiveMode()
    }

    @Suppress("DEPRECATION")
    private fun enterImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            // Press Menu on the Google TV remote to edit the server URL without rebuilding.
            if (event.keyCode == KeyEvent.KEYCODE_MENU) {
                promptForUrl()
                return true
            }
            // Retry loading if currently showing the offline fallback page.
            if (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER && webView.url?.startsWith("http") != true) {
                webView.loadUrl(boardUrl)
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun promptForUrl() {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setText(boardUrl)
            setSelection(text.length)
        }
        AlertDialog.Builder(this)
            .setTitle("Board Server URL")
            .setView(input)
            .setPositiveButton("Connect") { _, _ ->
                val next = input.text.toString().trim()
                if (next.startsWith("http://") || next.startsWith("https://")) {
                    boardUrl = next
                    webView.loadUrl(boardUrl)
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }
}
