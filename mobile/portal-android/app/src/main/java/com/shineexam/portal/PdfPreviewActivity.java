package com.shineexam.portal;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.*;
import org.json.JSONObject;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Private, paged, zoomable PDF preview, including Android versions without WebView PDF support. */
public final class PdfPreviewActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private PdfRenderer renderer;
    private ParcelFileDescriptor descriptor;
    private File file;
    private ImageView image;
    private ScrollView vertical;
    private TextView status;
    private Button previous, next;
    private int page, generation;
    private float zoom = 1;
    private volatile boolean destroyed;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            File directory = new File(getCacheDir(), "portal-documents").getCanonicalFile();
            file = new File(getIntent().getStringExtra("path")).getCanonicalFile();
            if (!directory.equals(file.getParentFile()) || !file.isFile()) throw new IllegalArgumentException("Invalid document");
        } catch (Exception error) { finish(); return; }
        if (getIntent().getBooleanExtra("sensitive", true)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setBackgroundColor(Color.WHITE);
        setContentView(content);
        content.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            }
            return insets;
        });
        JSONObject context;
        try { context = new JSONObject(getIntent().getStringExtra("context")); } catch (Exception ignored) { context = new JSONObject(); }
        TextView title = new TextView(this); title.setText(getIntent().getStringExtra("title")); title.setTextSize(16); title.setPadding(16, 12, 16, 8);
        content.addView(title);
        LinearLayout controls = new LinearLayout(this); controls.setGravity(Gravity.CENTER);
        Button close = button("Close", controls); previous = button("‹", controls); next = button("›", controls);
        Button smaller = button("−", controls), larger = button("+", controls);
        close.setOnClickListener(view -> finish()); previous.setOnClickListener(view -> { if (page > 0) { page--; render(); } });
        next.setOnClickListener(view -> { if (renderer != null && page + 1 < renderer.getPageCount()) { page++; render(); } });
        smaller.setOnClickListener(view -> { zoom = Math.max(1, zoom - .5f); render(); });
        larger.setOnClickListener(view -> { zoom = Math.min(3, zoom + .5f); render(); });
        previous.setContentDescription("Previous page"); next.setContentDescription("Next page");
        smaller.setContentDescription("Zoom out"); larger.setContentDescription("Zoom in");
        content.addView(controls);
        status = new TextView(this); status.setGravity(Gravity.CENTER); content.addView(status);
        FrameLayout preview = new FrameLayout(this); content.addView(preview, new LinearLayout.LayoutParams(-1, 0, 1));
        HorizontalScrollView horizontal = new HorizontalScrollView(this); preview.addView(horizontal, new FrameLayout.LayoutParams(-1, -1));
        vertical = new ScrollView(this); horizontal.addView(vertical);
        image = new ImageView(this); image.setContentDescription("PDF page"); image.setScaleType(ImageView.ScaleType.FIT_XY); vertical.addView(image);
        String organization = context.optString("organization", context.optString("tenantId", ""));
        if (!organization.isEmpty() && getIntent().getBooleanExtra("sensitive", true)) {
            TextView watermark = new TextView(this); watermark.setText(organization + "\n" + context.optString("userId") + "\n" + context.optString("sessionId"));
            watermark.setGravity(Gravity.CENTER); watermark.setTextColor(Color.GRAY); watermark.setTextSize(18); watermark.setAlpha(.16f); watermark.setRotation(-25);
            watermark.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            preview.addView(watermark, new FrameLayout.LayoutParams(-1, -1));
        }
        status.setText("Opening document…");
        worker.execute(() -> {
            try {
                descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
                renderer = new PdfRenderer(descriptor);
                runOnUiThread(() -> { if (!destroyed) render(); });
            } catch (Exception error) { showError(); }
        });
    }
    private Button button(String label, LinearLayout controls) {
        Button button = new Button(this); button.setText(label); button.setTextSize(14); button.setMinWidth(0); button.setMinimumWidth(0);
        controls.addView(button, new LinearLayout.LayoutParams(0, (int)(48 * getResources().getDisplayMetrics().density), 1)); return button;
    }
    private void render() {
        if (renderer == null || destroyed) return;
        final int targetPage = page, request = ++generation;
        final int width = Math.min(2400, (int)(getResources().getDisplayMetrics().widthPixels * zoom));
        final float targetZoom = zoom;
        status.setText("Loading page " + (page + 1) + "…");
        previous.setEnabled(page > 0); next.setEnabled(page + 1 < renderer.getPageCount());
        worker.execute(() -> {
            if (destroyed || request != generation) return;
            try (PdfRenderer.Page pdf = renderer.openPage(targetPage)) {
                float ratio = (float)pdf.getHeight() / pdf.getWidth();
                int renderWidth = Math.max(1, Math.min(width, (int)Math.sqrt(6000000 / ratio)));
                Bitmap bitmap = Bitmap.createBitmap(renderWidth, Math.max(1, (int)(renderWidth * ratio)), Bitmap.Config.ARGB_8888);
                bitmap.eraseColor(Color.WHITE); pdf.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                runOnUiThread(() -> {
                    if (destroyed || request != generation) return;
                    int displayWidth = (int)(getResources().getDisplayMetrics().widthPixels * targetZoom);
                    image.setLayoutParams(new android.widget.FrameLayout.LayoutParams(displayWidth, (int)(displayWidth * ratio)));
                    vertical.setLayoutParams(new android.widget.FrameLayout.LayoutParams(displayWidth, -1));
                    image.setImageBitmap(bitmap); status.setText("Page " + (targetPage + 1) + " of " + renderer.getPageCount());
                });
            } catch (Exception | OutOfMemoryError error) { showError(); }
        });
    }
    private void showError() { runOnUiThread(() -> { if (!destroyed) new AlertDialog.Builder(this).setTitle("Unable to preview PDF")
        .setMessage("The document may be damaged, password protected, or too large to render. Use the portal download option to save it.")
        .setPositiveButton("Close", (dialog, which) -> finish()).setCancelable(false).show(); }); }
    @Override public void onConfigurationChanged(android.content.res.Configuration configuration) {
        super.onConfigurationChanged(configuration); render();
    }
    @Override protected void onDestroy() {
        destroyed = true;
        worker.execute(() -> { if (renderer != null) renderer.close(); if (descriptor != null) try { descriptor.close(); } catch (Exception ignored) {} if (file != null) file.delete(); });
        worker.shutdown(); super.onDestroy();
    }
}
