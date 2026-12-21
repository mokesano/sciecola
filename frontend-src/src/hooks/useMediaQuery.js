import { useCallback, useSyncExternalStore } from 'react';

/**
 * true bila media query cocok dengan layar saat ini, dan ikut berubah saat layar diubah.
 * Dipakai untuk merender elemen hanya pada ukuran layar yang ditentukan, alih-alih
 * merendernya selalu lalu menyembunyikannya dengan kelas CSS (hidden / lg:hidden).
 *
 * Breakpoint Tailwind: sm 640px, md 768px, lg 1024px, xl 1280px.
 *   const isDesktop = useMediaQuery('(min-width: 1024px)');
 */
export default function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const mql = window.matchMedia(query);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
