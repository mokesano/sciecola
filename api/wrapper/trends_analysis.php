<?php
declare(strict_types=1);

/**
 * @file api/wrapper/trends_analysis.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Analisis tren publikasi, sitasi, SDG, dan kolaborasi — seluruhnya dihitung dari database.
 *
 * GET /api/trends_analysis.php[?years=5&sdg=13]
 *   years = 0 → seluruh waktu; sdg = 1..17 → hanya publikasi yang terpetakan ke SDG itu
 *   (berlaku untuk SEMUA bagian: tahunan, proyeksi, SDG, kolaborasi).
 * Dipakai juga /platform-overview (yearly, deltas).
 *
 * Kecepatan: data diambil dalam tiga kueri datar (publikasi; DOI–SDG; DOI–negara) lalu dihitung
 * di PHP. Versi sebelumnya memakai COUNT(DISTINCT …) di atas tabel turunan seluruh
 * publication_authors tanpa indeks — ±30 detik (5 tahun) sampai ±100 detik (semua waktu).
 *
 * Aturan perhitungan:
 *  - Tahun berjalan ditandai `partial: true` dan tidak dipakai untuk pertumbuhan maupun proyeksi.
 *  - Tahun tanpa publikasi di dalam rentang diisi 0 (tidak dilewati).
 *  - Pertumbuhan: tahun lengkap pertama vs terakhir dalam periode; dasar minimal TRENDS_MIN_BASE.
 *  - Rata-rata sitasi per tahun terbit bergantung pada umur artikel (artikel baru belum sempat
 *    dikutip), sehingga perubahannya tidak dimaknai sebagai naik/turunnya dampak (citation_note).
 *  - Proyeksi: regresi linear kuadrat terkecil atas paling banyak TRENDS_FIT_YEARS tahun lengkap
 *    terakhir (minimal 3), garis tren ditampilkan pada tahun-tahun itu lalu diteruskan dua tahun.
 *  - Negara penulis: afiliasi SEMUA penulis pada artikel (publication_affiliations, diisi harvester
 *    Sangia APIs dari OpenAlex/Crossref); bila artikel belum diperiksa, cadangan = negara peneliti
 *    terdata (researchers.country / institusinya). Lintas negara = ≥ 2 negara pada satu artikel.
 *    Negara mitra = negara yang paling sering terlibat dalam publikasi lintas negara.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Database\Db;
use Sciecola\Support\CountryGroups;

const TRENDS_MIN_BASE  = 3; // publikasi minimal di tahun awal agar persentase pertumbuhan bermakna
const TRENDS_FIT_YEARS = 8; // tahun lengkap terakhir yang dipakai regresi proyeksi

if (!defined('TRENDS_NO_RUN')) {
    $years = isset($_GET['years']) ? max(0, min(50, (int) $_GET['years'])) : 5;
    $sdg   = isset($_GET['sdg'])   ? max(0, min(17, (int) $_GET['sdg'])) : 0;
    try {
        $pdo = Db::pdo();
        if (!$pdo) {
            throw new RuntimeException('database tidak dapat dihubungi');
        }
        echo json_encode([
            'status'      => 'success',
            'data'        => buildTrends($pdo, $years, $sdg),
            'data_source' => 'database',
            'timestamp'   => date('c'),
        ], JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        error_log('[trends_analysis] ' . $e->getMessage());
        http_response_code(503);
        echo json_encode([
            'status'      => 'error',
            'message'     => 'Data tren belum tersedia.',
            'data_source' => 'unavailable',
        ], JSON_UNESCAPED_UNICODE);
    }
}

function sdgMeta(): array
{
    return [
        1 => ['No Poverty', '#e5243b'], 2 => ['Zero Hunger', '#dda63a'], 3 => ['Good Health', '#4c9f38'],
        4 => ['Quality Education', '#c5192d'], 5 => ['Gender Equality', '#ff3a21'], 6 => ['Clean Water', '#26bde2'],
        7 => ['Clean Energy', '#fcc30b'], 8 => ['Decent Work', '#a21942'], 9 => ['Industry & Innovation', '#fd6925'],
        10 => ['Reduced Inequalities', '#dd1367'], 11 => ['Sustainable Cities', '#fd9d24'],
        12 => ['Responsible Consumption', '#bf8b2e'], 13 => ['Climate Action', '#3f7e44'],
        14 => ['Life Below Water', '#0a97d9'], 15 => ['Life on Land', '#56c02b'],
        16 => ['Peace & Justice', '#00689d'], 17 => ['Partnerships', '#19486a'],
    ];
}

function pct(float $from, float $to): ?float
{
    return $from > 0 ? round(($to - $from) / $from * 100, 1) : null;
}

/** Regresi linear sederhana (kuadrat terkecil). @return array{0:float,1:float,2:?float} [slope, intercept, R²] */
function linearFit(array $xs, array $ys): array
{
    $n = count($xs);
    $mx = array_sum($xs) / $n;
    $my = array_sum($ys) / $n;
    $num = 0.0; $den = 0.0; $tot = 0.0;
    foreach ($xs as $i => $x) {
        $num += ($x - $mx) * ($ys[$i] - $my);
        $den += ($x - $mx) ** 2;
        $tot += ($ys[$i] - $my) ** 2;
    }
    $slope = $den > 0 ? $num / $den : 0.0;
    $intercept = $my - $slope * $mx;
    $res = 0.0;
    foreach ($xs as $i => $x) {
        $res += ($ys[$i] - ($slope * $x + $intercept)) ** 2;
    }
    return [$slope, $intercept, $tot > 0 ? max(0.0, 1 - $res / $tot) : null];
}

/** Kode negara ISO2 dari nilai tersimpan (kode atau nama); null bila tidak dikenali. */
function trendsIso(?string $raw): ?string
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

function tableExists(PDO $pdo, string $table): bool
{
    try {
        return $pdo->query("SELECT 1 FROM {$table} WHERE 1 = 0") !== false;
    } catch (Throwable) {
        return false;
    }
}

function buildTrends(PDO $pdo, int $years, int $sdg): array
{
    $currentYear = (int) date('Y');
    $where  = 'p.publication_year IS NOT NULL AND p.publication_year <= ' . $currentYear;
    if ($years > 0) {
        $where .= ' AND p.publication_year >= ' . ($currentYear - $years + 1);
    }
    if ($sdg > 0) {
        $where .= ' AND EXISTS (SELECT 1 FROM work_sdgs wf WHERE wf.doi = p.doi AND wf.sdg_number = ' . $sdg . ')';
    }
    $meta = sdgMeta();

    // ── Data dasar: satu baris per publikasi ────────────────────────────────
    $pubYear = [];
    $pubCites = [];
    $st = $pdo->query("SELECT p.doi, p.publication_year, p.citation_count FROM publications p WHERE {$where}");
    while ($r = $st->fetch(PDO::FETCH_NUM)) {
        $pubYear[$r[0]] = (int) $r[1];
        $pubCites[$r[0]] = (int) $r[2];
    }

    // ── 1. Publikasi & sitasi per tahun (tahun kosong = 0) ────────────────────
    $byYear = [];
    foreach ($pubYear as $doi => $y) {
        $byYear[$y] ??= ['p' => 0, 'c' => 0];
        $byYear[$y]['p']++;
        $byYear[$y]['c'] += $pubCites[$doi];
    }
    $allYears = [];
    if ($byYear) {
        $start = $years > 0 ? $currentYear - $years + 1 : min(array_keys($byYear));
        $allYears = range($start, $currentYear);
    }
    $yearly = [];
    foreach ($allYears as $y) {
        $p = $byYear[$y]['p'] ?? 0;
        $c = $byYear[$y]['c'] ?? 0;
        $yearly[] = [
            'year'          => (string) $y,
            'pub_count'     => $p,
            'citations'     => $c,
            'avg_citations' => $p > 0 ? round($c / $p, 2) : 0,
            'partial'       => $y === $currentYear,
        ];
    }
    $complete = array_values(array_filter($yearly, static fn ($r) => !$r['partial']));
    // tahun lengkap pertama yang berisi publikasi (awal rentang "semua waktu" bukan deretan nol)
    while (count($complete) > 1 && $complete[0]['pub_count'] === 0) {
        array_shift($complete);
    }

    $deltas = ['pub_count' => null, 'avg_citations' => null, 'from_year' => null, 'to_year' => null,
               'from_pubs' => null, 'to_pubs' => null, 'from_avg' => null, 'to_avg' => null];
    if (count($complete) >= 2) {
        $f = $complete[0];
        $l = $complete[count($complete) - 1];
        $deltas = [
            'pub_count'     => $f['pub_count'] >= TRENDS_MIN_BASE ? pct($f['pub_count'], $l['pub_count']) : null,
            // tetap dikirim (kompatibel), tetapi bergantung pada umur artikel — lihat citation_note
            'avg_citations' => pct((float) $f['avg_citations'], (float) $l['avg_citations']),
            'from_year'     => $f['year'],
            'to_year'       => $l['year'],
            'from_pubs'     => $f['pub_count'],
            'to_pubs'       => $l['pub_count'],
            'from_avg'      => $f['avg_citations'],
            'to_avg'        => $l['avg_citations'],
        ];
    }
    // Tahun terbit dengan rata-rata sitasi tertinggi (min. TRENDS_MIN_BASE publikasi)
    $bestCite = null;
    foreach ($complete as $r) {
        if ($r['pub_count'] >= TRENDS_MIN_BASE && ($bestCite === null || $r['avg_citations'] > $bestCite['avg'])) {
            $bestCite = ['year' => $r['year'], 'avg' => $r['avg_citations']];
        }
    }

    // ── 2. Proyeksi (regresi linear atas ≤ TRENDS_FIT_YEARS tahun lengkap terakhir) ──
    $projection = [];
    $projMeta = null;
    $fit = array_slice($complete, -TRENDS_FIT_YEARS);
    if (count($fit) >= 3) {
        $xs = array_map(static fn ($r) => (int) $r['year'], $fit);
        $ys = array_map(static fn ($r) => (float) $r['pub_count'], $fit);
        [$slope, $intercept, $r2] = linearFit($xs, $ys);
        $line = static fn (int $y): int => (int) max(0, round($slope * $y + $intercept));
        foreach ($fit as $r) {
            $projection[] = ['year' => $r['year'], 'actual' => $r['pub_count'], 'projected' => $line((int) $r['year'])];
        }
        $last = (int) end($xs);
        for ($i = 1; $i <= 2; $i++) {
            $projection[] = ['year' => (string) ($last + $i), 'actual' => null, 'projected' => $line($last + $i)];
        }
        $partialRow = null;
        foreach ($yearly as $r) {
            if ($r['partial']) {
                $partialRow = $r;
            }
        }
        $projMeta = [
            'fit_from'       => (string) $xs[0],
            'fit_to'         => (string) $last,
            'slope'          => round($slope, 1),
            'r2'             => $r2 !== null ? round($r2, 2) : null,
            'next_year'      => (string) ($last + 1),
            'next_value'     => $line($last + 1),
            'end_year'       => (string) ($last + 2),
            'end_value'      => $line($last + 2),
            'partial_year'   => $partialRow ? $partialRow['year'] : null,
            'partial_actual' => $partialRow ? $partialRow['pub_count'] : null,
        ];
    }

    // ── 3. Publikasi per SDG per tahun ────────────────────────────────────────
    $sdgYear = [];   // [sdg][year] => n
    $withSdg = [];   // doi => true
    $st = $pdo->query("SELECT DISTINCT ws.doi, ws.sdg_number FROM work_sdgs ws JOIN publications p ON p.doi = ws.doi WHERE {$where}");
    while ($r = $st->fetch(PDO::FETCH_NUM)) {
        if (!isset($pubYear[$r[0]])) {
            continue;
        }
        $s = (int) $r[1];
        $y = $pubYear[$r[0]];
        $sdgYear[$s][$y] = ($sdgYear[$s][$y] ?? 0) + 1;
        $withSdg[$r[0]] = true;
    }
    $firstY = isset($complete[0]) ? (int) $complete[0]['year'] : null;
    $lastY  = $complete ? (int) $complete[count($complete) - 1]['year'] : null;
    $mapped = count($withSdg);

    $sdgSummary = [];
    foreach ($sdgYear as $s => $ys) {
        $total = array_sum($ys);
        $from  = $firstY !== null ? ($ys[$firstY] ?? 0) : 0;
        $to    = $lastY !== null ? ($ys[$lastY] ?? 0) : 0;
        $sdgSummary[] = [
            'sdg'           => $s,
            'topic'         => $meta[$s][0] ?? "SDG {$s}",
            'color'         => $meta[$s][1] ?? '#6b7280',
            'current_count' => $total,
            'share'         => $mapped ? round($total / $mapped * 100, 1) : null,
            'from_count'    => $from,
            'to_count'      => $to,
            'growth'        => ($firstY !== null && $lastY !== null && $firstY !== $lastY && $from >= TRENDS_MIN_BASE)
                ? pct($from, $to) : null,
        ];
    }
    // Grafik pertumbuhan: SDG yang pertumbuhannya bisa dihitung, terbesar dulu.
    $topicsGrowth = array_values(array_filter($sdgSummary, static fn ($x) => $x['growth'] !== null));
    usort($topicsGrowth, static fn ($a, $b) => [$b['growth'], $b['current_count']] <=> [$a['growth'], $a['current_count']]);
    $topicsGrowth = array_slice($topicsGrowth, 0, 10);
    // Kartu SDG teratas: publikasi terbanyak (pertumbuhannya ikut ditampilkan).
    usort($sdgSummary, static fn ($a, $b) => [$b['current_count'], $a['sdg']] <=> [$a['current_count'], $b['sdg']]);

    $topKeys = array_map(static fn ($x) => $x['sdg'], array_slice($sdgSummary, 0, 5));
    $fieldTrends = [];
    foreach ($allYears as $y) {
        $row = ['year' => (string) $y, 'partial' => $y === $currentYear];
        foreach ($topKeys as $s) {
            $row["sdg{$s}"] = (int) ($sdgYear[$s][$y] ?? 0);
        }
        $fieldTrends[] = $row;
    }
    $topSdgs = array_map(static fn ($x) => [
        'sdg' => $x['sdg'], 'name' => $x['topic'], 'color' => $x['color'], 'count' => $x['current_count'],
    ], array_slice($sdgSummary, 0, 5));

    // ── 4. Kolaborasi: negara semua penulis per artikel ───────────────────────
    $countriesOf = []; // doi => [iso => true]
    $fromArticles = [];
    if (tableExists($pdo, 'publication_affiliations')) {
        $st = $pdo->query(
            "SELECT pf.doi, pf.country, i.country
               FROM publication_affiliations pf
               JOIN publications p ON p.doi = pf.doi
               LEFT JOIN institutions i ON i.id = pf.institution_id
              WHERE {$where}"
        );
        while ($r = $st->fetch(PDO::FETCH_NUM)) {
            if (!isset($pubYear[$r[0]])) {
                continue;
            }
            $fromArticles[$r[0]] = true;
            $iso = trendsIso($r[1]) ?? trendsIso($r[2]);
            if ($iso !== null) {
                $countriesOf[$r[0]][$iso] = true;
            }
        }
    }
    // cadangan: artikel yang afiliasi penulisnya belum diperiksa → negara peneliti terdata
    $fallback = 0;
    $st = $pdo->query(
        "SELECT pa.doi, r.country, i.country
           FROM publication_authors pa
           JOIN publications p ON p.doi = pa.doi
           JOIN researchers r ON r.orcid = pa.orcid
           LEFT JOIN institutions i ON i.id = r.institution_id
          WHERE {$where}"
    );
    $seenFallback = [];
    while ($r = $st->fetch(PDO::FETCH_NUM)) {
        if (!isset($pubYear[$r[0]]) || isset($fromArticles[$r[0]])) {
            continue;
        }
        $iso = trendsIso($r[1]) ?? trendsIso($r[2]);
        if ($iso !== null) {
            $countriesOf[$r[0]][$iso] = true;
            if (!isset($seenFallback[$r[0]])) {
                $seenFallback[$r[0]] = true;
                $fallback++;
            }
        }
    }

    $collabYear = [];
    $partners = [];
    $intlTotal = 0;
    foreach ($pubYear as $doi => $y) {
        $collabYear[$y] ??= ['total' => 0, 'known' => 0, 'intl' => 0];
        $collabYear[$y]['total']++;
        $n = isset($countriesOf[$doi]) ? count($countriesOf[$doi]) : 0;
        if ($n >= 1) {
            $collabYear[$y]['known']++;
        }
        if ($n >= 2) {
            $collabYear[$y]['intl']++;
            $intlTotal++;
            foreach (array_keys($countriesOf[$doi]) as $c) {
                $partners[$c] = ($partners[$c] ?? 0) + 1;
            }
        }
    }
    $collabTrend = [];
    foreach ($allYears as $y) {
        $c = $collabYear[$y] ?? ['total' => 0, 'known' => 0, 'intl' => 0];
        $collabTrend[] = [
            'year'          => (string) $y,
            'total'         => $c['total'],
            'known'         => $c['known'],
            'international' => $c['intl'],
            'national'      => $c['known'] - $c['intl'],
            'intl_percent'  => $c['known'] > 0 ? round($c['intl'] / $c['known'] * 100, 1) : null,
            'partial'       => $y === $currentYear,
        ];
    }
    $known = array_sum(array_column($collabTrend, 'known'));
    arsort($partners);
    $topCountries = [];
    foreach (array_slice($partners, 0, 8, true) as $c => $n) {
        $topCountries[] = [
            'country'        => (string) $c,
            'collaborations' => $n,
            'share'          => $intlTotal ? round($n / $intlTotal * 100, 1) : null,
        ];
    }

    return [
        'yearly'             => $yearly,
        'deltas'             => $deltas,
        'best_citation_year' => $bestCite,
        'projection'         => $projection,
        'projection_meta'    => $projMeta,
        'topics_growth'      => $topicsGrowth,
        'sdg_summary'        => $sdgSummary,
        'field_trends'       => $fieldTrends,
        'top_sdgs'           => $topSdgs,
        'sdg_mapped'         => $mapped,
        'collab_trend'       => $known > 0 ? $collabTrend : [],
        'collab_summary'     => [
            'known'          => $known,
            'international'  => $intlTotal,
            'countries'      => count($partners),
            'from_articles'  => count(array_intersect_key($fromArticles, $countriesOf)),
            'from_profiles'  => $fallback,
        ],
        'home_country'       => null, // dulu "negara terbanyak"; tidak dipakai lagi
        'top_countries'      => $topCountries,
        'total_publications' => count($pubYear),
        'current_year'       => (string) $currentYear,
        'sdg_filter'         => $sdg ?: null,
    ];
}
