package ch.dancebigi.battlevault;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 🔔 Notifications without a server (DAN-325).
 *
 * The laptop keeps a small notify.json next to snapshot.json in the phone
 * folder on pCloud. About every 15 minutes (when there is a connection) Android
 * runs this job: it reads notify.json and shows a notification for each item
 * it hasn't shown before. The very first check only remembers what is there,
 * so installing doesn't bring a flood of old news.
 */
public class Notify extends JobService {
    static final int JOB_ID = 325;
    static final String PREFS = "bvnotify";
    static final String CHANNEL = "bv";

    /** The page hands over where to look (its own pCloud sign-in) and switches the check on. */
    static void setup(Context ctx, String host, String key, String token, String folder) {
        prefs(ctx).edit().putString("host", host).putString("key", key)
                .putString("token", token).putString("folder", folder).apply();
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;   // already on
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, Notify.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)                                   // survives a restart of the phone
                .build());
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            try { check(this); } catch (Exception ignored) { }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return true; }

    /** Read notify.json → a notification per new item. */
    static void check(Context ctx) throws Exception {
        SharedPreferences p = prefs(ctx);
        String host = p.getString("host", ""), key = p.getString("key", "access_token");
        String token = p.getString("token", ""), folder = p.getString("folder", "");
        if (host.isEmpty() || token.isEmpty() || folder.isEmpty()) return;
        String api = "https://" + host + "/getfilelink?" + key + "=" + URLEncoder.encode(token, "UTF-8")
                + "&path=" + URLEncoder.encode(folder + "/notify.json", "UTF-8");
        if (!MainActivity.allowed(api)) return;
        JSONObject link = new JSONObject(get(api));
        if (link.optInt("result", -1) != 0) return;               // no file yet / signed out: try next time
        String url = "https://" + link.getJSONArray("hosts").getString(0) + link.getString("path");
        if (!MainActivity.allowed(url)) return;
        JSONArray items = new JSONObject(get(url)).optJSONArray("items");
        if (items == null) return;

        JSONArray seen = new JSONArray(p.getString("seen", "[]"));
        java.util.HashSet<String> old = new java.util.HashSet<>();
        for (int i = 0; i < seen.length(); i++) old.add(seen.getString(i));
        boolean first = !p.getBoolean("primed", false);
        String cutoff = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT)
                .format(new Date(System.currentTimeMillis() - 3L * 24 * 3600 * 1000));
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        channel(nm);
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.getJSONObject(i);
            String id = it.optString("id");
            if (id.isEmpty() || old.contains(id)) continue;
            old.add(id);
            seen.put(id);
            if (first || it.optString("t").compareTo(cutoff) < 0) continue;   // old news: remember only
            show(ctx, nm, id, it.optString("title", "BattleVault"), it.optString("text"));
        }
        JSONArray keep = new JSONArray();                          // the last 200 ids are enough
        for (int i = Math.max(0, seen.length() - 200); i < seen.length(); i++) keep.put(seen.getString(i));
        p.edit().putString("seen", keep.toString()).putBoolean("primed", true).apply();
    }

    static void channel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "BattleVault", NotificationManager.IMPORTANCE_DEFAULT));
    }

    @SuppressWarnings("deprecation")
    static void show(Context ctx, NotificationManager nm, String id, String title, String text) {
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CHANNEL) : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_stat_bv).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi).setAutoCancel(true);
        try { nm.notify(id.hashCode(), b.build()); } catch (SecurityException ignored) { }   // notifications off
    }

    static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        try (InputStream in = c.getResponseCode() >= 400 ? c.getErrorStream() : c.getInputStream()) {
            if (in == null) return "{}";
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }
}
