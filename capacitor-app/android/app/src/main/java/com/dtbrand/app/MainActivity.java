package com.dtbrand.app;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.LayoutInflater;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.animation.LinearInterpolator;
import android.view.animation.OvershootInterpolator;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {

    private static final long BACK_EXIT_WINDOW_MS = 2000L;
    private static final long RESUME_SYNC_INTERVAL_MS = 5L * 60L * 1000L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private OfflineCacheEngine cacheEngine;
    private View splashOverlay;
    private ObjectAnimator ringAnimator;
    private ObjectAnimator barAnimator;
    private View topProgressBar;
    private TextView refreshPill;
    private TextView offlineBanner;
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean splashDismissed = false;
    private boolean backgroundSyncScheduled = false;
    private long lastBackPressedMs = 0L;
    private long lastBackgroundSyncMs = 0L;
    private float pullStartY = 0f;
    private boolean pullTracking = false;
    private boolean pullTriggered = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        cacheEngine = new OfflineCacheEngine(this);
        applyUniformSafeAreaInsets();
        attachTopProgressBar();
        attachPullToRefreshIndicator();
        attachAnimatedSplash();
        configureTurboWebView();
        attachOfflineBanner();
        registerNetworkMonitor();
        registerSmartBackNavigation();
        handleDeepLinkIntent(getIntent());

        // Safety cap: never hold the user on the splash screen longer than 2.8s
        mainHandler.postDelayed(this::dismissSplash, 2800L);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleDeepLinkIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (
            cacheEngine != null &&
            cacheEngine.isOnline() &&
            SystemClock.elapsedRealtime() - lastBackgroundSyncMs > RESUME_SYNC_INTERVAL_MS
        ) {
            lastBackgroundSyncMs = SystemClock.elapsedRealtime();
            cacheEngine.startBackgroundSync();
        }
    }

    /**
     * Enforces identical top (status bar + cutout) and bottom (gesture bar / IME) safe-area insets
     * on EVERY page — including single product pages (/product/*) whose server HTML includes
     * viewport-fit=cover. Uses Capacitor 9's safe Builder zeroing (never WindowInsetsCompat.CONSUMED).
     */
    private void applyUniformSafeAreaInsets() {
        View decor = getWindow().getDecorView();
        decor.setBackgroundColor(Color.WHITE);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);

        ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
            if (customFullscreenView != null) {
                v.setPadding(0, 0, 0, 0);
                return insets;
            }
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean keyboardVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
            v.setPadding(
                bars.left,
                bars.top,
                bars.right,
                keyboardVisible ? ime.bottom : bars.bottom
            );
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                    Insets.of(0, 0, 0, 0)
                )
                .build();
        });
        ViewCompat.requestApplyInsets(decor);
    }

    /** Razor-thin 2.5dp gold loading indicator pinned at the top edge on every navigation. */
    private void attachTopProgressBar() {
        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) return;

        topProgressBar = new View(this);
        topProgressBar.setBackgroundResource(R.drawable.dt_progress_gold);
        topProgressBar.setPivotX(0f);
        topProgressBar.setScaleX(0f);
        topProgressBar.setAlpha(0f);
        topProgressBar.setElevation(dp(12));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            Math.max(4, dp(3)),
            Gravity.TOP
        );
        content.addView(topProgressBar, lp);
    }

    private void updateTopProgress(int progress) {
        if (topProgressBar == null || splashOverlay != null) return;
        if (progress <= 0 || progress >= 100) {
            topProgressBar
                .animate()
                .scaleX(1f)
                .setDuration(140L)
                .withEndAction(() ->
                    topProgressBar
                        .animate()
                        .alpha(0f)
                        .setDuration(220L)
                        .withEndAction(() -> topProgressBar.setScaleX(0f))
                        .start()
                )
                .start();
        } else {
            topProgressBar.animate().cancel();
            topProgressBar.setAlpha(1f);
            float frac = Math.max(0.08f, Math.min(0.96f, progress / 100f));
            topProgressBar.animate().scaleX(frac).setDuration(120L).start();
        }
    }

    private void attachAnimatedSplash() {
        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) return;

        splashOverlay = LayoutInflater.from(this).inflate(R.layout.dt_splash_overlay, content, false);
        content.addView(
            splashOverlay,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        View ring = splashOverlay.findViewById(R.id.dtSplashRing);
        View plate = splashOverlay.findViewById(R.id.dtSplashPlate);
        View logo = splashOverlay.findViewById(R.id.dtSplashLogo);
        View title = splashOverlay.findViewById(R.id.dtSplashTitle);
        View subtitle = splashOverlay.findViewById(R.id.dtSplashSubtitle);
        View bar = splashOverlay.findViewById(R.id.dtSplashProgressBar);
        TextView status = splashOverlay.findViewById(R.id.dtSplashStatus);

        if (status != null && !cacheEngine.isOnline()) {
            status.setText("Opening saved offline catalogue...");
        }

        if (logo != null) {
            logo.setScaleX(0.76f);
            logo.setScaleY(0.76f);
            logo.setAlpha(0f);
            logo
                .animate()
                .scaleX(1f)
                .scaleY(1f)
                .alpha(1f)
                .setDuration(460L)
                .setInterpolator(new OvershootInterpolator(1.35f))
                .start();
        }
        if (plate != null) {
            plate.setScaleX(0.84f);
            plate.setScaleY(0.84f);
            plate.animate().scaleX(1f).scaleY(1f).setDuration(420L).start();
        }
        if (title != null) {
            title.setTranslationY(dp(10));
            title.setAlpha(0f);
            title.animate().translationY(0f).alpha(1f).setStartDelay(120L).setDuration(380L).start();
        }
        if (subtitle != null) {
            subtitle.setTranslationY(dp(8));
            subtitle.setAlpha(0f);
            subtitle.animate().translationY(0f).alpha(1f).setStartDelay(210L).setDuration(380L).start();
        }

        if (ring != null) {
            ringAnimator = ObjectAnimator.ofFloat(ring, View.ROTATION, 0f, 360f);
            ringAnimator.setDuration(2200L);
            ringAnimator.setRepeatCount(ValueAnimator.INFINITE);
            ringAnimator.setInterpolator(new LinearInterpolator());
            ringAnimator.start();
        }

        if (bar != null) {
            barAnimator = ObjectAnimator.ofFloat(bar, View.TRANSLATION_X, -dp(76), dp(180));
            barAnimator.setDuration(1050L);
            barAnimator.setRepeatCount(ValueAnimator.INFINITE);
            barAnimator.setInterpolator(new AccelerateDecelerateInterpolator());
            barAnimator.start();
        }
    }

    private void dismissSplash() {
        if (splashDismissed || splashOverlay == null) return;
        splashDismissed = true;
        final View viewToRemove = splashOverlay;
        splashOverlay = null;
        viewToRemove
            .animate()
            .alpha(0f)
            .scaleX(1.03f)
            .scaleY(1.03f)
            .setDuration(300L)
            .withEndAction(() -> {
                if (ringAnimator != null) ringAnimator.cancel();
                if (barAnimator != null) barAnimator.cancel();
                ViewGroup parent = (ViewGroup) viewToRemove.getParent();
                if (parent != null) parent.removeView(viewToRemove);
            })
            .start();

        scheduleBackgroundSyncOnce();
    }

    private void scheduleBackgroundSyncOnce() {
        if (backgroundSyncScheduled) return;
        backgroundSyncScheduled = true;
        lastBackgroundSyncMs = SystemClock.elapsedRealtime();
        mainHandler.postDelayed(() -> cacheEngine.startBackgroundSync(), 900L);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_RUNNING_LOW && getBridge() != null && getBridge().getWebView() != null) {
            // Release transient RAM caches without touching persistent offline disk cache
            getBridge().getWebView().clearCache(false);
        }
    }

    /** Sleek gold pill indicator shown only during deliberate downward pull at scrollY == 0. */
    private void attachPullToRefreshIndicator() {
        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) return;

        refreshPill = new TextView(this);
        refreshPill.setText("↓  Pull to refresh");
        refreshPill.setTextColor(Color.parseColor("#FAF5E8"));
        refreshPill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        refreshPill.setGravity(Gravity.CENTER);
        refreshPill.setPadding(dp(16), dp(8), dp(16), dp(8));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#EE181512"));
        bg.setCornerRadius(dp(999));
        bg.setStroke(dp(1), Color.parseColor("#D4AF37"));
        refreshPill.setBackground(bg);
        refreshPill.setElevation(dp(10));
        refreshPill.setAlpha(0f);
        refreshPill.setTranslationY(-dp(48));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.CENTER_HORIZONTAL
        );
        lp.topMargin = dp(12);
        content.addView(refreshPill, lp);
    }

    private void hidePullIndicator() {
        if (refreshPill == null) return;
        refreshPill.animate().alpha(0f).translationY(-dp(48)).setDuration(180L).start();
    }

    private void wirePullToRefresh(WebView webView) {
        final float triggerPx = dp(96);
        webView.setOnTouchListener((v, ev) -> {
            if (customFullscreenView != null || splashOverlay != null || refreshPill == null) {
                return false;
            }
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    if (webView.getScrollY() == 0) {
                        pullStartY = ev.getRawY();
                        pullTracking = true;
                        pullTriggered = false;
                    } else {
                        pullTracking = false;
                    }
                    break;
                case MotionEvent.ACTION_MOVE:
                    if (!pullTracking) break;
                    if (webView.getScrollY() > 4) {
                        pullTracking = false;
                        hidePullIndicator();
                        break;
                    }
                    float dy = ev.getRawY() - pullStartY;
                    if (dy > dp(24)) {
                        float frac = Math.min(1f, (dy - dp(24)) / triggerPx);
                        refreshPill.setAlpha(Math.min(1f, frac * 1.15f));
                        refreshPill.setTranslationY(-dp(48) + frac * dp(58));
                        if (dy >= triggerPx + dp(24)) {
                            refreshPill.setText("↻  Release to refresh");
                            if (!pullTriggered) {
                                pullTriggered = true;
                                v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
                            }
                        } else {
                            refreshPill.setText("↓  Pull to refresh");
                            pullTriggered = false;
                        }
                    }
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    if (pullTracking && pullTriggered && ev.getActionMasked() == MotionEvent.ACTION_UP) {
                        refreshPill.setText("Refreshing...");
                        if (cacheEngine != null && cacheEngine.isOnline()) {
                            cacheEngine.startBackgroundSync();
                        }
                        webView.reload();
                        mainHandler.postDelayed(this::hidePullIndicator, 850L);
                    } else {
                        hidePullIndicator();
                    }
                    pullTracking = false;
                    pullTriggered = false;
                    break;
            }
            return false;
        });
    }

    /** Routes file/invoice/catalog downloads cleanly into the Android Downloads folder. */
    private void wireNativeDownloads(WebView webView) {
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null) return;
            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            if (!"https".equals(scheme) && !"http".equals(scheme)) {
                Toast.makeText(MainActivity.this, "Cannot download unsupported link.", Toast.LENGTH_SHORT).show();
                return;
            }
            try {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                DownloadManager.Request req = new DownloadManager.Request(uri);
                if (mimetype != null && !mimetype.isEmpty()) req.setMimeType(mimetype);
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) req.addRequestHeader("Cookie", cookies);
                if (userAgent != null) req.addRequestHeader("User-Agent", userAgent);
                req.setTitle(filename);
                req.setDescription("DT Brand's download");
                req.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                );
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm != null) {
                    dm.enqueue(req);
                    Toast.makeText(MainActivity.this, "Downloading " + filename + "...", Toast.LENGTH_SHORT).show();
                }
            } catch (Throwable t) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Throwable ignored) {
                    Toast.makeText(MainActivity.this, "Download unavailable.", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private void configureTurboWebView() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);

        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setOffscreenPreRaster(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(
            cacheEngine.isOnline() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK
        );
        wirePullToRefresh(webView);
        wireNativeDownloads(webView);

        getBridge().setWebViewClient(
            new BridgeWebViewClient(getBridge()) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    WebResourceResponse cached = cacheEngine.intercept(request);
                    if (cached != null) return cached;
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri uri = request != null ? request.getUrl() : null;
                    if (uri != null && handleExternalScheme(uri)) {
                        return true;
                    }
                    return super.shouldOverrideUrlLoading(view, request);
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                    super.onPageStarted(view, url, favicon);
                    mainHandler.post(() -> updateTopProgress(18));
                }

                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    super.onPageCommitVisible(view, url);
                    mainHandler.postDelayed(MainActivity.this::dismissSplash, 120L);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    mainHandler.post(() -> {
                        updateTopProgress(100);
                        dismissSplash();
                    });
                    // Save every visited product/public page automatically for offline browsing
                    if (cacheEngine != null && url != null) {
                        cacheEngine.warmVisitedUrl(url);
                    }
                }

                @Override
                public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error
                ) {
                    if (
                        request != null &&
                        request.isForMainFrame() &&
                        !cacheEngine.isOnline()
                    ) {
                        mainHandler.post(() -> {
                            dismissSplash();
                            view.loadUrl("file:///android_asset/public/offline.html");
                        });
                        return;
                    }
                    super.onReceivedError(view, request, error);
                }
            }
        );

        webView.setWebChromeClient(
            new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    super.onProgressChanged(view, newProgress);
                    mainHandler.post(() -> updateTopProgress(newProgress));
                }

                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    enterFullscreenVideo(view, callback);
                }

                @Override
                public void onHideCustomView() {
                    exitFullscreenVideo();
                }

                @Override
                public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message resultMsg
                ) {
                    WebView temp = new WebView(MainActivity.this);
                    temp.setWebViewClient(
                        new WebViewClient() {
                            @Override
                            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                                Uri u = req != null ? req.getUrl() : null;
                                if (u != null && !handleExternalScheme(u)) {
                                    if (OfflineCacheEngine.HOST.equalsIgnoreCase(u.getHost())) {
                                        view.loadUrl(u.toString());
                                    } else {
                                        try {
                                            startActivity(new Intent(Intent.ACTION_VIEW, u));
                                        } catch (Throwable ignored) {}
                                    }
                                }
                                v.destroy();
                                return true;
                            }
                        }
                    );
                    WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                    transport.setWebView(temp);
                    resultMsg.sendToTarget();
                    return true;
                }
            }
        );
    }

    /** Full native HTML5 fullscreen video support for product draping videos. */
    private void enterFullscreenVideo(View view, WebChromeClient.CustomViewCallback callback) {
        if (customFullscreenView != null) {
            if (callback != null) callback.onCustomViewHidden();
            return;
        }
        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) return;

        customFullscreenView = view;
        customViewCallback = callback;
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.addView(
            view,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        content.addView(
            fullscreenContainer,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        controller.hide(WindowInsetsCompat.Type.systemBars());
        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
    }

    private void exitFullscreenVideo() {
        if (customFullscreenView == null) return;
        FrameLayout content = findViewById(android.R.id.content);
        if (content != null && fullscreenContainer != null) {
            content.removeView(fullscreenContainer);
        }
        fullscreenContainer = null;
        customFullscreenView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        controller.show(WindowInsetsCompat.Type.systemBars());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
    }

    /** Routes dtbrand:// and https://dt.dt-brands.workers.dev/... deep links live. */
    private void handleDeepLinkIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        Uri data = intent.getData();
        String scheme = data.getScheme() != null ? data.getScheme().toLowerCase() : "";
        String targetUrl = null;
        if ("dtbrand".equals(scheme)) {
            String host = data.getHost() != null ? data.getHost() : "";
            String path = data.getPath() != null ? data.getPath() : "";
            String combined = host.isEmpty() ? path : "/" + host + path;
            String query = data.getEncodedQuery() != null ? "?" + data.getEncodedQuery() : "";
            targetUrl = OfflineCacheEngine.ORIGIN + combined + query;
        } else if (
            "https".equals(scheme) &&
            OfflineCacheEngine.HOST.equalsIgnoreCase(data.getHost())
        ) {
            targetUrl = data.toString();
        }
        if (targetUrl != null) {
            final String finalUrl = targetUrl;
            mainHandler.post(() -> {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().loadUrl(finalUrl);
                }
            });
        }
    }

    private boolean handleExternalScheme(Uri uri) {
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        boolean external =
            scheme.equals("upi") ||
            scheme.equals("tel") ||
            scheme.equals("mailto") ||
            scheme.equals("sms") ||
            scheme.equals("whatsapp") ||
            scheme.equals("intent") ||
            host.equals("wa.me") ||
            host.equals("api.whatsapp.com");
        if (!external) return false;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (Throwable ignored) {
            // App not installed — fail silently without crashing
        }
        return true;
    }

    private void attachOfflineBanner() {
        FrameLayout content = findViewById(android.R.id.content);
        if (content == null) return;

        offlineBanner = new TextView(this);
        offlineBanner.setText("Offline Mode — browsing saved catalogue");
        offlineBanner.setTextColor(Color.parseColor("#FAF5E8"));
        offlineBanner.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        offlineBanner.setGravity(Gravity.CENTER);
        int padH = dp(16);
        int padV = dp(9);
        offlineBanner.setPadding(padH, padV, padH, padV);

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#EB181512"));
        bg.setCornerRadius(dp(999));
        bg.setStroke(dp(1), Color.parseColor("#D4AF37"));
        offlineBanner.setBackground(bg);
        offlineBanner.setElevation(dp(8));

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL
        );
        lp.bottomMargin = dp(92);
        offlineBanner.setVisibility(cacheEngine.isOnline() ? View.GONE : View.VISIBLE);
        content.addView(offlineBanner, lp);
    }

    private void registerNetworkMonitor() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm == null) return;
            NetworkRequest req = new NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(@NonNull Network network) {
                    mainHandler.post(() -> updateConnectivityUi(true));
                }

                @Override
                public void onLost(@NonNull Network network) {
                    mainHandler.post(() -> updateConnectivityUi(false));
                }
            };
            cm.registerNetworkCallback(req, networkCallback);
        } catch (Throwable ignored) {
            // Safe fallback on restricted devices
        }
    }

    private void updateConnectivityUi(boolean online) {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge()
                .getWebView()
                .getSettings()
                .setCacheMode(online ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        }
        if (offlineBanner != null) {
            offlineBanner.setVisibility(online ? View.GONE : View.VISIBLE);
        }
        if (online) {
            lastBackgroundSyncMs = SystemClock.elapsedRealtime();
            cacheEngine.startBackgroundSync();
        }
    }

    /** Fullscreen video exit -> WebView history back -> double-tap-to-exit guard. */
    private void registerSmartBackNavigation() {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (customFullscreenView != null) {
                        exitFullscreenVideo();
                        return;
                    }
                    if (getBridge() != null && getBridge().getWebView() != null && getBridge().getWebView().canGoBack()) {
                        getBridge().getWebView().goBack();
                        return;
                    }
                    long now = SystemClock.elapsedRealtime();
                    if (now - lastBackPressedMs < BACK_EXIT_WINDOW_MS) {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                    } else {
                        lastBackPressedMs = now;
                        Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                    }
                }
            }
        );
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (ringAnimator != null) ringAnimator.cancel();
        if (barAnimator != null) barAnimator.cancel();
        if (customFullscreenView != null) exitFullscreenVideo();
        if (networkCallback != null) {
            try {
                ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
                if (cm != null) cm.unregisterNetworkCallback(networkCallback);
            } catch (Throwable ignored) {}
        }
        if (cacheEngine != null) cacheEngine.shutdown();
        super.onDestroy();
    }
}
