package com.shineexam.portal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Serves the exact reviewed web bundle at the configured API origin.
 * API/media requests use the network unchanged, including HttpOnly cookies.
 * No remote HTML is allowed to execute with the native JavaScript bridge.
 */
public final class PortalActivity extends Activity {
    private static final int PICK_FILE = 201, SAVE_FILE = 202;
    private WebView web;
    private FrameLayout root;
    private ProgressBar loading;
    private TextView failure;
    private ValueCallback<Uri[]> fileCallback;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String origin;
    private PendingDownload download;
    private boolean sensitive;
    private final String bridgeNonce = UUID.randomUUID().toString();
    private SecureDraftStore drafts;
    private NativeDocuments documents;
    private Object platformBackCallback;
    private final boolean existingWeb = "existing-web".equals(BuildConfig.PORTAL_MODE);
    private int connectionGeneration;

    private static final class PendingDownload {
        String url, name, mime, cookie;
        byte[] bytes;
        File file;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        origin = BuildConfig.PORTAL_ORIGIN;
        Uri configured = Uri.parse(origin);
        if (!"https".equals(configured.getScheme()) || configured.getHost() == null) {
            TextView error = new TextView(this);
            error.setText("SHINE Exam Portal requires an HTTPS environment configuration. Rebuild with SHINE_PORTAL_ORIGIN.");
            error.setPadding(32, 48, 32, 32);
            setContentView(error);
            return;
        }
        root = new FrameLayout(this);
        drafts = new SecureDraftStore(this);
        documents = new NativeDocuments(this, transfer -> runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) { transfer.file.delete(); return; }
            if (transfer.preview) {
                Intent preview = new Intent(this, PdfPreviewActivity.class);
                preview.putExtra("path", transfer.file.getAbsolutePath());
                preview.putExtra("title", transfer.name);
                preview.putExtra("context", transfer.context);
                preview.putExtra("sensitive", sensitive);
                startActivity(preview);
            } else {
                PendingDownload pending = new PendingDownload();
                pending.file = transfer.file; pending.name = transfer.name; pending.mime = transfer.mime;
                chooseDestination(pending);
            }
        }));
        root.setBackgroundColor(Color.WHITE);
        View content = root;
        if (existingWeb && !BuildConfig.PRIVACY_POLICY_URL.isEmpty()) {
            LinearLayout layout = new LinearLayout(this);
            layout.setOrientation(LinearLayout.VERTICAL);
            Button privacy = new Button(this);
            privacy.setText("Privacy policy");
            privacy.setOnClickListener(view -> openExternal(Uri.parse(BuildConfig.PRIVACY_POLICY_URL)));
            LinearLayout.LayoutParams link = new LinearLayout.LayoutParams(-2, -2);
            link.gravity = android.view.Gravity.END;
            layout.addView(privacy, link);
            layout.addView(root, new LinearLayout.LayoutParams(-1, 0, 1));
            content = layout;
        }
        setContentView(content);
        // API 35+ edge-to-edge: consume actual system/IME insets, including rotation.
        content.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        loading = new ProgressBar(this);
        FrameLayout.LayoutParams spinner = new FrameLayout.LayoutParams(64, 64, android.view.Gravity.CENTER);
        root.addView(loading, spinner);
        failure = new TextView(this);
        failure.setBackgroundColor(Color.WHITE);
        failure.setTextColor(Color.rgb(15, 23, 42));
        failure.setPadding(32, 48, 32, 32);
        failure.setVisibility(View.GONE);
        failure.setOnClickListener(view -> connectPortal());
        root.addView(failure, new FrameLayout.LayoutParams(-1, -1));

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (android.os.Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        // Deployed web code never receives the privileged bundled-UI bridge.
        if (!existingWeb) web.addJavascriptInterface(new PortalBridge(), "ShineNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return !"https".equals(uri.getScheme());
                if (sameOrigin(uri) && isPortalRoute(uri.getPath())) return false;
                // API downloads and media are opened via a controlled picker/network
                // path. They never become a bridge-enabled main-frame document.
                if (sameOrigin(uri) && isDownloadPath(uri.getPath())) {
                    requestDownload(uri.toString(), null, null);
                    return true;
                }
                openExternal(uri);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!sameOrigin(uri)) return null;
                String path = uri.getPath() == null ? "/" : uri.getPath();
                if (request.isForMainFrame() && !isPortalRoute(path)) return blocked();
                if (existingWeb) return null;
                if (path.startsWith("/api/") || path.startsWith("/uploads/")) return null;
                if (!"GET".equals(request.getMethod())) return blocked();
                String asset = isPortalRoute(path) ? "index.html" : path.replaceFirst("^/", "");
                if (asset.contains("..") || asset.contains("\\")) return blocked();
                try {
                    InputStream stream = getAssets().open("web/" + asset);
                    if (asset.equals("index.html")) {
                        String html = new String(readBytes(stream, 4 * 1024 * 1024), StandardCharsets.UTF_8);
                        String config = "<script nonce=\"" + bridgeNonce + "\">window.SHINE_ANDROID={apiBaseUrl:" + JSONObject.quote(origin) + ",privacyPolicyUrl:" + JSONObject.quote(BuildConfig.PRIVACY_POLICY_URL) + "};" +
                            "(function(n){window.ShineAndroid={setSensitive:function(v){ShineNative.setSensitive(n,v)},saveDownload:function(d,f){ShineNative.saveDownload(n,d,f)},getDraft:function(k){return ShineNative.getDraft(n,k)},putDraft:function(k,v){return ShineNative.putDraft(n,k,v)},removeDraft:function(k){return ShineNative.removeDraft(n,k)},beginTransfer:function(f,m,p,c){return ShineNative.beginTransfer(n,f,m,p,c)},appendTransfer:function(i,b){return ShineNative.appendTransfer(n,i,b)},finishTransfer:function(i){return ShineNative.finishTransfer(n,i)},cancelTransfer:function(i){ShineNative.cancelTransfer(n,i)},openDocument:function(u,c){ShineNative.openDocument(n,u,c)}}})(" + JSONObject.quote(bridgeNonce) + ");</script>";
                        html = html.replace("<head>", "<head>" + config);
                        stream = new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8));
                    }
                    Map<String, String> headers = new HashMap<>();
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Cache-Control", "no-store");
                    // Cross-origin video frames cannot read the main-frame nonce.
                    headers.put("Content-Security-Policy", "object-src 'none'; base-uri 'self'; script-src 'self' 'nonce-" + bridgeNonce + "'; frame-src https: blob:");
                    return new WebResourceResponse(mime(asset), "UTF-8", 200, "OK", headers, stream);
                } catch (IOException error) { return blocked(); }
            }
            @Override public void onPageFinished(WebView view, String url) {
                loading.setVisibility(View.GONE);
                if (existingWeb && sameOrigin(Uri.parse(url)) && isPortalRoute(Uri.parse(url).getPath())) {
                    try {
                        String script = new String(readBytes(getAssets().open("login-connection.js"), 32768), StandardCharsets.UTF_8);
                        view.evaluateJavascript(script, null);
                    } catch (IOException ignored) { notifyUser("Connection helper unavailable. Reopen the app to retry."); }
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showFailure("Unable to open the portal. Check your connection, then tap here to retry.");
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                showFailure("A secure connection could not be established. Check your device date and network, then retry.");
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Restart only after a user decision; server/local exam drafts remain.
                new AlertDialog.Builder(PortalActivity.this).setTitle("Portal interrupted")
                    .setMessage("Reopen the portal to restore your session and saved assessment progress.")
                    .setPositiveButton("Reopen", (dialog, which) -> recreate()).setCancelable(false).show();
                root.removeView(view); view.destroy(); web = null;
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int progress) { loading.setVisibility(progress < 100 ? View.VISIBLE : View.GONE); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                String[] accepts = Arrays.stream(params.getAcceptTypes()).filter(value -> value.contains("/")).toArray(String[]::new);
                if (accepts.length > 0) intent.putExtra(Intent.EXTRA_MIME_TYPES, accepts);
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent, PICK_FILE); }
                catch (Exception error) { callback.onReceiveValue(null); fileCallback = null; notifyUser("No document picker is available."); }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreen != null) { callback.onCustomViewHidden(); return; }
                fullscreen = view; fullscreenCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(View.GONE);
            }
            @Override public void onHideCustomView() { leaveFullscreen(); }
        });
        web.setDownloadListener((url, userAgent, disposition, type, length) -> requestDownload(url, disposition, type));
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            android.window.OnBackInvokedCallback callback = this::handleBack;
            platformBackCallback = callback;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
        }
        connectPortal();
    }

    private void connectPortal() {
        if (web == null || isFinishing()) return;
        failure.setVisibility(View.GONE); loading.setVisibility(View.VISIBLE);
        final int generation = ++connectionGeneration;
        root.postDelayed(() -> {
            if (generation == connectionGeneration && !isDestroyed()) {
                connectionGeneration++;
                showFailure("The portal did not respond within 8 seconds. Check your internet connection and tap here to retry.");
            }
        }, 8000);
        io.execute(() -> {
            HttpURLConnection connection = null;
            String error = null;
            try {
                connection = (HttpURLConnection) new URL(origin + "/").openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(3000); connection.setReadTimeout(4000);
                if (connection.getResponseCode() != 200) throw new IOException("Portal unavailable");
                if (!existingWeb) {
                    JSONObject health = new JSONObject(new String(readBytes(connection.getInputStream(), 16384), StandardCharsets.UTF_8));
                    if (!"exam-portal-backend".equals(health.optString("service"))) throw new IOException("Wrong service");
                }
            } catch (Exception unavailable) {
                error = existingWeb ? "Unable to connect to SHINE. Check your internet connection and tap here to retry."
                    : "This local development build needs its test server to be running and reachable. Independent phone use requires the server-connected APK. Tap here to retry.";
            } finally { if (connection != null) connection.disconnect(); }
            final String message = error;
            runOnUiThread(() -> {
                if (isDestroyed() || generation != connectionGeneration) return;
                connectionGeneration++;
                if (message != null) showFailure(message);
                else web.loadUrl(launchUrl(getIntent()));
            });
        });
    }

    private String launchUrl(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link == null || !"shineexam".equals(link.getScheme()) || !"portal".equals(link.getHost())) return origin + "/login";
        String path = link.getPath();
        if (!isPortalRoute(path) || path == null || path.contains("..") || path.contains("\\")) return origin + "/login";
        return origin + link.getEncodedPath() + (link.getEncodedQuery() == null ? "" : "?" + link.getEncodedQuery());
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent); setIntent(intent);
        if (web == null) return;
        Runnable navigate = () -> web.evaluateJavascript("window.dispatchEvent(new Event('shine:background'))", value -> web.loadUrl(launchUrl(intent)));
        if (sensitive) {
            new AlertDialog.Builder(this).setTitle("Open another portal?").setMessage("Your current assessment will be checkpointed before leaving this screen.")
                .setNegativeButton("Stay", null).setPositiveButton("Open portal", (dialog, which) -> navigate.run()).show();
        } else navigate.run();
    }

    private boolean sameOrigin(Uri uri) {
        Uri expected = Uri.parse(origin);
        int expectedPort = expected.getPort() == -1 ? 443 : expected.getPort();
        int actualPort = uri.getPort() == -1 ? 443 : uri.getPort();
        return "https".equals(uri.getScheme()) && Objects.equals(expected.getHost(), uri.getHost()) && expectedPort == actualPort;
    }
    private static boolean isPortalRoute(String path) {
        return path == null || path.equals("/") || path.equals("/login") || path.equals("/index.html") ||
            path.equals("/admin") || path.startsWith("/admin/") || path.equals("/dashboard") || path.startsWith("/dashboard/") ||
            path.equals("/super-admin") || path.startsWith("/super-admin/");
    }
    private static boolean isDownloadPath(String path) {
        return path != null && (path.startsWith("/api/") || path.startsWith("/uploads/"));
    }
    private static String mime(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js")) return "application/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
        if (name.endsWith(".woff2")) return "font/woff2";
        String guessed = URLConnectionMime(name);
        return guessed == null ? "application/octet-stream" : guessed;
    }
    private static String URLConnectionMime(String name) { return java.net.URLConnection.guessContentTypeFromName(name); }
    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private void openExternal(Uri uri) {
        if (!Arrays.asList("https", "mailto", "tel").contains(uri.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (Exception error) { notifyUser("No application can open this link."); }
    }
    private void showFailure(String message) {
        runOnUiThread(() -> { loading.setVisibility(View.GONE); failure.setText(message); failure.setVisibility(View.VISIBLE); });
    }
    private void notifyUser(String message) { runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_LONG).show()); }

    public final class PortalBridge {
        @JavascriptInterface public String beginTransfer(String nonce, String name, String mime, boolean preview, String context) {
            if (!bridgeNonce.equals(nonce)) return null;
            try { return documents.begin(name, mime, preview, context); }
            catch (Exception error) { notifyUser("Unable to prepare document."); return null; }
        }
        @JavascriptInterface public boolean appendTransfer(String nonce, String id, String encoded) {
            if (!bridgeNonce.equals(nonce)) return false;
            try { documents.appendEncoded(id, encoded); return true; }
            catch (Exception error) { documents.cancel(id); return false; }
        }
        @JavascriptInterface public boolean finishTransfer(String nonce, String id) {
            if (!bridgeNonce.equals(nonce)) return false;
            try { documents.finish(id); return true; }
            catch (Exception error) { documents.cancel(id); notifyUser("Unable to open this document."); return false; }
        }
        @JavascriptInterface public void cancelTransfer(String nonce, String id) {
            if (bridgeNonce.equals(nonce)) documents.cancel(id);
        }
        @JavascriptInterface public void openDocument(String nonce, String url, String context) {
            if (!bridgeNonce.equals(nonce)) return;
            Uri uri = Uri.parse(url);
            if (!sameOrigin(uri) || !isDownloadPath(uri.getPath())) return;
            String cookie = CookieManager.getInstance().getCookie(url);
            io.execute(() -> {
                HttpURLConnection connection = null; String id = null;
                try {
                    connection = (HttpURLConnection) new URL(url).openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(20000); connection.setReadTimeout(60000);
                    if (cookie != null) connection.setRequestProperty("Cookie", cookie);
                    if (connection.getResponseCode() != 200) throw new IOException("Document rejected");
                    String type = connection.getContentType();
                    if (type == null) type = "application/octet-stream";
                    type = type.split(";")[0];
                    String name = URLUtil.guessFileName(url, connection.getHeaderField("Content-Disposition"), type);
                    boolean pdf = type.equals("application/pdf") || name.toLowerCase(Locale.ROOT).endsWith(".pdf");
                    id = documents.begin(name, type, pdf, context);
                    try (InputStream input = connection.getInputStream()) {
                        byte[] buffer = new byte[65536]; int count;
                        while ((count = input.read(buffer)) != -1) documents.append(id, buffer, count);
                    }
                    documents.finish(id);
                } catch (Exception error) {
                    if (id != null) documents.cancel(id);
                    notifyUser("Unable to open document. Check your connection and session, then retry.");
                } finally { if (connection != null) connection.disconnect(); }
            });
        }
        private boolean validDraft(String nonce, String name) { return bridgeNonce.equals(nonce) && name.startsWith("shine_exam_progress_") && name.length() < 512; }
        @JavascriptInterface public String getDraft(String nonce, String name) {
            if (!validDraft(nonce, name)) return null;
            try { return drafts.get(name); } catch (Exception error) { notifyUser("Unable to read saved progress. Restore the server checkpoint."); return null; }
        }
        @JavascriptInterface public boolean putDraft(String nonce, String name, String value) {
            if (!validDraft(nonce, name)) return false;
            try { drafts.put(name, value); return true; } catch (Exception error) { notifyUser("Local progress could not be saved. Keep the app open and check your connection."); return false; }
        }
        @JavascriptInterface public void removeDraft(String nonce, String name) {
            if (validDraft(nonce, name)) drafts.remove(name);
        }
        @JavascriptInterface public void setSensitive(String nonce, boolean active) {
            if (!bridgeNonce.equals(nonce)) return;
            runOnUiThread(() -> {
                sensitive = active;
                if (active) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            });
        }
        @JavascriptInterface public void saveDownload(String nonce, String dataUrl, String filename) {
            if (!bridgeNonce.equals(nonce)) return;
            if (!dataUrl.startsWith("data:") || !dataUrl.contains(";base64,")) return;
            // Bound bridge payloads to avoid unbounded allocation/renderer crashes.
            if (dataUrl.length() > 32 * 1024 * 1024) { notifyUser("This export is too large. Use its direct download link."); return; }
            try {
                PendingDownload pending = new PendingDownload();
                pending.mime = dataUrl.substring(5, dataUrl.indexOf(';'));
                pending.bytes = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
                pending.name = filename;
                runOnUiThread(() -> chooseDestination(pending));
            } catch (IllegalArgumentException error) { notifyUser("Unable to read the export."); }
        }
    }

    private void requestDownload(String url, String disposition, String type) {
        if (!sameOrigin(Uri.parse(url))) { openExternal(Uri.parse(url)); return; }
        PendingDownload pending = new PendingDownload();
        pending.url = url; pending.mime = type == null ? "application/octet-stream" : type;
        pending.name = URLUtil.guessFileName(url, disposition, pending.mime);
        pending.cookie = CookieManager.getInstance().getCookie(url);
        chooseDestination(pending);
    }
    private void chooseDestination(PendingDownload pending) {
        if (download != null) { if (pending.file != null) pending.file.delete(); notifyUser("Finish the current download first."); return; }
        download = pending;
        String name = pending.name == null ? "download" : pending.name.replaceAll("[\\\\/\\p{Cntrl}]", "_");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(pending.mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(intent, SAVE_FILE); }
        catch (Exception error) { download = null; if (pending.file != null) pending.file.delete(); notifyUser("No document destination is available."); }
    }
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE && fileCallback != null) {
            Uri[] selected = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    selected = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < selected.length; i++) selected[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) selected = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(selected); fileCallback = null;
        }
        if (requestCode == SAVE_FILE) {
            PendingDownload pending = download; download = null;
            if (pending == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) { if (pending.file != null) pending.file.delete(); return; }
            Uri destination = data.getData();
            io.execute(() -> {
                HttpURLConnection connection = null;
                try (OutputStream output = getContentResolver().openOutputStream(destination, "w")) {
                    if (output == null) throw new IOException("Missing destination");
                    if (pending.bytes != null) output.write(pending.bytes);
                    else if (pending.file != null) {
                        try (InputStream input = new FileInputStream(pending.file)) {
                            byte[] buffer = new byte[65536]; int count;
                            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                        }
                    } else {
                        connection = (HttpURLConnection) new URL(pending.url).openConnection();
                        connection.setInstanceFollowRedirects(false);
                        connection.setConnectTimeout(20000); connection.setReadTimeout(60000);
                        if (pending.cookie != null) connection.setRequestProperty("Cookie", pending.cookie);
                        if (connection.getResponseCode() != 200) throw new IOException("Download rejected");
                        try (InputStream input = connection.getInputStream()) {
                            byte[] buffer = new byte[65536]; int count;
                            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                        }
                    }
                    notifyUser("File saved.");
                } catch (Exception error) {
                    notifyUser("Download failed. Check your connection and session, then retry.");
                } finally { if (connection != null) connection.disconnect(); if (pending.file != null) pending.file.delete(); }
            });
        }
    }
    private static byte[] readBytes(InputStream input, int limit) throws IOException {
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int count;
            while ((count = stream.read(buffer)) != -1) {
                if (output.size() + count > limit) throw new IOException("Asset exceeds limit");
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }
    private void leaveFullscreen() {
        if (fullscreen != null) { root.removeView(fullscreen); fullscreen = null; if (web != null) web.setVisibility(View.VISIBLE); }
        if (fullscreenCallback != null) { fullscreenCallback.onCustomViewHidden(); fullscreenCallback = null; }
    }
    @Override public void onBackPressed() {
        handleBack();
    }
    private void handleBack() {
        if (fullscreen != null) { leaveFullscreen(); return; }
        if (sensitive) {
            new AlertDialog.Builder(this).setTitle("Leave protected content?").setMessage("Use the portal's save, pause, or submit controls to preserve assessment progress.")
                .setPositiveButton("Stay", null).setNegativeButton("Close app", (dialog, which) -> finish()).show();
        } else if (web != null && web.canGoBack()) web.goBack();
        else finish();
    }
    @Override protected void onPause() {
        if (web != null) { web.evaluateJavascript("window.dispatchEvent(new Event('shine:background'))", null); web.onPause(); }
        CookieManager.getInstance().flush();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); web.evaluateJavascript("window.dispatchEvent(new Event('shine:foreground'))", null); }
    }
    @Override protected void onDestroy() {
        if (android.os.Build.VERSION.SDK_INT >= 33 && platformBackCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((android.window.OnBackInvokedCallback) platformBackCallback);
        }
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        if (documents != null) documents.close();
        if (download != null && download.file != null) download.file.delete();
        if (web != null) { root.removeView(web); web.removeJavascriptInterface("ShineNative"); web.destroy(); }
        io.shutdown();
        super.onDestroy();
    }
}
