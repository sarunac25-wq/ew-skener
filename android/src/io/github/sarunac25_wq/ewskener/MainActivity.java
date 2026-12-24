package io.github.sarunac25_wq.ewskener;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * EW Skener: skener sa GitHub Pages u WebView-u. Skener se ažurira sam (nova verzija stranice),
 * aplikacija dodaje Android obaveštenja, vibraciju, ekran uvek upaljen i rad u pozadini.
 */
public class MainActivity extends Activity {
    static final String HOST = "sarunac25-wq.github.io";
    static final String PATH = "/ew-skener/";
    static final String HOME = "https://" + HOST + PATH + "ew-skener.html";
    static final String CH_ALERT = "alerts", CH_MOVE = "movers", CH_QUIET = "quiet", CH_BG = "bg";
    static final int REQ_NOTIF = 7;
    static final long TICK_MS = 5000;

    static WeakReference<MainActivity> current = new WeakReference<>(null);

    FrameLayout root;
    WebView web;
    View offline;
    SharedPreferences prefs;
    final Handler ui = new Handler(Looper.getMainLooper());
    volatile String curUrl = "";
    volatile boolean bg, visible;
    boolean mainError;
    int notifSeq = 100;

    final Runnable tick = new Runnable() {
        @Override public void run() {
            if (bg && !visible) { callJs("tick", "0"); LiveService.refresh(); ui.postDelayed(this, TICK_MS); }
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = new WeakReference<>(this);
        prefs = getSharedPreferences("ews", MODE_PRIVATE);
        bg = prefs.getBoolean("bg", false);
        createChannels();

        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF10161D);
        setContentView(root);
        edgeToEdge();
        try {
            createWebView();
        } catch (RuntimeException e) {   // Android System WebView je isključen ili se upravo ažurira
            web = null;
            noWebView();
            return;
        }

        String url = getIntent() != null ? getIntent().getStringExtra("url") : null;
        web.loadUrl(url != null && isOurs(url) ? url : HOME);
        if (url != null && !url.isEmpty() && !isOurs(url)) route(url);

        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("notifAsked", false)
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("notifAsked", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        }
    }

    /* ---------------- prikaz preko celog ekrana, sa razmakom za statusnu traku, isečak i tastaturu ---------------- */
    @SuppressWarnings("deprecation")
    void edgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars()
                            | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(i.left, i.top, i.right, i.bottom);
                    return WindowInsets.CONSUMED;
                }
                int top = in.getSystemWindowInsetTop();
                if (Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null)
                    top = Math.max(top, in.getDisplayCutout().getSafeInsetTop());
                v.setPadding(in.getSystemWindowInsetLeft(), top, in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
                return in.consumeSystemWindowInsets();
            }
        });
        root.requestApplyInsets();
    }

    /* ---------------- WebView ---------------- */
    void createWebView() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF10161D);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);          // target="_blank" ide kroz shouldOverrideUrlLoading
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUserAgentString(s.getUserAgentString() + " EWSkenerApp/" + versionName());
        web.addJavascriptInterface(new Bridge(), "EWSAndroid");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String s = u.toString(), sch = u.getScheme() == null ? "" : u.getScheme();
                if (isOurs(s) && !String.valueOf(u.getPath()).endsWith(".apk")) return false;
                if (sch.equals("about") || sch.equals("data") || sch.equals("blob") || sch.equals("javascript")) return true;
                if (r.isForMainFrame() || r.hasGesture()) route(s);
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) {
                curUrl = url == null ? "" : url;
                mainError = false;
            }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
                curUrl = url == null ? "" : url;
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (!mainError) showOffline(false);
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) { mainError = true; showOffline(true); }
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // Android je ugasio proces stranice (memorija): napravi novi WebView umesto da se aplikacija sruši
                if (v == web) {
                    root.removeView(web);
                    web.destroy();
                    createWebView();
                    web.loadUrl(HOME);
                } else {
                    v.destroy();
                }
                return true;
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> openExternal(url));
        root.addView(web, 0, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    void showOffline(boolean on) {
        if (on && offline == null) {
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setBackgroundColor(0xFF10161D);
            int pad = dp(28);
            box.setPadding(pad, pad, pad, pad);
            TextView t = new TextView(this);
            t.setText("Skener ne može da se učita.\nProveri internet (ili VPN) i pokušaj ponovo.");
            t.setTextColor(0xFFE8EEF5);
            t.setTextSize(17);
            t.setGravity(Gravity.CENTER);
            Button b = new Button(this);
            b.setText("Pokušaj ponovo");
            b.setOnClickListener(x -> {
                String u = web.getUrl();
                if (u != null && isOurs(u)) web.reload(); else web.loadUrl(HOME);
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(20);
            box.addView(t);
            box.addView(b, lp);
            offline = box;
            root.addView(offline, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        }
        if (offline != null) offline.setVisibility(on ? View.VISIBLE : View.GONE);
    }

    void noWebView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        int pad = dp(28);
        box.setPadding(pad, pad, pad, pad);
        TextView t = new TextView(this);
        t.setText("Telefon trenutno nema Android System WebView (isključen je ili se ažurira).\nUključi ga u Podešavanja → Aplikacije, ili otvori skener u browseru.");
        t.setTextColor(0xFFE8EEF5);
        t.setTextSize(17);
        t.setGravity(Gravity.CENTER);
        Button b = new Button(this);
        b.setText("Otvori u browseru");
        b.setOnClickListener(x -> openExternal(HOME));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(20);
        box.addView(t);
        box.addView(b, lp);
        root.addView(box, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    static boolean isOurs(String s) {
        if (s == null) return false;
        try {
            Uri u = Uri.parse(s);
            return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPort() == -1
                    && u.getUserInfo() == null && u.getPath() != null && u.getPath().startsWith(PATH);
        } catch (Exception e) {
            return false;
        }
    }

    /* ---------------- linkovi van skenera: TradingView aplikacija, Bybit, browser ---------------- */
    void route(String s) {
        if (s.startsWith("intent:")) openIntentUrl(s); else openExternal(s);
    }

    void openIntentUrl(String s) {
        Intent it;
        try { it = Intent.parseUri(s, Intent.URI_INTENT_SCHEME); } catch (Exception e) { return; }
        it.addCategory(Intent.CATEGORY_BROWSABLE);
        it.setComponent(null);
        it.setSelector(null);
        it.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);   // bez dozvola za fajlove i sličnog iz linka
        try { startActivity(it); return; } catch (ActivityNotFoundException | SecurityException e) { /* nema te aplikacije */ }
        String fb = it.getStringExtra("browser_fallback_url");
        if (fb != null && (fb.startsWith("https://") || fb.startsWith("http://"))) { openExternal(fb); return; }
        if (it.getPackage() != null) openExternal("https://play.google.com/store/apps/details?id=" + it.getPackage());
    }

    void openExternal(String s) {
        try {
            Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse(s));
            it.addCategory(Intent.CATEGORY_BROWSABLE);
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(it);
        } catch (Exception e) {
            Toast.makeText(this, "Nema aplikacije koja otvara ovaj link.", Toast.LENGTH_SHORT).show();
        }
    }

    void callJs(String what, String jsonVal) {
        if (web == null) return;
        web.evaluateJavascript("window.EWS_APP_CB&&window.EWS_APP_CB(" + JSONObject.quote(what) + "," + jsonVal + ")", null);
    }

    /* ---------------- obaveštenja ---------------- */
    void createChannels() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_ALERT, "Jaki alerti", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Jaka pomeranja (2× prag), BTC i vesti");
        a.enableVibration(true);
        a.setVibrationPattern(new long[]{0, 300, 120, 300});
        NotificationChannel m = new NotificationChannel(CH_MOVE, "Moveri i pregled", NotificationManager.IMPORTANCE_DEFAULT);
        m.setDescription("Coinovi preko praga i dnevni pregled");
        NotificationChannel q = new NotificationChannel(CH_QUIET, "Alerti dok je skener otvoren", NotificationManager.IMPORTANCE_LOW);
        q.setDescription("Bez zvuka: skener sam pišti dok ga gledaš");
        NotificationChannel b = new NotificationChannel(CH_BG, "Rad u pozadini", NotificationManager.IMPORTANCE_LOW);
        b.setDescription("Stalno obaveštenje dok skener radi u pozadini");
        b.setShowBadge(false);
        nm.createNotificationChannel(a);
        nm.createNotificationChannel(m);
        nm.createNotificationChannel(q);
        nm.createNotificationChannel(b);
    }

    String notifState() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            return prefs.getBoolean("notifAsked", false) ? "denied" : "default";
        return nm.areNotificationsEnabled() ? "granted" : "denied";
    }

    void postNotification(String title, String body, int lvl, String url, String tag) {
        if (!"granted".equals(notifState())) return;
        String ch = visible ? CH_QUIET : lvl >= 2 ? CH_ALERT : CH_MOVE;
        Intent open = new Intent(this, MainActivity.class).setAction("open." + notifSeq)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (url != null && !url.isEmpty()) open.putExtra("url", url);
        PendingIntent pi = PendingIntent.getActivity(this, notifSeq++, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String first = body.contains("\n") ? body.substring(0, body.indexOf('\n')) : body;
        Notification n = new Notification.Builder(this, ch)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF80A4FF)
                .setContentTitle(title)
                .setContentText(first)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(System.currentTimeMillis())
                .setCategory(Notification.CATEGORY_EVENT)
                .build();
        getSystemService(NotificationManager.class).notify(tag == null || tag.isEmpty() ? "a" + notifSeq : tag, 1, n);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == REQ_NOTIF) callJs("notif", JSONObject.quote(notifState()));
    }

    /* ---------------- rad u pozadini ---------------- */
    void applyBackground(boolean on) {
        boolean was = bg;
        bg = on;
        prefs.edit().putBoolean("bg", on).apply();
        Intent svc = new Intent(this, LiveService.class);
        if (on) {
            try { startForegroundService(svc); } catch (Exception e) { /* aplikacija nije na ekranu: krenuće pri sledećem otvaranju */ }
            PowerManager pm = getSystemService(PowerManager.class);
            if (!was && pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) { /* telefon nema ovaj ekran */ }
            }
        } else {
            stopService(svc);
        }
    }

    /** Korisnik je u stalnom obaveštenju pritisnuo "Zaustavi". */
    static void stoppedFromNotification(Context c) {
        c.getSharedPreferences("ews", MODE_PRIVATE).edit().putBoolean("bg", false).apply();
        final MainActivity a = current.get();
        if (a != null) a.ui.post(() -> { a.bg = false; a.callJs("bg", "false"); });
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
        ui.removeCallbacks(tick);
        if (web != null) { web.resumeTimers(); web.onResume(); }
    }

    @Override protected void onResume() {
        super.onResume();
        callJs("notif", JSONObject.quote(notifState()));   // korisnik je možda menjao dozvolu u podešavanjima
    }

    @Override protected void onStop() {
        visible = false;
        if (web != null) {
            if (bg) { LiveService.refresh(); ui.removeCallbacks(tick); ui.postDelayed(tick, TICK_MS); }   // odmah: procesor ne sme da zaspi pre prvog kucanja
            else { web.onPause(); web.pauseTimers(); }
        }
        super.onStop();
    }

    @Override protected void onNewIntent(Intent it) {
        super.onNewIntent(it);
        String url = it.getStringExtra("url");
        if (url == null || url.isEmpty()) return;
        if (isOurs(url)) { if (web != null) web.loadUrl(url); } else route(url);
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);   // ne gasi skener: rad u pozadini ostaje
    }

    @Override protected void onDestroy() {
        ui.removeCallbacks(tick);
        if (!isChangingConfigurations()) stopService(new Intent(this, LiveService.class));
        if (web != null) { root.removeView(web); web.destroy(); web = null; }
        if (current.get() == this) current.clear();
        super.onDestroy();
    }

    String versionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    @SuppressWarnings("deprecation")
    long versionCode() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) { return 0; }
    }

    /* ---------------- most ka skeneru (window.EWSAndroid) ---------------- */
    final class Bridge {
        boolean ok() { return isOurs(curUrl); }   // samo stranice skenera smeju da zovu aplikaciju

        @JavascriptInterface public String info() {
            JSONObject o = new JSONObject();
            try {
                ConnectivityManager cm = getSystemService(ConnectivityManager.class);
                o.put("v", versionName());
                o.put("code", versionCode());
                o.put("notif", notifState());
                o.put("bg", bg);
                o.put("metered", cm != null && cm.isActiveNetworkMetered());
                o.put("sdk", Build.VERSION.SDK_INT);
            } catch (Exception e) { /* prazno */ }
            return o.toString();
        }

        @JavascriptInterface public void notify(String title, String body, int lvl, String url, String tag) {
            if (!ok()) return;
            postNotification(title == null ? "EW Skener" : title, body == null ? "" : body, lvl, url, tag);
        }

        @JavascriptInterface public void requestNotif() {
            if (!ok()) return;
            ui.post(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                        && (!prefs.getBoolean("notifAsked", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    prefs.edit().putBoolean("notifAsked", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
                    return;
                }
                if (!"granted".equals(notifState())) {   // trajno odbijeno: otvori podešavanja obaveštenja
                    try {
                        startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                    } catch (Exception e) { /* nema */ }
                } else {
                    callJs("notif", JSONObject.quote("granted"));
                }
            });
        }

        @JavascriptInterface public void setBackground(final boolean on) {
            if (!ok()) return;
            ui.post(() -> applyBackground(on));
        }

        @JavascriptInterface public void keepScreenOn(final boolean on) {
            if (!ok()) return;
            ui.post(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @SuppressWarnings("deprecation")
        @JavascriptInterface public void vibrate(String csv) {
            if (!ok() || csv == null) return;
            try {
                String[] p = csv.split(",");
                long[] w = new long[p.length + 1];
                for (int i = 0; i < p.length; i++) w[i + 1] = Math.max(0, Math.min(2000, Long.parseLong(p[i].trim())));
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createWaveform(w, -1));
            } catch (Exception e) { /* loš obrazac */ }
        }
    }

}
