import React from 'react';
import { Navigate, useLocation, useParams } from 'react-router';

/**
 * Alamat lama → alamat baru, dengan query string (?to=…, ?linked=orcid) dan hash (#privacy)
 * tetap dibawa. `to` boleh memuat parameter rute, mis. "/dashboard/collections/:id".
 * Dipakai untuk halaman pengguna yang dipindah ke bawah /dashboard (dulu /my-profile, /settings, …),
 * sehingga tautan lama, email, dan notifikasi yang sudah tersimpan tetap terbuka.
 */
const LegacyRedirect = ({ to }) => {
  const { search, hash } = useLocation();
  const params = useParams();
  const path = to.replace(/:([A-Za-z_]+)/g, (_, k) => encodeURIComponent(params[k] ?? ''));
  return <Navigate to={`${path}${search}${hash}`} replace />;
};

export default LegacyRedirect;