package ch.dancebigi.battlevault;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.content.pm.PackageManager;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.GZIPInputStream;

/**
 * BattleVault on the phone.
 *
 * The screens are the phone web app on GitHub Pages, loaded fresh each time the
 * app opens — so new features arrive without installing anything. This shell
 * only adds what a website isn't allowed to do: talk to pCloud's API like the
 * laptop does. pCloud refuses file links to websites ("Invalid link referer"),
 * so the page hands its pCloud requests to Bridge, which sends them from the
 * app itself (no website attached).
 *
 * Video (DAN-330): pCloud makes a 720p stream on the fly (FLV, no CORS headers).
 * The page asks for <page>/__bvstream?u=<pCloud stream link>; the app fetches
 * that link itself and hands the bytes over as if they came from the page's
 * own site, so the page's player (mpegts.js) may read them.
 */
public class MainActivity extends Activity {
    static final String HOST = "realbigi.github.io";
    static final String BASE = "https://" + HOST + "/battlevault-phone/";
    static final String RELEASES = "https://api.github.com/repos/realbigi/battlevault-phone/releases/latest";
    static final String APK = "https://github.com/realbigi/battlevault-phone/releases/latest/download/battlevault.apk";

    private WebView web;
    private View fullView;
    private WebChromeClient.CustomViewCallback fullCb;
    private ValueCallback<Uri[]> pickWait;   // 🖼 DAN-349: a file picker the page opened
    private PermissionRequest micWait;      // 🎙 waiting for Android's microphone answer (DAN-344)
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    /** 📲 The in-app update (note #23), while one runs. */
    private Updater updater;
    /** Text shared to the app (DAN-324), until the page takes it. */
    private volatile String pendingShare;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(Color.parseColor("#111214"));
        getWindow().setNavigationBarColor(Color.parseColor("#111214"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#111214"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " BattleVaultApp/" + BuildConfig.VERSION_CODE);

        web.addJavascriptInterface(new Bridge(), "BVNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;          // our own pages stay in the app
                openOutside(u);                                      // anything else: the phone's browser
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return stream(req);
            }
        });
        // requests that pass through the page's offline cache (sw.js) land here
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest req) {
                return stream(req);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback cb) {   // video full screen
                fullView = view;
                fullCb = cb;
                ((ViewGroup) getWindow().getDecorView()).addView(view,
                        new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }

            @Override
            public void onHideCustomView() {
                leaveFullScreen();
            }

            // 🖼 DAN-349: <input type=file> in the page (note pictures) opens Android's picker
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (pickWait != null) pickWait.onReceiveValue(null);
                pickWait = cb;
                try {
                    Intent i = params.createIntent();
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(Intent.createChooser(i, "Pictures"), 349);
                    return true;
                } catch (Exception e) {
                    pickWait = null;
                    cb.onReceiveValue(null);
                    return false;
                }
            }

            // 🎙 DAN-344: the page's voice memos — only our own page, only the microphone
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean ours = req.getOrigin() != null && HOST.equals(req.getOrigin().getHost());
                    boolean mic = java.util.Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                    if (!ours || !mic) { req.deny(); return; }
                    if (checkSelfPermission("android.permission.RECORD_AUDIO") == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        if (micWait != null) micWait.deny();
                        micWait = req;
                        requestPermissions(new String[]{"android.permission.RECORD_AUDIO"}, 344);
                    }
                });
            }
        });

        keepShare(getIntent());
        if (saved != null) web.restoreState(saved);
        else web.loadUrl(urlFor(getIntent()));
        if (Updater.ACTION_STATUS.equals(getIntent().getAction())) {   // the installer came back after Android closed us
            updater = new Updater(this, APK, 0);
            updater.onStatus(getIntent());
        } else {
            checkForUpdate();
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != 349 || pickWait == null) return;
        Uri[] got = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                got = new Uri[n];
                for (int k = 0; k < n; k++) got[k] = data.getClipData().getItemAt(k).getUri();
            } else if (data.getData() != null) {
                got = new Uri[]{data.getData()};
            }
        }
        pickWait.onReceiveValue(got);
        pickWait = null;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code != 344 || micWait == null) return;
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED)
            micWait.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else micWait.deny();
        micWait = null;
    }

    /** The page checks for this: this app lets it use the microphone (DAN-344). */
        @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (Updater.ACTION_STATUS.equals(intent.getAction())) {   // Android's installer reporting back
            if (updater == null) updater = new Updater(this, APK, 0);
            updater.onStatus(intent);
            return;
        }
        setIntent(intent);
        if (keepShare(intent)) {                 // page already open: hand it over now
            web.evaluateJavascript("(function(){if(window.__bvShare){var t=BVNative.takeShare();if(t)window.__bvShare(t)}})()", null);
            return;
        }
        if (intent.getData() != null) web.loadUrl(urlFor(intent));
    }

    /** "Share → BattleVault" (DAN-324): keep the shared text for the page; the page asks with takeShare(). */
    private boolean keepShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        CharSequence t = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (t == null || t.length() == 0) return false;
        pendingShare = t.toString();
        intent.setAction(Intent.ACTION_MAIN);    // a later restart doesn't share it again
        return true;
    }

    /** battlevault://pair?cid=…&folder=…&access_token=…&hostname=… → the page's own setup link. */
    private String urlFor(Intent intent) {
        Uri d = intent == null ? null : intent.getData();
        if (d == null || !"battlevault".equals(d.getScheme())) return BASE;
        StringBuilder q = new StringBuilder(), h = new StringBuilder();
        for (String k : new String[]{"cid", "folder"}) add(q, k, d.getQueryParameter(k));
        for (String k : new String[]{"access_token", "hostname"}) add(h, k, d.getQueryParameter(k));
        return BASE + (q.length() > 0 ? "?" + q : "") + (h.length() > 0 ? "#" + h : "");
    }

    private static void add(StringBuilder sb, String k, String v) {
        if (v == null || v.isEmpty()) return;
        try {
            if (sb.length() > 0) sb.append('&');
            sb.append(k).append('=').append(URLEncoder.encode(v, "UTF-8"));
        } catch (Exception ignored) { }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (updater != null) updater.onResume();   // back from "allow installing updates"
    }

    void openOutsidePublic(Uri u) { openOutside(u); }

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (Exception ignored) { }
    }

    private void leaveFullScreen() {
        if (fullView == null) return;
        ((ViewGroup) getWindow().getDecorView()).removeView(fullView);
        fullView = null;
        if (fullCb != null) fullCb.onCustomViewHidden();
        fullCb = null;
    }

    @Override
    public void onBackPressed() {
        if (fullView != null) { leaveFullScreen(); return; }
        // the page's own ← button first; on the home screen, back closes the app
        web.evaluateJavascript(
                "(function(){var b=document.getElementById('back');if(b&&!b.hidden){b.click();return 1}return 0})()",
                v -> { if (!"1".equals(v)) finish(); });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    // ── pCloud requests for the page ─────────────────────────────────────────
    class Bridge {
        @JavascriptInterface
        public int version() { return BuildConfig.VERSION_CODE; }

        @JavascriptInterface
        public void get(String id, String url) { send(id, url, null, null, false); }

        /** ⚡ note #24: a packed file (snapshot.json.gz, ~10× smaller), handed over unpacked as text. */
        @JavascriptInterface
        public void getGz(String id, String url) { send(id, url, null, null, true); }

        /** The page checks for this: this app serves <page>/__bvstream (DAN-330). */
        @JavascriptInterface
        public int streamProxy() { return 1; }

        /** The page checks for this: this app lets it use the microphone (DAN-344). */
        @JavascriptInterface
        public int mic() { return 1; }

        /** The shared text once, then "" — on start-up and when a share arrives (DAN-324). */
        @JavascriptInterface
        public String takeShare() {
            String t = pendingShare;
            pendingShare = null;
            return t == null ? "" : t;
        }

        /** 🔔 DAN-325: where the background check reads notify.json — the page's own pCloud sign-in. */
        @JavascriptInterface
        public int notifySetup(String host, String key, String token, String folder) {
            if (!allowed("https://" + host + "/")) return 0;
            Notify.setup(MainActivity.this, host, "auth".equals(key) ? "auth" : "access_token", token, folder);
            if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED
                    && !Notify.prefs(MainActivity.this).getBoolean("asked", false)) {
                Notify.prefs(MainActivity.this).edit().putBoolean("asked", true).apply();   // ask once; Android settings after that
                runOnUiThread(() -> requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 325));
            }
            return 1;
        }

        /** 🔔 Check notify.json right now (for trying it out). */
        @JavascriptInterface
        public void notifyNow() {
            pool.submit(() -> { try { Notify.check(MainActivity.this); } catch (Exception ignored) { } });
        }

        @JavascriptInterface
        public void upload(String id, String url, String filename, String text) { send(id, url, filename, text, false); }

        /** ⬇ DAN-361: a finished clip straight from its pCloud link into the gallery
         *  (Movies/BattleVault) — Android's own downloader, no copy kept by the app.
         *  false = couldn't (the page then hands the link to the browser). */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public boolean download(String url, String name) {
            if (!allowed(url)) return false;
            try {
                String safe = (name == null || name.isEmpty() ? "battlevault.mp4" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.setTitle(safe);
                r.setDescription("BattleVault");
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_MOVIES, "BattleVault/" + safe);
                r.allowScanningByMediaScanner();          // shows up in the gallery (automatic from Android 10 on)
                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm == null) return false;
                dm.enqueue(r);
                return true;
            } catch (Exception e) {
                return false;                             // e.g. Android 7–9 without storage permission
            }
        }

        /** 📋 DAN-361: the caption into the clipboard (the WebView's own clipboard API isn't reliable). */
        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Caption", text == null ? "" : text));
            });
        }

        /** 📸 DAN-361: open the Instagram app (its website when it isn't installed). */
        @JavascriptInterface
        public void openInstagram() {
            runOnUiThread(() -> {
                Intent i = getPackageManager().getLaunchIntentForPackage("com.instagram.android");
                if (i != null) {
                    try { startActivity(i); return; } catch (Exception ignored) { }
                }
                openOutside(Uri.parse("https://www.instagram.com/"));
            });
        }
    }

    /** Only pCloud, only https — the page can't use the app to reach anything else. */
    static boolean allowed(String url) {
        try {
            URL u = new URL(url);
            String h = u.getHost().toLowerCase();
            return "https".equals(u.getProtocol()) && (h.equals("pcloud.com") || h.endsWith(".pcloud.com"));
        } catch (Exception e) {
            return false;
        }
    }

    private void send(String id, String url, String filename, String text, boolean gz) {
        pool.submit(() -> {
            int status = 0;
            String body;
            try {
                if (!allowed(url)) throw new Exception("not a pCloud address");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(120000);
                if (filename != null) {
                    String b = "----bv" + System.nanoTime();
                    c.setDoOutput(true);
                    c.setRequestMethod("POST");
                    c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + b);
                    try (OutputStream o = c.getOutputStream()) {
                        o.write(("--" + b + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
                                + filename.replace("\"", "") + "\"\r\nContent-Type: application/json\r\n\r\n")
                                .getBytes(StandardCharsets.UTF_8));
                        o.write(text.getBytes(StandardCharsets.UTF_8));
                        o.write(("\r\n--" + b + "--\r\n").getBytes(StandardCharsets.UTF_8));
                    }
                }
                status = c.getResponseCode();
                InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                if (in != null && gz && status < 400) {
                    BufferedInputStream b = new BufferedInputStream(in);
                    b.mark(2);
                    int m1 = b.read(), m2 = b.read();
                    b.reset();
                    in = (m1 == 0x1f && m2 == 0x8b) ? new GZIPInputStream(b, 65536) : b;   // already unpacked on the way: as it is
                }
                body = in == null ? "" : read(in);
            } catch (Exception e) {
                body = String.valueOf(e.getMessage());
            }
            final String js = "window.__bvHttp&&window.__bvHttp(" + JSONObject.quote(id) + "," + status + ","
                    + JSONObject.quote(body) + ")";
            runOnUiThread(() -> web.evaluateJavascript(js, null));
        });
    }

    // ── pCloud's 720p stream for the page's player (DAN-330) ───────────────
    /** Runs on a WebView network thread, so it may wait for pCloud. null = not ours, load as usual. */
    private WebResourceResponse stream(WebResourceRequest req) {
        Uri u = req.getUrl();
        if (!HOST.equals(u.getHost()) || u.getPath() == null || !u.getPath().endsWith("/__bvstream")) return null;
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-store");
        String target = u.getQueryParameter("u");
        if (target == null || !allowed(target)) return fail(403, "Forbidden", h);
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(target).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);       // pCloud makes the stream as it goes
            String range = req.getRequestHeaders() == null ? null : req.getRequestHeaders().get("Range");
            if (range != null) c.setRequestProperty("Range", range);
            int status = c.getResponseCode();
            if (status >= 400) { c.disconnect(); return fail(status, "pCloud error", h); }
            String type = c.getContentType();
            return new WebResourceResponse(type == null ? "video/x-flv" : type.split(";")[0].trim(), null,
                    status, status == 206 ? "Partial Content" : "OK", h, c.getInputStream());
        } catch (Exception e) {
            return fail(502, "No connection", h);
        }
    }

    private static WebResourceResponse fail(int status, String why, Map<String, String> h) {
        return new WebResourceResponse("text/plain", "utf-8", status, why, h,
                new ByteArrayInputStream(why.getBytes(StandardCharsets.UTF_8)));
    }

    private static String read(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toString("UTF-8");
    }

    // ── a newer app on GitHub? (rare: the screens update by themselves) ──────
    private void checkForUpdate() {
        pool.submit(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(RELEASES).openConnection();
                c.setRequestProperty("User-Agent", "BattleVaultApp");
                c.setConnectTimeout(10000);
                c.setReadTimeout(15000);
                if (c.getResponseCode() != 200) return;
                JSONObject rel = new JSONObject(read(c.getInputStream()));
                String tag = rel.optString("tag_name", "");
                int latest = Integer.parseInt(tag.replaceAll("[^0-9]", ""));
                if (latest <= BuildConfig.VERSION_CODE) return;
                // this release's own file (not "latest", which may move on while downloading)
                String url = APK;
                long size = 0;
                org.json.JSONArray assets = rel.optJSONArray("assets");
                for (int i = 0; assets != null && i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    if ("battlevault.apk".equals(a.optString("name"))) {
                        url = a.optString("browser_download_url", APK);
                        size = a.optLong("size", 0);
                    }
                }
                final String fUrl = url;
                final long fSize = size;
                runOnUiThread(() -> new AlertDialog.Builder(this)
                        .setTitle("New BattleVault app")
                        .setMessage("A newer version of the app is ready. Download and install it? Your sign-in and edits stay.")
                        .setPositiveButton("Update", (d, w) -> {
                            updater = new Updater(this, fUrl, fSize);
                            updater.start();
                        })
                        .setNegativeButton("Later", null)
                        .show());
            } catch (Exception ignored) { }
        });
    }
}
