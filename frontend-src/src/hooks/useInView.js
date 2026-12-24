import { useEffect, useRef, useState } from 'react';

/**
 * true selama elemen (ref) berada di/dekat layar. Dipakai beranda untuk menjeda animasi
 * SVG yang tidak terlihat dan untuk memuat data seksi bawah hanya saat mendekati layar.
 *   const [ref, inView] = useInView({ rootMargin: '200px', once: true });
 * once: sekali terlihat tetap true (untuk pemuatan data / animasi masuk).
 */
export default function useInView({ rootMargin = '0px', once = false } = {}) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true);
        if (once) io.disconnect();
      } else if (!once) {
        setInView(false);
      }
    }, { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin, once]);

  return [ref, inView];
}
