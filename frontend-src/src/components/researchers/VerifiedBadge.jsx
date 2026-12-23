import React from 'react';
import { BadgeCheck } from 'lucide-react';

/*
 * Lencana verifikasi peneliti: ORCID-nya tertaut ke akun Sciecola aktif dan dikonfirmasi lewat
 * login ORCID (masuk dengan ORCID, atau "Hubungkan ORCID" di Pengaturan). Tautan yang diketik
 * manual, peneliti ber-ORCID tanpa akun, dan akun tanpa ORCID tidak diberi lencana.
 */
const VerifiedBadge = ({ verified, title, className = 'h-4 w-4', tone = 'text-sky-500' }) => (verified ? (
  <span className="inline-flex shrink-0 align-[-2px]" title={title} aria-label={title} role="img">
    <BadgeCheck className={`${className} ${tone}`} aria-hidden="true" />
  </span>
) : null);

export default VerifiedBadge;