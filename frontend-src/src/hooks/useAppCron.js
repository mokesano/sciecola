import { useEffect } from 'react';

/**
 * Pemicu cron aplikasi (api/wrapper/app_cron.php → src/Sdg/AppCron.php): sekali saat dimuat dan
 * tiap menit selama tab terlihat, tanpa menunggu hasil. Server membatasi putaran sekali per menit
 * untuk semua pengunjung; putaran itu menitipkan analisis profil yang terhenti ke antrean dan
 * mengerjakan antrean crawl.
 */
const PERIOD = 60_000;

export function AppCronTrigger() {
  useEffect(() => {
    const ping = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try { fetch('/api/app_cron.php', { method: 'POST', keepalive: true, credentials: 'omit' }).catch(() => {}); } catch { /* abaikan */ }
    };
    const first = setTimeout(ping, 5_000); // jangan berebut dengan permintaan halaman pertama
    const id = setInterval(ping, PERIOD);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);
  return null;
}

export default AppCronTrigger;
