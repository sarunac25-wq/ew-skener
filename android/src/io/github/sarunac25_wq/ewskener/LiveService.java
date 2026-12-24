package io.github.sarunac25_wq.ewskener;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Drži skener živim dok je ekran ugašen: stalno obaveštenje (foreground service) + delimični wake lock,
 * da Android ne uspava procesor i ne ugasi stranicu. Skener (JavaScript) i dalje radi u WebView-u.
 */
public class LiveService extends Service {
    static final String STOP = "io.github.sarunac25_wq.ewskener.STOP";
    static final long LOCK_MS = 10 * 60 * 1000L;   // ističe sam ako stranica skenera prestane da kuca (MainActivity.tick)
    static volatile LiveService inst;
    PowerManager.WakeLock lock;

    /** Zove ga MainActivity na svakih 5 s dok skener radi u pozadini: produžava wake lock. */
    static void refresh() {
        LiveService s = inst;
        if (s != null && s.lock != null) s.lock.acquire(LOCK_MS);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            MainActivity.stoppedFromNotification(this);
            stopSelf();
            return START_NOT_STICKY;
        }
        Notification n = build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
        if (lock == null) {
            PowerManager pm = getSystemService(PowerManager.class);
            lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "EWSkener:live");
            lock.setReferenceCounted(false);
        }
        lock.acquire(LOCK_MS);
        inst = this;
        return START_NOT_STICKY;   // bez stranice skenera servis nema smisla: ne pokreći ga sam posle gašenja
    }

    Notification build() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 2, new Intent(this, LiveService.class).setAction(STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = new Notification.Builder(this, MainActivity.CH_BG)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(0xFF80A4FF)
                .setContentTitle("EW Skener radi u pozadini")
                .setContentText("Prati cene i šalje alerte. Troši bateriju i internet.")
                .setContentIntent(pi)
                .setOngoing(true)
                .setShowWhen(false)
                .addAction(new Notification.Action.Builder(null, "Zaustavi", stop).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        stopSelf();   // korisnik je zatvorio aplikaciju iz nedavnih: nema više stranice skenera
    }

    @Override public void onDestroy() {
        if (inst == this) inst = null;
        if (lock != null && lock.isHeld()) lock.release();
        lock = null;
        super.onDestroy();
    }
}
