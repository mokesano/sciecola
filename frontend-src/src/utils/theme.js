/*
 * Tema tampilan (Pengaturan → Tampilan). Pilihan: 'system' (bawaan: mengikuti mode terang/gelap
 * sistem operasi perangkat, termasuk saat sistem berganti otomatis), 'light', atau 'dark'.
 * Pilihan disimpan per perangkat/peramban (localStorage). Hasilnya dipasang di <html>:
 *   class "dark" (varian Tailwind dark: — lihat styles/tailwind.css), data-theme="light|dark",
 *   data-theme-pref="system|light|dark".
 * Palet gelap untuk tiap halaman belum dibuat; komponen yang sudah memakai kelas dark:
 * (mis. SdgRadar, HirschCurve) langsung mengikuti pilihan ini.
 */
const KEY = 'sciecola-theme';
export const THEMES = ['system', 'light', 'dark'];
const EVENT = 'sciecola-theme';

const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export const getThemePref = () => {
  try {
    const v = window.localStorage.getItem(KEY);
    return THEMES.includes(v) ? v : 'system';
  } catch {
    return 'system';
  }
};

export const systemTheme = () => (media()?.matches ? 'dark' : 'light');
export const resolveTheme = (pref) => (pref === 'system' ? systemTheme() : pref);

export function applyTheme(pref = getThemePref()) {
  const theme = resolveTheme(pref);
  const el = document.documentElement;
  el.classList.toggle('dark', theme === 'dark');
  el.dataset.theme = theme;
  el.dataset.themePref = pref;
  return theme;
}

export function setThemePref(pref) {
  const p = THEMES.includes(pref) ? pref : 'system';
  try { window.localStorage.setItem(KEY, p); } catch { /* mode privat: tetap berlaku untuk sesi ini */ }
  applyTheme(p);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: p }));
}

/** Pantau perubahan tema sistem & pilihan dari tab lain; panggil sekali saat aplikasi dimuat. */
let bound = false;
export function initTheme() {
  applyTheme();
  if (bound) return;
  bound = true;
  const mq = media();
  const onSystem = () => {
    if (getThemePref() === 'system') applyTheme('system');
    window.dispatchEvent(new CustomEvent(EVENT, { detail: getThemePref() }));
  };
  if (mq?.addEventListener) mq.addEventListener('change', onSystem);
  else if (mq?.addListener) mq.addListener(onSystem);
  window.addEventListener('storage', (e) => { if (e.key === KEY) { applyTheme(); window.dispatchEvent(new CustomEvent(EVENT, { detail: getThemePref() })); } });
}

/** Berlangganan perubahan (pilihan pengguna atau tema sistem). Mengembalikan fungsi berhenti. */
export function onThemeChange(fn) {
  const h = () => fn(getThemePref(), resolveTheme(getThemePref()));
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
