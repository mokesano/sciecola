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
 * Kontrak (dibaca frontend-src/src/pages/InsightsPage.jsx):
 *   { status: 'ok', summary: {...}, insights: [ {id, kind, category, icon, sdg, params, metric,
 *     series, series_start}, … ], data_source: 'database', generated_at }
 * Teks TIDAK dibuat di sini: setiap wawasan membawa `kind` + `params` (angka mentah) dan frontend
 * menyusun kalimatnya dengan i18n (bahasa pilihan pengguna) dan format angka sesuai bahasa itu.
 *
 * Wawasan (masing-masing hanya muncul bila datanya cukup):
 *   overall      perubahan jumlah publikasi ber-SDG (rata-rata 2 tahun awal vs 2 tahun akhir)
 *   share_up     SDG yang PORSINYA paling naik (poin persen) — porsi, bukan jumlah mentah, agar
 *                tidak ikut naik-turunnya cakupan data secara keseluruhan
 *   share_down   SDG yang porsinya paling turun
 *   most         SDG dengan publikasi terbanyak (porsi dari publikasi ber-SDG)
 *   gap          SDG dengan publikasi paling sedikit (termasuk nol)
 *   impact       indeks sitasi relatif tertinggi: rata-rata (sitasi artikel / rata-rata sitasi
 *                artikel ber-SDG seangkatan tahun terbit) — artikel lama tidak diuntungkan
 *   intl         porsi publikasi lintas negara tertinggi per SDG (negara dari afiliasi semua
 *                penulis, publication_affiliations; tidak muncul bila data afiliasi belum ada)
 *   cross        publikasi yang terpetakan ke ≥ 2 SDG + pasangan SDG yang paling sering muncul
 *
 * Periode: 5 tahun lengkap terakhir (tahun berjalan tidak dipakai karena belum lengkap).
 * Kecepatan: tiga kueri datar, perhitungan di PHP (dulu tabel turunan + COUNT(DISTINCT) ±7,5 detik).
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=600');

use Sciecola\Database\Db;
use Sciecola\Support\CountryGroups;

const INSIGHT_YEARS    = 5;  // panjang periode (tahun lengkap terakhir)
const INSIGHT_MIN_BASE = 5;  // rata-rata publikasi minimal per tahun di jendela awal (porsi/pertumbuhan)
const INSIGHT_MIN_SDG  = 20; // publikasi minimal per SDG untuk perbandingan sitasi/kolaborasi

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
        [$summary, $insights] = buildInsights($pdo);
        echo json_encode([
            'status'       => 'ok',
            'summary'      => $summary,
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

/** @return array{0:array,1:list<array>} [ringkasan, wawasan] */
function buildInsights(PDO $pdo): array
{
    $lastYear  = (int) date('Y') - 1;
    $firstYear = $lastYear - INSIGHT_YEARS + 1;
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

    // overall
    $mA = $sumWin($mappedYear, $winA);
    $mB = $sumWin($mappedYear, $winB);
    if ($mA / 2 >= INSIGHT_MIN_BASE) {
        $add([
            'kind' => 'overall', 'category' => 'trend', 'icon' => $mB >= $mA ? 'trend_up' : 'trend_down', 'sdg' => null,
            'params' => ['avgA' => round($mA / 2, 1), 'avgB' => round($mB / 2, 1), 'pct' => round(($mB - $mA) / $mA * 100, 1),
                         'a1' => $winA[0], 'a2' => $winA[1], 'b1' => $winB[0], 'b2' => $winB[1]],
            'metric' => ['type' => 'pct', 'value' => round(($mB - $mA) / $mA * 100, 1)],
            'series' => array_values($mappedYear), 'series_start' => $firstYear,
        ]);
    }

    // share_up / share_down (poin persen porsi SDG di antara publikasi ber-SDG)
    $shift = [];
    if ($mA > 0 && $mB > 0) {
        foreach ($perYear as $s => $byYear) {
            $a = $sumWin($byYear, $winA);
            $b = $sumWin($byYear, $winB);
            if ($a / 2 < INSIGHT_MIN_BASE) {
                continue;
            }
            $shA = $a / $mA * 100;
            $shB = $b / $mB * 100;
            $shift[$s] = ['pp' => round($shB - $shA, 1), 'shareA' => round($shA, 1), 'shareB' => round($shB, 1),
                          'countA' => $a, 'countB' => $b, 'pct' => round(($b - $a) / $a * 100, 1)];
        }
    }
    if ($shift) {
        uasort($shift, static fn ($x, $y) => $y['pp'] <=> $x['pp']);
        $up = array_key_first($shift);
        $down = array_key_last($shift);
        $win = ['a1' => $winA[0], 'a2' => $winA[1], 'b1' => $winB[0], 'b2' => $winB[1]];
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
        if ($y > $lastYear || !isset($sdgsOf[$doi])) {
            continue;
        }
        $yearSum[$y] = ($yearSum[$y] ?? 0) + $cites[$doi];
        $yearN[$y] = ($yearN[$y] ?? 0) + 1;
    }
    $rel = []; // sdg => [sum, n]
    foreach ($year as $doi => $y) {
        if ($y > $lastYear || !isset($sdgsOf[$doi]) || ($yearN[$y] ?? 0) < 10) {
            continue;
        }
        $mean = $yearSum[$y] / $yearN[$y];
        if ($mean <= 0) {
            continue;
        }
        foreach (array_keys($sdgsOf[$doi]) as $s) {
            $rel[$s][0] = ($rel[$s][0] ?? 0) + $cites[$doi] / $mean;
            $rel[$s][1] = ($rel[$s][1] ?? 0) + 1;
        }
    }
    $impact = [];
    foreach ($rel as $s => [$sum, $n]) {
        if ($n >= INSIGHT_MIN_SDG) {
            $impact[$s] = ['index' => round($sum / $n, 2), 'n' => $n];
        }
    }
    if ($impact) {
        uasort($impact, static fn ($x, $y) => $y['index'] <=> $x['index']);
        $best = (int) array_key_first($impact);
        if ($impact[$best]['index'] > 1) {
            $add(['kind' => 'impact', 'category' => 'comparison', 'icon' => 'star', 'sdg' => $best,
                  'params' => $impact[$best], 'metric' => ['type' => 'times', 'value' => $impact[$best]['index']],
                  'series' => null, 'series_start' => null]);
        }
    }

    // intl: negara semua penulis dari afiliasi artikel
    $countries = [];
    try {
        $st = $pdo->query(
            'SELECT pf.doi, pf.country, i.country FROM publication_affiliations pf LEFT JOIN institutions i ON i.id = pf.institution_id'
        );
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            if (!isset($sdgsOf[$r[0]])) {
                continue;
            }
            $iso = insIso($r[1]) ?? insIso($r[2]);
            if ($iso !== null) {
                $countries[$r[0]][$iso] = true;
            }
        }
    } catch (Throwable) {
        // tabel dibuat harvester Sangia APIs; belum ada = wawasan ini tidak ditampilkan
    }
    if ($countries) {
        $known = [];
        $intl = [];
        foreach ($countries as $doi => $set) {
            foreach (array_keys($sdgsOf[$doi]) as $s) {
                $known[$s] = ($known[$s] ?? 0) + 1;
                if (count($set) >= 2) {
                    $intl[$s] = ($intl[$s] ?? 0) + 1;
                }
            }
        }
        $rate = [];
        foreach ($known as $s => $n) {
            if ($n >= INSIGHT_MIN_SDG) {
                $rate[$s] = round(($intl[$s] ?? 0) / $n * 100, 1);
            }
        }
        if ($rate) {
            arsort($rate);
            $c = (int) array_key_first($rate);
            $allIntl = count(array_filter($countries, static fn ($set) => count($set) >= 2));
            if ($rate[$c] > 0) {
                $add(['kind' => 'intl', 'category' => 'comparison', 'icon' => 'users', 'sdg' => $c,
                      'params' => ['pct' => $rate[$c], 'n' => $intl[$c] ?? 0, 'known' => $known[$c],
                                   'overall' => round($allIntl / count($countries) * 100, 1)],
                      'metric' => ['type' => 'share', 'value' => $rate[$c]],
                      'series' => null, 'series_start' => null]);
            }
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

    return [$summary, $out];
}
