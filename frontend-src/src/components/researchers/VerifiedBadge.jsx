import React from 'react';
import { BadgeCheck } from 'lucide-react';

/*
 * Lencana verifikasi peneliti: ORCID-nya tertaut ke akun Sciecola aktif (sangiaid ↔ ORCID).
 * Peneliti ber-ORCID tanpa akun, dan akun tanpa ORCID, tidak diberi lencana.
 */
const VerifiedBadge = ({ verified, title, className = 'h-4 w-4', tone = 'text-sky-500' }) => (verified ? (
  <span className="inline-flex shrink-0 align-[-2px]" title={title} aria-label={title} role="img">
    <BadgeCheck className={`${className} ${tone}`} aria-hidden="true" />
  </span>
) : null);

export default VerifiedBadge;