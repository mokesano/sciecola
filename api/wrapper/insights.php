<?php
declare(strict_types=1);

/**
 * @file api/wrapper/insights.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api_wrapper
 * @brief Wawasan riset SDG yang dihitung dari database (work_sdgs + publications + afiliasi penulis).
 *
 * Kontrak (dibaca frontend-src/src/utils/insightText.js → /insights, beranda, InsightsAI):
 *   { status: 'ok', summary: {...}, settings: {...}, insights: [ {id, kind, category, icon, sdg,
 *     params, metric, series, series_start}, … ], data_source: 'database', generated_at }
 * Teks TIDAK dibuat di sini: setiap wawasan membawa `kind` + `params` (angka mentah, termasuk
 * nilai p uji statistik) dan frontend menyusun kalimatnya dengan i18n (bahasa pengguna).
 *
 * Wawasan (masing-masing hanya muncul bila datanya cukup):
 *   overall          perubahan jumlah publikasi ber-SDG (rata-rata 2 tahun awal vs 2 tahun akhir);
 *                    uji Poisson bersyarat — bila tidak signifikan, kartunya menyebutnya (overall_ns)
 *   share_up/down    SDG yang PORSINYA paling naik/turun (poin persen) di antara publikasi ber-SDG;
 *                    hanya perubahan yang lolos uji dua proporsi (p < alpha)
 *   most / gap       SDG dengan publikasi terbanyak / paling sedikit (termasuk nol)
 *   impact           indeks sitasi relatif tertinggi (sitasi artikel / rata-rata artikel ber-SDG
 *                    seangkatan); uji t satu sampel terhadap 1 — hanya bila signifikan
 *   intl             porsi publikasi lintas negara tertinggi per SDG vs SDG lain (uji dua proporsi);
 *                    negara dari afiliasi semua penulis (publication_affiliations)
 *   cross            publikasi yang terpetakan ke ≥ 2 SDG + pasangan SDG tersering
 *   country_focus    untuk negara dengan publikasi terbanyak: SDG paling khas (location quotient =
 *                    porsi SDG di negara itu / porsi SDG di seluruh data), uji dua proporsi
 *   institution_focus sama untuk institusi (anggota = afiliasi peneliti + afiliasi penulis artikel)
 *
 * Ambang diatur admin (AppSettings grup "insights"): periode, publikasi minimal, ukuran minimal
 * negara/institusi, alpha. Kecepatan: kueri datar, perhitungan di PHP.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=600');

use Sciecola\Database\Db;
use Sciecola\Support\CountryGroups;

/** Ambang bawaan; nilai tersimpan admin (AppSettings grup "insights") menggantikannya. */
const INSIGHT_DEFAULTS = ['years' => 5, 'minBase' => 5, 'minSdg' => 20, 'minGroup' => 50, 'alpha' => 0.05, 'groupCards' => 3];

if (!defined('INSIGHTS_NO_RUN')) {
    try {
        if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
        $configFile = ROOT_PATH . '/config/config.php';
        if (file_exists($configFile)) require_once $configFile;
        require_once ROOT_PATH . '/includes/autoload.php';

        $pdo = Db::pdo();
        if (!$pdo) {
            throw new RuntimeException('database tidak dapat dihubungi');
        }
        $cfg = insightConfig();
        [$summary, $insights] = buildInsights($pdo, $cfg);
        echo json_encode([
            'status'       => 'ok',
            'summary'      => $summary,
            'settings'     => $cfg,
            'insights'     => $insights,
            'data_source'  => 'database',
            'generated_at' => date('c'),
        ], JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        error_log('[insights] ' . $e->getMessage());
        http_response_code(503);
        echo json_encode([
            'status'      => 'error',
            'message'     => 'unavailable',
            'insights'    => [],
            'data_source' => 'unavailable',
        ], JSON_UNESCAPED_UNICODE);
    }
}

/** Ambang dari pengaturan admin (bawaan bila belum disimpan). */
function insightConfig(): array
{
    $cfg = INSIGHT_DEFAULTS;
    if (class_exists(\Sciecola\Support\AppSettings::class)) {
        try {
            $cfg = array_merge($cfg, array_intersect_key(\Sciecola\Support\AppSettings::group('insights'), $cfg));
        } catch (Throwable) {
        }
    }
    return [
        'years'      => max(3, min(10, (int) $cfg['years'])),
        'minBase'    => max(1, (int) $cfg['minBase']),
        'minSdg'     => max(5, (int) $cfg['minSdg']),
        'minGroup'   => max(10, (int) $cfg['minGroup']),
        'alpha'      => in_array((float) $cfg['alpha'], [0.01, 0.05, 0.1], true) ? (float) $cfg['alpha'] : 0.05,
        'groupCards' => max(0, min(10, (int) $cfg['groupCards'])),
    ];
}

function insIso(?string $raw): ?string
{
    static $memo = [];
    $raw = trim((string) $raw);
    if ($raw === '') {
        return null;
    }
    if (!array_key_exists($raw, $memo)) {
        $iso = class_exists(CountryGroups::class) ? CountryGroups::iso($raw) : null;
        $memo[$raw] = $iso ?? (preg_match('/^[A-Za-z]{2}$/', $raw) ? strtoupper($raw) : null);
    }
    return $memo[$raw];
}

// ── Statistik ───────────────────────────────────────────────────────────────

/** Fungsi galat komplementer (Numerical Recipes, galat relatif < 1,2e-7). */
function insErfc(float $x): float
{
    $z = abs($x);
    $t = 1 / (1 + 0.5 * $z);
    $r = $t * exp(-$z * $z - 1.26551223 + $t * (1.00002368 + $t * (0.37409196 + $t * (0.09678418 + $t * (-0.18628806
        + $t * (0.27886807 + $t * (-1.13520398 + $t * (1.48851587 + $t * (-0.82215223 + $t * 0.17087277)))))))));
    return $x >= 0 ? $r : 2 - $r;
}

/** Nilai p dua sisi dari skor z (normal baku). */
function insPz(float $z): float
{
    return min(1.0, insErfc(abs($z) / M_SQRT2));
}

/** Uji dua proporsi (z, pooled): x1/n1 vs x2/n2. @return float nilai p dua sisi */
function insTwoProp(int $x1, int $n1, int $x2, int $n2): float
{
    if ($n1 <= 0 || $n2 <= 0) {
        return 1.0;
    }
    $p = ($x1 + $x2) / ($n1 + $n2);
    $se = sqrt($p * (1 - $p) * (1 / $n1 + 1 / $n2));
    return $se > 0 ? insPz(($x2 / $n2 - $x1 / $n1) / $se) : 1.0;
}

/**
 * Perbandingan dua cacah Poisson (jumlah tahun jendela awal vs akhir), bersyarat pada totalnya:
 * B ~ Binomial(A + B, 1/2) → aproksimasi normal. @return float nilai p dua sisi
 */
function insPoisson(int $a, int $b): float
{
    return $a + $b > 0 ? insPz(($b - $a) / sqrt($a + $b)) : 1.0;
}

/** Uji t satu sampel (aproksimasi normal untuk n ≥ 20) rata-rata vs mu. @return float nilai p */
function insMeanTest(float $sum, float $sumSq, int $n, float $mu): float
{
    if ($n < 2) {
        return 1.0;
    }
    $mean = $sum / $n;
    $var = max(0.0, ($sumSq - $n * $mean * $mean) / ($n - 1));
    $se = sqrt($var / $n);
    return $se > 0 ? insPz(($mean - $mu) / $se) : 1.0;
}

function insP(float $p): float
{
    return $p < 0.0001 ? 0.0001 : round($p, 4);
}

/**
 * SDG paling khas sebuah kelompok (negara/institusi): location quotient tertinggi di antara SDG
 * yang porsinya lebih besar secara signifikan daripada di luar kelompok.
 *
 * @param array<string,true> $docs  DOI kelompok (ber-SDG)
 * @return array|null
 */
function insFocus(array $docs, array $sdgsOf, array $total, int $mappedTotal, array $cfg): ?array
{
    $n = count($docs);
    $in = [];
    foreach (array_keys($docs) as $doi) {
        foreach (array_keys($sdgsOf[$doi]) as $s) {
            $in[$s] = ($in[$s] ?? 0) + 1;
        }
    }
    $best = null;
    $restN = $mappedTotal - $n;
    foreach ($in as $s => $c) {
        if ($c < $cfg['minBase'] || $restN <= 0) {
            continue;
        }
        $share = $c / $n;
        $overall = $total[$s] / $mappedTotal;
        $lq = $overall > 0 ? $share / $overall : 0;
        $rest = $total[$s] - $c;
        $p = insTwoProp($rest, $restN, $c, $n);
        if ($lq > 1 && $share > $rest / $restN && $p < $cfg['alpha'] && ($best === null || $lq > $best['lq'])) {
            $best = ['sdg' => $s, 'lq' => round($lq, 2), 'n' => $c, 'total' => $n,
                     'share' => round($share * 100, 1), 'overall' => round($overall * 100, 1), 'p' => insP($p)];
        }
    }
    return $best;
}

/** @return array{0:array,1:list<array>} [ringkasan, wawasan] */
function buildInsights(PDO $pdo, array $cfg = INSIGHT_DEFAULTS): array
{
    $alpha     = (float) $cfg['alpha'];
    $lastYear  = (int) date('Y') - 1;
    $firstYear = $lastYear - (int) $cfg['years'] + 1;
    $years     = range($firstYear, $lastYear);
    $winA      = [$firstYear, $firstYear + 1]; // jendela awal
    $winB      = [$lastYear - 1, $lastYear];   // jendela akhir

    // ── Data dasar ───────────────────────────────────────────────────────────
    $sdgsOf = []; // doi => [sdg => true]
    foreach ($pdo->query('SELECT DISTINCT doi, sdg_number FROM work_sdgs')->fetchAll(PDO::FETCH_NUM) as [$doi, $s]) {
        $s = (int) $s;
        if ($s >= 1 && $s <= 17) {
            $sdgsOf[$doi][$s] = true;
        }
    }
    $summary = ['mapped' => count($sdgsOf), 'sdgs_covered' => 0, 'from_year' => $firstYear, 'to_year' => $lastYear, 'top_sdg' => null, 'cross_share' => null];
    if ($sdgsOf === []) {
        return [$summary, []];
    }
    $year = []; // doi => tahun
    $cites = [];
    $st = $pdo->query('SELECT p.doi, p.publication_year, p.citation_count FROM publications p WHERE EXISTS (SELECT 1 FROM work_sdgs w WHERE w.doi = p.doi)');
    while ($r = $st->fetch(PDO::FETCH_NUM)) {
        if ($r[1] !== null) {
            $year[$r[0]] = (int) $r[1];
        }
        $cites[$r[0]] = (int) $r[2];
    }

    $total = array_fill(1, 17, 0);        // publikasi per SDG (seluruh waktu)
    $perYear = [];                        // [sdg][year] => n (periode)
    $mappedYear = array_fill_keys($years, 0);
    foreach ($sdgsOf as $doi => $set) {
        $y = $year[$doi] ?? null;
        $inPeriod = $y !== null && $y >= $firstYear && $y <= $lastYear;
        if ($inPeriod) {
            $mappedYear[$y]++;
        }
        foreach (array_keys($set) as $s) {
            $total[$s]++;
            if ($inPeriod) {
                $perYear[$s][$y] = ($perYear[$s][$y] ?? 0) + 1;
            }
        }
    }
    $series = static fn (int $s): array => array_map(static fn ($y) => $perYear[$s][$y] ?? 0, $years);
    $sumWin = static fn (array $byYear, array $win): int => array_sum(array_map(static fn ($y) => $byYear[$y] ?? 0, $win));
    $mappedTotal = count($sdgsOf);
    $summary['sdgs_covered'] = count(array_filter($total));
    $summary['per_sdg'] = $total; // publikasi per SDG 1–17 (sebaran di hero)

    $out = [];
    $id = 0;
    $add = static function (array $x) use (&$out, &$id): void {
        $out[] = ['id' => ++$id] + $x;
    };
    $win = ['a1' => $winA[0], 'a2' => $winA[1], 'b1' => $winB[0], 'b2' => $winB[1]];

    // overall (uji Poisson)
    $mA = $sumWin($mappedYear, $winA);
    $mB = $sumWin($mappedYear, $winB);
    if ($mA / 2 >= $cfg['minBase']) {
        $p = insPoisson($mA, $mB);
        $pct = round(($mB - $mA) / $mA * 100, 1);
        $add([
            'kind' => $p < $alpha ? 'overall' : 'overall_ns', 'category' => 'trend',
            'icon' => $mB >= $mA ? 'trend_up' : 'trend_down', 'sdg' => null,
            'params' => ['avgA' => round($mA / 2, 1), 'avgB' => round($mB / 2, 1), 'pct' => $pct, 'p' => insP($p), 'significant' => $p < $alpha] + $win,
            'metric' => ['type' => 'pct', 'value' => $pct],
            'series' => array_values($mappedYear), 'series_start' => $firstYear,
        ]);
    }

    // share_up / share_down — hanya perubahan porsi yang signifikan
    $shift = [];
    if ($mA > 0 && $mB > 0) {
        foreach ($perYear as $s => $byYear) {
            $a = $sumWin($byYear, $winA);
            $b = $sumWin($byYear, $winB);
            if ($a / 2 < $cfg['minBase']) {
                continue;
            }
            $p = insTwoProp($a, $mA, $b, $mB);
            if ($p >= $alpha) {
                continue;
            }
            $shA = $a / $mA * 100;
            $shB = $b / $mB * 100;
            $shift[$s] = ['pp' => round($shB - $shA, 1), 'shareA' => round($shA, 1), 'shareB' => round($shB, 1),
                          'countA' => $a, 'countB' => $b, 'pct' => round(($b - $a) / $a * 100, 1), 'p' => insP($p), 'significant' => true];
        }
    }
    if ($shift) {
        uasort($shift, static fn ($x, $y) => $y['pp'] <=> $x['pp']);
        $up = array_key_first($shift);
        $down = array_key_last($shift);
        if ($shift[$up]['pp'] > 0) {
            $add(['kind' => 'share_up', 'category' => 'trend', 'icon' => 'trend_up', 'sdg' => (int) $up,
                  'params' => $shift[$up] + $win, 'metric' => ['type' => 'pp', 'value' => $shift[$up]['pp']],
                  'series' => $series((int) $up), 'series_start' => $firstYear]);
        }
        if ($down !== $up && $shift[$down]['pp'] < 0) {
            $add(['kind' => 'share_down', 'category' => 'warning', 'icon' => 'trend_down', 'sdg' => (int) $down,
                  'params' => $shift[$down] + $win, 'metric' => ['type' => 'pp', 'value' => $shift[$down]['pp']],
                  'series' => $series((int) $down), 'series_start' => $firstYear]);
        }
    }

    // most / gap (seluruh waktu)
    $sorted = $total;
    arsort($sorted);
    $most = (int) array_key_first($sorted);
    $summary['top_sdg'] = $most;
    $add(['kind' => 'most', 'category' => 'comparison', 'icon' => 'chart', 'sdg' => $most,
          'params' => ['n' => $total[$most], 'share' => round($total[$most] / $mappedTotal * 100, 1), 'mapped' => $mappedTotal],
          'metric' => ['type' => 'share', 'value' => round($total[$most] / $mappedTotal * 100, 1)],
          'series' => $series($most), 'series_start' => $firstYear]);
    asort($sorted);
    $least = (int) array_key_first($sorted);
    if ($least !== $most) {
        $add(['kind' => $total[$least] === 0 ? 'gap_none' : 'gap', 'category' => 'recommendation', 'icon' => 'alert', 'sdg' => $least,
              'params' => ['n' => $total[$least], 'share' => round($total[$least] / $mappedTotal * 100, 1), 'mapped' => $mappedTotal],
              'metric' => ['type' => 'share', 'value' => round($total[$least] / $mappedTotal * 100, 1)],
              'series' => $series($least), 'series_start' => $firstYear]);
    }

    // impact: indeks sitasi relatif terhadap artikel ber-SDG seangkatan (tahun berjalan tidak dipakai)
    $yearSum = [];
    $yearN = [];
    foreach ($year as $doi => $y) {
        if ($y > $lastYear) {
            continue;
        }
        $yearSum[$y] = ($yearSum[$y] ?? 0) + $cites[$doi];
        $yearN[$y] = ($yearN[$y] ?? 0) + 1;
    }
    $rel = []; // sdg => [sum, sumSq, n]
    foreach ($year as $doi => $y) {
        if ($y > $lastYear || ($yearN[$y] ?? 0) < 10) {
            continue;
        }
        $mean = $yearSum[$y] / $yearN[$y];
        if ($mean <= 0) {
            continue;
        }
        $ratio = $cites[$doi] / $mean;
        foreach (array_keys($sdgsOf[$doi]) as $s) {
            $rel[$s][0] = ($rel[$s][0] ?? 0) + $ratio;
            $rel[$s][1] = ($rel[$s][1] ?? 0) + $ratio * $ratio;
            $rel[$s][2] = ($rel[$s][2] ?? 0) + 1;
        }
    }
    $impact = [];
    foreach ($rel as $s => [$sum, $sumSq, $n]) {
        if ($n >= $cfg['minSdg'] && $sum / $n > 1) {
            $p = insMeanTest($sum, $sumSq, $n, 1.0);
            if ($p < $alpha) {
                $impact[$s] = ['index' => round($sum / $n, 2), 'n' => $n, 'p' => insP($p), 'significant' => true];
            }
        }
    }
    if ($impact) {
        uasort($impact, static fn ($x, $y) => $y['index'] <=> $x['index']);
        $best = (int) array_key_first($impact);
        $add(['kind' => 'impact', 'category' => 'comparison', 'icon' => 'star', 'sdg' => $best,
              'params' => $impact[$best], 'metric' => ['type' => 'times', 'value' => $impact[$best]['index']],
              'series' => null, 'series_start' => null]);
    }

    // Negara semua penulis (afiliasi artikel) dan institusi penulis
    $countries = [];   // doi => [iso => true]
    $instDocs = [];    // institution_id => [doi => true]
    try {
        $st = $pdo->query(
            'SELECT pf.doi, pf.country, i.country, pf.institution_id FROM publication_affiliations pf LEFT JOIN institutions i ON i.id = pf.institution_id'
        );
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            if (!isset($sdgsOf[$r[0]])) {
                continue;
            }
            $iso = insIso($r[1]) ?? insIso($r[2]);
            if ($iso !== null) {
                $countries[$r[0]][$iso] = true;
            }
            if ($r[3] !== null) {
                $instDocs[(int) $r[3]][$r[0]] = true;
            }
        }
    } catch (Throwable) {
        // tabel dibuat harvester Sangia APIs; belum ada = wawasan berbasis afiliasi artikel tidak tampil
    }
    // institusi peneliti terdata (afiliasi utama + artikel terbaru)
    try {
        $members = class_exists(\Sciecola\Institution\Canonical::class)
            ? \Sciecola\Institution\Canonical::membersSql($pdo)
            : 'SELECT orcid, institution_id FROM researchers WHERE institution_id IS NOT NULL';
        $st = $pdo->query('SELECT DISTINCT pa.doi, m.institution_id FROM (' . $members . ') m JOIN publication_authors pa ON pa.orcid = m.orcid');
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            if (isset($sdgsOf[$r[0]])) {
                $instDocs[(int) $r[1]][$r[0]] = true;
            }
        }
    } catch (Throwable) {
    }

    // intl: porsi lintas negara per SDG vs SDG lain
    if ($countries) {
        $known = [];
        $intl = [];
        $allIntl = 0;
        foreach ($countries as $doi => $set) {
            $isIntl = count($set) >= 2;
            $allIntl += $isIntl ? 1 : 0;
            foreach (array_keys($sdgsOf[$doi]) as $s) {
                $known[$s] = ($known[$s] ?? 0) + 1;
                $intl[$s] = ($intl[$s] ?? 0) + ($isIntl ? 1 : 0);
            }
        }
        $allKnown = count($countries);
        $cand = [];
        foreach ($known as $s => $n) {
            if ($n < $cfg['minSdg'] || $allKnown - $n <= 0) {
                continue;
            }
            $x = $intl[$s];
            $rate = $x / $n;
            $restRate = ($allIntl - $x) / max(1, $allKnown - $n);
            $p = insTwoProp($allIntl - $x, $allKnown - $n, $x, $n);
            if ($rate > $restRate && $p < $alpha) {
                $cand[$s] = ['pct' => round($rate * 100, 1), 'n' => $x, 'known' => $n,
                             'overall' => round($allIntl / $allKnown * 100, 1), 'p' => insP($p), 'significant' => true];
            }
        }
        if ($cand) {
            uasort($cand, static fn ($a, $b) => $b['pct'] <=> $a['pct']);
            $c = (int) array_key_first($cand);
            $add(['kind' => 'intl', 'category' => 'comparison', 'icon' => 'users', 'sdg' => $c,
                  'params' => $cand[$c], 'metric' => ['type' => 'share', 'value' => $cand[$c]['pct']],
                  'series' => null, 'series_start' => null]);
        }
    }

    // cross: publikasi dengan ≥ 2 SDG + pasangan tersering
    $multi = 0;
    $pairs = [];
    $multiYear = array_fill_keys($years, 0);
    foreach ($sdgsOf as $doi => $set) {
        if (count($set) < 2) {
            continue;
        }
        $multi++;
        $y = $year[$doi] ?? null;
        if ($y !== null && isset($multiYear[$y])) {
            $multiYear[$y]++;
        }
        $ks = array_keys($set);
        sort($ks);
        $cnt = count($ks);
        for ($i = 0; $i < $cnt; $i++) {
            for ($j = $i + 1; $j < $cnt; $j++) {
                $k = $ks[$i] . '-' . $ks[$j];
                $pairs[$k] = ($pairs[$k] ?? 0) + 1;
            }
        }
    }
    $summary['cross_share'] = round($multi / $mappedTotal * 100, 1);
    if ($multi > 0) {
        arsort($pairs);
        [$p1, $p2] = array_map('intval', explode('-', (string) array_key_first($pairs)));
        $add(['kind' => 'cross', 'category' => 'trend', 'icon' => 'interconnect', 'sdg' => $p1,
              'params' => ['n' => $multi, 'share' => $summary['cross_share'], 'mapped' => $mappedTotal,
                           'p1' => $p1, 'p2' => $p2, 'pairN' => $pairs[array_key_first($pairs)]],
              'metric' => ['type' => 'share', 'value' => $summary['cross_share']],
              'series' => array_values($multiYear), 'series_start' => $firstYear]);
    }

    // country_focus: SDG paling khas di negara dengan publikasi terbanyak
    if ($cfg['groupCards'] > 0 && $countries) {
        $byCountry = [];
        foreach ($countries as $doi => $set) {
            foreach (array_keys($set) as $iso) {
                $byCountry[$iso][$doi] = true;
            }
        }
        uasort($byCountry, static fn ($a, $b) => count($b) <=> count($a));
        $shown = 0;
        foreach ($byCountry as $iso => $docs) {
            if ($shown >= $cfg['groupCards'] || count($docs) < $cfg['minGroup']) {
                break;
            }
            $f = insFocus($docs, $sdgsOf, $total, $mappedTotal, $cfg);
            if ($f !== null) {
                $shown++;
                $add(['kind' => 'country_focus', 'category' => 'comparison', 'icon' => 'globe', 'sdg' => $f['sdg'],
                      'params' => ['country' => (string) $iso] + $f + ['significant' => true],
                      'metric' => ['type' => 'times', 'value' => $f['lq']],
                      'series' => null, 'series_start' => null]);
            }
        }
    }

    // institution_focus: sama untuk institusi kanonik dengan publikasi terbanyak
    if ($cfg['groupCards'] > 0 && $instDocs) {
        $canon = [];
        foreach ($instDocs as $iid => $docs) {
            $cid = class_exists(\Sciecola\Institution\Canonical::class) ? \Sciecola\Institution\Canonical::resolve($pdo, $iid) : $iid;
            $canon[$cid] = isset($canon[$cid]) ? $canon[$cid] + $docs : $docs;
        }
        uasort($canon, static fn ($a, $b) => count($b) <=> count($a));
        if (class_exists(\Sciecola\Institution\PublicCode::class)) {
            try {
                \Sciecola\Institution\PublicCode::ensure($pdo);
            } catch (Throwable) {
            }
        }
        $info = $pdo->prepare('SELECT name, country, public_code FROM institutions WHERE id = ?');
        $shown = 0;
        foreach ($canon as $iid => $docs) {
            if ($shown >= $cfg['groupCards'] || count($docs) < $cfg['minGroup']) {
                break;
            }
            $f = insFocus($docs, $sdgsOf, $total, $mappedTotal, $cfg);
            if ($f === null) {
                continue;
            }
            try {
                $info->execute([$iid]);
                $row = $info->fetch(PDO::FETCH_ASSOC) ?: [];
            } catch (Throwable) {
                $row = []; // kolom public_code belum dibuat
            }
            if (empty($row['name'])) {
                continue;
            }
            $shown++;
            $add(['kind' => 'institution_focus', 'category' => 'comparison', 'icon' => 'building', 'sdg' => $f['sdg'],
                  'params' => ['institution' => (string) $row['name'], 'code' => $row['public_code'] ?? null,
                               'country' => insIso($row['country'] ?? null)] + $f + ['significant' => true],
                  'metric' => ['type' => 'times', 'value' => $f['lq']],
                  'series' => null, 'series_start' => null]);
        }
    }

    return [$summary, $out];
}
