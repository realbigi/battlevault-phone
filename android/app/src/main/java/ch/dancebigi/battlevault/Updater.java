package ch.dancebigi.battlevault;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.ProgressBar;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 📲 Update the app inside the app (note #23).
 *
 * Before, "Update" handed the APK link to the phone's browser. The browser had to
 * follow two GitHub redirects to a signed link that expires after a few minutes,
 * and when its download stalled nothing retried it — "it downloads but never
 * finishes". Now the app fetches the file itself (the exact release, not
 * "latest"), shows the progress, retries, checks the size, and hands it straight
 * to Android's installer. The first time, Android asks once whether BattleVault
 * may install updates.
 */
class Updater {
    static final String ACTION_STATUS = "ch.dancebigi.battlevault.INSTALL_STATUS";
    private static final int TRIES = 4;

    private final MainActivity act;
    private final String url;       // the release's own battlevault.apk
    private final long size;        // bytes, from the release (0 = unknown)
    private AlertDialog dialog;
    private TextView text;
    private ProgressBar bar;
    private volatile boolean cancelled;
    private boolean waitingForPermission;

    Updater(MainActivity act, String url, long size) {
        this.act = act;
        this.url = url;
        this.size = size;
    }

    private File apk() { return new File(act.getCacheDir(), "update.apk"); }

    /** Show the progress dialog and download in the background. */
    void start() {
        cancelled = false;
        LinearLayout box = new LinearLayout(act);
        box.setOrientation(LinearLayout.VERTICAL);
        int p = (int) (20 * act.getResources().getDisplayMetrics().density);
        box.setPadding(p, p / 2, p, 0);
        text = new TextView(act);
        text.setText("Starting the download…");
        bar = new ProgressBar(act, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(1000);
        bar.setIndeterminate(size <= 0);
        box.addView(text);
        box.addView(bar);
        dialog = new AlertDialog.Builder(act)
                .setTitle("Updating BattleVault")
                .setView(box)
                .setCancelable(false)
                .setNegativeButton("Cancel", (d, w) -> cancelled = true)
                .show();
        new Thread(this::download, "bv-update").start();
    }

    private void download() {
        String why = "no connection";
        for (int i = 0; i < TRIES && !cancelled; i++) {
            if (i > 0) {
                final int n = i + 1;
                ui(() -> text.setText("Trying again (" + n + " of " + TRIES + ")…"));
                sleep(2000L * i);
                if (cancelled) return;
            }
            try {
                fetch();
                if (!cancelled) ui(this::install);
                return;
            } catch (Exception e) {
                why = e.getMessage() == null ? e.toString() : e.getMessage();
            }
        }
        if (cancelled) return;
        final String w = why;
        ui(() -> failed("The download didn't finish (" + w + ")."));
    }

    /** One try. GitHub sends us on to its file server; HttpURLConnection follows https → https. */
    private void fetch() throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "BattleVaultApp");
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);          // no byte for 20 s = stalled → next try
        int status = c.getResponseCode();
        if (status != 200) { c.disconnect(); throw new Exception("GitHub answered " + status); }
        long total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : size;
        File tmp = new File(act.getCacheDir(), "update.apk.part");
        long got = 0;
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
            byte[] buf = new byte[32768];
            int n;
            long shown = 0;
            while ((n = in.read(buf)) > 0) {
                if (cancelled) throw new Exception("cancelled");
                out.write(buf, 0, n);
                got += n;
                if (got - shown > 16384 || got == total) {
                    shown = got;
                    final long g = got, t = total;
                    ui(() -> progress(g, t));
                }
            }
        } finally {
            c.disconnect();
        }
        if (got == 0 || (total > 0 && got != total)) throw new Exception("got " + kb(got) + " of " + kb(total));
        if (size > 0 && got != size) throw new Exception("size " + kb(got) + ", expected " + kb(size));
        File f = apk();
        if (f.exists() && !f.delete()) throw new Exception("can't replace the old download");
        if (!tmp.renameTo(f)) throw new Exception("can't keep the file");
    }

    private void progress(long got, long total) {
        if (dialog == null) return;
        if (total > 0) {
            bar.setIndeterminate(false);
            bar.setProgress((int) (1000 * got / total));
            text.setText("Downloading… " + kb(got) + " of " + kb(total));
        } else {
            text.setText("Downloading… " + kb(got));
        }
    }

    /** Hand the file to Android's installer (asks "Install?"; the sign-in and edits stay). */
    void install() {
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            close();
            new AlertDialog.Builder(act)
                    .setTitle("One-time permission")
                    .setMessage("Android asks once whether BattleVault may install its own updates.\n\n"
                            + "On the next screen turn on \"Allow from this source\", then tap ← back.")
                    .setPositiveButton("Open settings", (d, w) -> {
                        waitingForPermission = true;
                        try {
                            act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + act.getPackageName())));
                        } catch (Exception e) {
                            waitingForPermission = false;
                            failed("Couldn't open the settings.");
                        }
                    })
                    .setNegativeButton("Later", null)
                    .show();
            return;
        }
        try {
            if (dialog != null) text.setText("Opening the installer…");
            PackageInstaller pi = act.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            sp.setAppPackageName(act.getPackageName());
            int id = pi.createSession(sp);
            try (PackageInstaller.Session s = pi.openSession(id)) {
                File f = apk();
                try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("battlevault.apk", 0, f.length())) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    s.fsync(out);
                }
                Intent back = new Intent(act, MainActivity.class).setAction(ACTION_STATUS);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                s.commit(PendingIntent.getActivity(act, 23, back, flags).getIntentSender());
            }
        } catch (Exception e) {
            failed("The installer didn't start (" + e.getMessage() + ").");
        }
    }

    /** Back from the "install unknown apps" settings screen. */
    void onResume() {
        if (!waitingForPermission) return;
        waitingForPermission = false;
        if (apk().exists()) install();
    }

    /** Android's installer reports back here (MainActivity.onNewIntent). */
    void onStatus(Intent i) {
        int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                try { act.startActivity(confirm); } catch (Exception e) { failed("The installer didn't open."); }
            }
            return;
        }
        if (st == PackageInstaller.STATUS_SUCCESS) { close(); return; }   // Android restarts the app
        if (st == PackageInstaller.STATUS_FAILURE_ABORTED) { close(); return; }   // "Cancel" in the installer
        String msg = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        failed("Android didn't install it" + (msg == null ? "." : " (" + msg + ")."));
    }

    private void failed(String why) {
        close();
        new AlertDialog.Builder(act)
                .setTitle("Update didn't finish")
                .setMessage(why + "\n\nNothing changed — the app you have keeps working.")
                .setPositiveButton("Try again", (d, w) -> start())
                .setNeutralButton("Use the browser", (d, w) -> act.openOutsidePublic(Uri.parse(url)))
                .setNegativeButton("Later", null)
                .show();
    }

    private void close() {
        if (dialog != null) { try { dialog.dismiss(); } catch (Exception ignored) { } }
        dialog = null;
    }

    private void ui(Runnable r) { act.runOnUiThread(() -> { if (!act.isFinishing()) r.run(); }); }

    private static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { } }

    private static String kb(long b) { return b >= 1048576 ? String.format("%.1f MB", b / 1048576.0) : (b + 1023) / 1024 + " KB"; }
}
