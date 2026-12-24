import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Activity } from 'lucide-react';
import { HeroNetworkArt } from './LandingArt';

/**
 * Hero beranda publik: teks + pencarian di kiri, graf pengetahuan beranimasi di kanan (versi gelap
 * animasi seksi Direktori: simpul publikasi → hub Peneliti/Artikel/Jurnal/Institusi → inti 17 SDG),
 * dan pita angka langsung dari database (/api/platform_stats.php, diambil HomePage) di bawah.
 * Tidak memuat Recharts — grafik pindah ke seksi "Data langsung" (LiveAnalytics, dimuat
 * belakangan) supaya hero tampil secepat mungkin. Gaya: styles/landing.css (sc-hx*).
 */

const KPI_KEYS = ['articles', 'researchers', 'journals', 'citations'];

const compact = (v, locale) => new Intl.NumberFormat(locale, {
  notation: v >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1,
}).format(v);

/** Angka naik dari 0 ke target (±1,2 dtk, perlambatan di akhir); langsung bila "kurangi gerakan". */
function useCountUp(target) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (target === null || target === undefined) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setV(target);
      return undefined;
    }
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / 1200);
      setV(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

const Kpi = ({ k, value, state, locale, t }) => {
  const n = useCountUp(typeof value === 'number' ? value : null);
  return (
    <div className="sc-hx__kpi">
      <dt className="sc-hx__kpiLabel">{t(`hero_panel.kpi.${k}`)}</dt>
      <dd className="sc-hx__kpiValue">
        {state === 'loading' ? <span className="sc-hx__skel" /> : typeof value === 'number' ? compact(n, locale) : '—'}
      </dd>
    </div>
  );
};

export default function LandingHero({ copy, search, stats, state }) {
  const { t, i18n } = useTranslation('homepage');
  const locale = i18n.language === 'id' ? 'id-ID' : 'en-US';
  const summary = stats?.summary || {};

  return (
    <section className="sc-hx">
      <div aria-hidden className="sc-hx__aurora"><span /><span /><span /></div>
      <div aria-hidden className="sc-hx__grid" />

      <div className="sc-shell sc-hx__inner">
        <div className="sc-hx__copy">
          <span className="sc-hx__pill"><span className="sc-hx__dot" />{copy.badge}</span>
          <h1 className="sc-hx__title">
            {copy.title1}{' '}
            <span className="sc-hx__accent">{copy.title2}</span>
          </h1>
          <p className="sc-hx__lede">{copy.subtitle}</p>

          <div className="sc-hx__search">{search}</div>

          <div className="sc-hx__actions">
            <Link to="/register" className="sc-hx__btn sc-hx__btn_primary">
              {copy.ctaRegister}
              <ArrowRight className="sc-icon" />
            </Link>
            <Link to="/analytics" className="sc-hx__btn sc-hx__btn_ghost">
              <Activity className="sc-icon" />
              {t('hero_panel.cta_dashboard')}
            </Link>
          </div>

          <p className="sc-hx__hint">
            {copy.hintPrefix}{' '}
            <Link to="/tutorial-orcid">{copy.hintLink}</Link>
          </p>
        </div>

        <div className="sc-hx__art">
          <HeroNetworkArt label={t('hx.hero_label')} hubs={t('hx.hubs', { returnObjects: true })} />
        </div>
      </div>

      <div className="sc-shell sc-hx__band">
        <div className="sc-hx__bandHead">
          <span className={`sc-hx__live${state === 'ok' ? '' : ' sc-hx__live_off'}`}>
            <span className="sc-hx__liveDot" /> {t('hero_panel.live')}
          </span>
          <span className="sc-hx__bandNote">
            {state === 'error' ? t('hero_panel.unavailable')
              : stats?.timestamp ? t('hero_panel.updated', { time: new Date(stats.timestamp).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })
                : t('hero_panel.loading')}
          </span>
        </div>
        <dl className="sc-hx__kpis" aria-live="polite">
          {KPI_KEYS.map((k) => <Kpi key={k} k={k} value={summary[k]} state={state} locale={locale} t={t} />)}
        </dl>
      </div>
    </section>
  );
}
