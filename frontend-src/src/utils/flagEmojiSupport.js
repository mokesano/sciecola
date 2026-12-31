/**
 * Bendera negara di Sciecola berupa emoji (components/rankings/countryFlag.js: "ID" → 🇮🇩).
 * Windows tidak menyertakan glyph bendera di font emoji sistemnya (Segoe UI Emoji), sehingga
 * Chrome dan Edge di Windows menampilkan dua huruf ("ID"). Firefox membawa font emoji sendiri,
 * macOS/iOS/Android punya bendera bawaan.
 *
 * Saat aplikasi dimuat, fungsi ini menggambar satu bendera di <canvas> dengan font sistem:
 * bila hasilnya tidak berwarna (hanya huruf hitam/abu), kelas `flag-font` dipasang di <html>.
 * Kelas itu mengaktifkan font "Sangia Flags" (assets/fonts/SangiaFlags.woff — subset bendera
 * dari Noto Color Emoji, SIL OFL 1.1) lewat styles/tailwind.css; @font-face memakai
 * unicode-range khusus karakter bendera, jadi teks lain tidak berubah dan font hanya diunduh
 * oleh browser yang membutuhkannya.
 */
export const nativeFlagEmojiSupported = () => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000';
    ctx.font = '24px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';
    ctx.fillText('\u{1F1EE}\u{1F1E9}', 0, 0); // 🇮🇩 — merah-putih: bendera asli pasti punya piksel merah
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 0 && (Math.abs(d[i] - d[i + 1]) > 24 || Math.abs(d[i + 1] - d[i + 2]) > 24)) return true;
    }
    return false;
  } catch {
    return true; // bila pemeriksaan gagal, biarkan tampilan bawaan browser
  }
};

export const applyFlagEmojiFont = () => {
  if (typeof document === 'undefined') return;
  if (!nativeFlagEmojiSupported()) document.documentElement.classList.add('flag-font');
};

export default applyFlagEmojiFont;
