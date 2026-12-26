package com.dtbrand.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Flipkart-style silent background auto-download & stale-while-revalidate offline cache.
 *
 * Security invariants:
 *  - ONLY caches public GET resources from dt.dt-brands.workers.dev.
 *  - NEVER caches auth, cart, checkout, orders, payment, wishlist, admin, or user-private data.
 *  - Caps disk usage at 100 MB with automatic oldest-first eviction.
 *  - Atomic .tmp -> rename writes prevent corrupted files on interruption.
 */
final class OfflineCacheEngine {

    static final String ORIGIN = "https://dt.dt-brands.workers.dev";
    static final String HOST = "dt.dt-brands.workers.dev";

    private static final long MAX_CACHE_BYTES = 100L * 1024L * 1024L;
    private static final long MAX_SINGLE_FILE_BYTES = 4L * 1024L * 1024L;
    private static final long API_FRESH_MS = 2L * 60L * 1000L;
    private static final long ASSET_FRESH_MS = 24L * 60L * 60L * 1000L;
    private static final int MAX_PREFETCH_IMAGES = 80;
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 15_000;

    private static final Pattern MEDIA_URL_PATTERN = Pattern.compile(
        "\"(/(?:media|uploads)/[^\"\\\\\\s]+)\""
    );
    private static final Pattern ASSET_REF_PATTERN = Pattern.compile(
        "(?:href|src)=[\"'](/assets/[^\"'?#]+)(?:\\?[^\"']*)?[\"']"
    );

    private static final Set<String> PUBLIC_HTML_PATHS = new HashSet<>(
        Arrays.asList(
            "/",
            "/index.php",
            "/shop",
            "/shop.php",
            "/about-us",
            "/about-us.php",
            "/contact",
            "/contact.php",
            "/privacy",
            "/privacy.php",
            "/shipping",
            "/shipping.php",
            "/terms",
            "/terms.php"
        )
    );

    private final Context appContext;
    private final File cacheDir;
    private final ExecutorService syncExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "dt-offline-sync");
        t.setPriority(Thread.MIN_PRIORITY);
        t.setDaemon(true);
        return t;
    });
    private final AtomicBoolean syncRunning = new AtomicBoolean(false);
    private final Set<String> refreshingKeys = java.util.Collections.synchronizedSet(new HashSet<>());

    OfflineCacheEngine(Context context) {
        this.appContext = context.getApplicationContext();
        this.cacheDir = new File(appContext.getFilesDir(), "dt_offline_cache");
        if (!cacheDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            cacheDir.mkdirs();
        }
    }

    boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Throwable t) {
            return true;
        }
    }

    /**
     * Intercept public GET requests for instant offline-first & stale-while-revalidate loading.
     * Returns null when the WebView should handle the request normally (e.g. private APIs, POSTs).
     */
    WebResourceResponse intercept(WebResourceRequest request) {
        if (request == null || request.getUrl() == null) return null;
        if (!"GET".equalsIgnoreCase(request.getMethod())) return null;

        Uri uri = request.getUrl();
        if (!HOST.equalsIgnoreCase(uri.getHost())) return null;

        String path = uri.getPath();
        if (path == null || path.isEmpty()) path = "/";
        if (!isCacheablePublicPath(path)) return null;

        String canonicalUrl = uri.toString();
        String key = sha256(canonicalUrl);
        File dataFile = new File(cacheDir, key + ".bin");
        File metaFile = new File(cacheDir, key + ".meta");
        boolean online = isOnline();

        boolean hasCache = dataFile.exists() && dataFile.length() > 0 && metaFile.exists();
        if (hasCache) {
            long ageMs = System.currentTimeMillis() - dataFile.lastModified();
            long maxAge = path.startsWith("/api/") ? API_FRESH_MS : ASSET_FRESH_MS;
            if (online && ageMs > maxAge) {
                refreshInBackground(canonicalUrl, key);
            }
            if (!online || !isHtmlPath(path) || ageMs <= API_FRESH_MS) {
                WebResourceResponse cached = buildResponseFromDisk(dataFile, metaFile, path);
                if (cached != null) return cached;
            }
        }

        // No cache yet while online: let Chromium load normally (and warm copy asynchronously)
        if (online && !isHtmlPath(path)) {
            refreshInBackground(canonicalUrl, key);
        }
        return null;
    }

    /** Silently caches a visited public HTML page and its matching product API JSON when online. */
    void warmVisitedUrl(String rawUrl) {
        if (rawUrl == null || !isOnline()) return;
        try {
            Uri uri = Uri.parse(rawUrl);
            if (!HOST.equalsIgnoreCase(uri.getHost())) return;
            String path = uri.getPath();
            if (path == null || path.isEmpty()) path = "/";
            if (!isCacheablePublicPath(path)) return;
            if (!isHtmlPath(path)) return;

            final String pageUrl = rawUrl;
            final String finalPath = path;
            syncExecutor.execute(() -> {
                try {
                    byte[] body = fetchAndCache(pageUrl);
                    if (body != null && body.length > 0) {
                        Set<String> imgPaths = new HashSet<>();
                        extractMediaUrls(new String(body, StandardCharsets.UTF_8), imgPaths);
                        int c = 0;
                        for (String m : imgPaths) {
                            if (c++ >= 12 || isVideoPath(m)) break;
                            fetchAndCache(m.startsWith("http") ? m : ORIGIN + m);
                        }
                    }
                    // Also cache matching single-product API JSON for /product/<id>
                    Matcher pm = Pattern.compile("^/product/(\\d+)").matcher(finalPath);
                    if (pm.find()) {
                        String id = pm.group(1);
                        byte[] pJson = fetchAndCache(ORIGIN + "/api/products.php?id=" + id);
                        if (pJson != null && pJson.length > 0) {
                            Set<String> pImgs = new HashSet<>();
                            extractMediaUrls(new String(pJson, StandardCharsets.UTF_8), pImgs);
                            int c = 0;
                            for (String m : pImgs) {
                                if (c++ >= 12 || isVideoPath(m)) break;
                                fetchAndCache(m.startsWith("http") ? m : ORIGIN + m);
                            }
                        }
                    }
                    pruneCacheIfNeeded();
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    /** Silently downloads catalogue JSON, product/category images, and core pages/CSS/JS. */
    void startBackgroundSync() {
        if (!isOnline()) return;
        if (!syncRunning.compareAndSet(false, true)) return;

        syncExecutor.execute(() -> {
            try {
                // 1. Public live API JSON + extract every product/category/banner image
                Set<String> imagePaths = new HashSet<>();
                String[] apiUrls = new String[] {
                    ORIGIN + "/api/products.php?limit=200",
                    ORIGIN + "/api/products.php",
                    ORIGIN + "/api/categories.php",
                    ORIGIN + "/api/content.php",
                };
                for (String apiUrl : apiUrls) {
                    byte[] body = fetchAndCache(apiUrl);
                    if (body != null && body.length > 0) {
                        extractMediaUrls(new String(body, StandardCharsets.UTF_8), imagePaths);
                    }
                }

                // 2. Pre-warm core public HTML pages + their CSS/JS assets
                Set<String> assetPaths = new HashSet<>();
                for (String pagePath : new String[] { "/", "/shop", "/about-us", "/contact", "/privacy", "/shipping", "/terms" }) {
                    byte[] html = fetchAndCache(ORIGIN + pagePath);
                    if (html != null && html.length > 0) {
                        extractAssetRefs(new String(html, StandardCharsets.UTF_8), assetPaths);
                    }
                }
                for (String assetPath : assetPaths) {
                    if (!isVideoPath(assetPath)) {
                        fetchAndCache(ORIGIN + assetPath);
                    }
                }

                // 3. Silently cache live product/category/banner images (skip videos to save data)
                int count = 0;
                for (String mediaPath : imagePaths) {
                    if (count >= MAX_PREFETCH_IMAGES) break;
                    if (isVideoPath(mediaPath)) continue;
                    String full = mediaPath.startsWith("http") ? mediaPath : ORIGIN + mediaPath;
                    if (fetchAndCache(full) != null) {
                        count++;
                    }
                }

                pruneCacheIfNeeded();
            } catch (Throwable ignored) {
                // Never crash on background sync
            } finally {
                syncRunning.set(false);
            }
        });
    }

    void shutdown() {
        syncExecutor.shutdownNow();
    }

    private void refreshInBackground(String urlStr, String key) {
        if (!refreshingKeys.add(key)) return;
        syncExecutor.execute(() -> {
            try {
                fetchAndCache(urlStr);
            } finally {
                refreshingKeys.remove(key);
            }
        });
    }

    private byte[] fetchAndCache(String urlStr) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            if (!HOST.equalsIgnoreCase(url.getHost())) return null;
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("Accept", "*/*");
            conn.setRequestProperty("User-Agent", "DTBrandApp/1.0 OfflineCache");

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;

            long len = conn.getContentLengthLong();
            if (len > MAX_SINGLE_FILE_BYTES) return null;

            String contentType = conn.getContentType();
            if (contentType == null || contentType.isEmpty()) {
                contentType = guessMime(url.getPath());
            }

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            long total = 0;
            try (InputStream is = conn.getInputStream()) {
                int n;
                while ((n = is.read(buf)) != -1) {
                    total += n;
                    if (total > MAX_SINGLE_FILE_BYTES) return null;
                    out.write(buf, 0, n);
                }
            }
            byte[] bytes = out.toByteArray();
            if (bytes.length == 0) return null;

            // Strip viewport-fit=cover in cached HTML copies for consistent safe-area rendering
            if (contentType.toLowerCase(Locale.US).contains("text/html")) {
                String html = new String(bytes, StandardCharsets.UTF_8)
                    .replaceAll("(?i),\\s*viewport-fit=cover", "")
                    .replaceAll("(?i)viewport-fit=cover\\s*,?\\s*", "");
                bytes = html.getBytes(StandardCharsets.UTF_8);
            }

            String key = sha256(urlStr);
            atomicWrite(new File(cacheDir, key + ".bin"), bytes);
            atomicWrite(new File(cacheDir, key + ".meta"), contentType.getBytes(StandardCharsets.UTF_8));
            return bytes;
        } catch (Throwable t) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private WebResourceResponse buildResponseFromDisk(File dataFile, File metaFile, String path) {
        try {
            String rawMeta = readSmallText(metaFile);
            String mime = guessMime(path);
            String encoding = "utf-8";
            if (rawMeta != null && !rawMeta.isEmpty()) {
                String[] parts = rawMeta.split(";");
                if (parts.length > 0 && !parts[0].trim().isEmpty()) {
                    mime = parts[0].trim();
                }
                for (String p : parts) {
                    String lower = p.trim().toLowerCase(Locale.US);
                    if (lower.startsWith("charset=")) {
                        encoding = p.trim().substring(8).trim();
                    }
                }
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("X-DT-Offline-Cache", "HIT");
            headers.put("Cache-Control", "public, max-age=300");
            return new WebResourceResponse(
                mime,
                isBinaryMime(mime) ? null : encoding,
                200,
                "OK",
                headers,
                new FileInputStream(dataFile)
            );
        } catch (Throwable t) {
            return null;
        }
    }

    private boolean isCacheablePublicPath(String path) {
        String lower = path.toLowerCase(Locale.US);
        // Hard deny list for private/authenticated/mutating routes
        if (
            lower.startsWith("/admin") ||
            lower.startsWith("/api/auth") ||
            lower.startsWith("/api/cart") ||
            lower.startsWith("/api/orders") ||
            lower.startsWith("/api/payment") ||
            lower.startsWith("/api/payments") ||
            lower.startsWith("/api/wishlist") ||
            lower.startsWith("/api/user_") ||
            lower.startsWith("/api/mobile_") ||
            lower.startsWith("/api/admin") ||
            lower.startsWith("/api/coupons") ||
            lower.startsWith("/api/wholesale") ||
            lower.startsWith("/api/reseller") ||
            lower.startsWith("/api/retailer") ||
            lower.startsWith("/account") ||
            lower.startsWith("/cart") ||
            lower.startsWith("/checkout") ||
            lower.startsWith("/wishlist") ||
            lower.startsWith("/logout")
        ) {
            return false;
        }
        if (
            lower.equals("/api/products.php") ||
            lower.equals("/api/categories.php") ||
            lower.equals("/api/content.php")
        ) {
            return true;
        }
        if (lower.startsWith("/assets/") || lower.startsWith("/media/") || lower.startsWith("/uploads/")) {
            return !isVideoPath(lower);
        }
        if (PUBLIC_HTML_PATHS.contains(lower) || lower.startsWith("/product/")) {
            return true;
        }
        return false;
    }

    private static boolean isHtmlPath(String path) {
        String lower = path.toLowerCase(Locale.US);
        return (
            PUBLIC_HTML_PATHS.contains(lower) ||
            lower.startsWith("/product/") ||
            lower.endsWith(".html")
        );
    }

    private static boolean isVideoPath(String path) {
        String lower = path.toLowerCase(Locale.US);
        return lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov") || lower.endsWith(".m4v");
    }

    private static boolean isBinaryMime(String mime) {
        String m = mime.toLowerCase(Locale.US);
        return m.startsWith("image/") || m.startsWith("font/") || m.startsWith("audio/") || m.startsWith("video/");
    }

    private static String guessMime(String path) {
        if (path == null) return "application/octet-stream";
        String l = path.toLowerCase(Locale.US);
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".js") || l.endsWith(".mjs")) return "application/javascript";
        if (l.endsWith(".json") || l.endsWith(".php")) return "application/json";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".webp")) return "image/webp";
        if (l.endsWith(".gif")) return "image/gif";
        if (l.endsWith(".woff2")) return "font/woff2";
        if (l.endsWith(".woff")) return "font/woff";
        if (l.endsWith(".ico")) return "image/x-icon";
        return "text/html";
    }

    private static void extractMediaUrls(String json, Set<String> out) {
        Matcher m = MEDIA_URL_PATTERN.matcher(json);
        while (m.find()) {
            String path = m.group(1);
            if (path != null && !isVideoPath(path)) {
                out.add(path);
            }
        }
    }

    private static void extractAssetRefs(String html, Set<String> out) {
        Matcher m = ASSET_REF_PATTERN.matcher(html);
        while (m.find()) {
            String path = m.group(1);
            if (path != null && !isVideoPath(path)) {
                out.add(path);
            }
        }
    }

    private static void atomicWrite(File target, byte[] data) throws Exception {
        File tmp = new File(target.getParentFile(), target.getName() + ".tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(data);
            fos.flush();
        }
        if (target.exists()) {
            //noinspection ResultOfMethodCallIgnored
            target.delete();
        }
        if (!tmp.renameTo(target)) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    private static String readSmallText(File file) {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[(int) Math.min(file.length(), 1024)];
            int n = fis.read(buf);
            if (n <= 0) return "";
            return new String(buf, 0, n, StandardCharsets.UTF_8);
        } catch (Throwable t) {
            return "";
        }
    }

    private void pruneCacheIfNeeded() {
        File[] files = cacheDir.listFiles();
        if (files == null) return;
        long total = 0;
        List<File> bins = new ArrayList<>();
        for (File f : files) {
            total += f.length();
            if (f.getName().endsWith(".bin")) bins.add(f);
        }
        if (total <= MAX_CACHE_BYTES) return;
        bins.sort(Comparator.comparingLong(File::lastModified));
        for (File bin : bins) {
            if (total <= MAX_CACHE_BYTES * 8 / 10) break;
            String base = bin.getName().replace(".bin", "");
            File meta = new File(cacheDir, base + ".meta");
            total -= bin.length();
            //noinspection ResultOfMethodCallIgnored
            bin.delete();
            if (meta.exists()) {
                total -= meta.length();
                //noinspection ResultOfMethodCallIgnored
                meta.delete();
            }
        }
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format(Locale.US, "%02x", b));
            }
            return sb.toString();
        } catch (Throwable t) {
            return String.valueOf(Math.abs(input.hashCode()));
        }
    }
}
