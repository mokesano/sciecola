/**
 * Validasi ORCID iD: pola XXXX-XXXX-XXXX-XXXX dan digit pemeriksa ISO 7064 MOD 11-2.
 * ORCID salah ketik (pola benar, karakter terakhir salah) ditolak sebelum dikirim ke server,
 * sehingga tidak ada analisis atau antrean yang dibuat untuknya.
 * Pasangan di backend: src/Support/Orcid.php.
 */
export const ORCID_PATTERN = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i;

export function orcidChecksumOk(value) {
  const digits = String(value ?? '').toUpperCase().replace(/-/g, '');
  if (!/^\d{15}[\dX]$/.test(digits)) return false;
  let total = 0;
  for (let i = 0; i < 15; i += 1) total = (total + Number(digits[i])) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits[15] === (check === 10 ? 'X' : String(check));
}

/** Pola dan digit pemeriksa benar. */
export const isValidOrcid = (value) => ORCID_PATTERN.test(String(value ?? '').trim()) && orcidChecksumOk(String(value).trim());

/** Pola benar tetapi digit pemeriksa salah — untuk pesan yang lebih tepat. */
export const isOrcidTypo = (value) => ORCID_PATTERN.test(String(value ?? '').trim()) && !orcidChecksumOk(String(value).trim());
