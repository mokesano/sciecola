<?php
declare(strict_types=1);

/**
 * @file api/wrapper/sdg_explorer.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Data halaman /sdgs (Jelajah SDG): metrik 17 SDG, keterkaitan antar-SDG, 5 pilar, tren.
 *
 * Endpoint:
 *   GET /api/sdg_explorer.php?since=2017   (opsional; 0/kosong = semua tahun)
 *
 * Semua angka dihitung langsung dari database Sciecola (tanpa data contoh):
 *   work_sdgs (doi, sdg_number, confidence) → publications (tahun, sitasi, jurnal)
 *   → publication_authors (orcid) → researchers / institutions (negara).
 * Satu artikel = satu DOI. Satu DOI bisa terpetakan ke beberapa SDG, sehingga jumlah artikel
 * semua SDG bisa lebih besar daripada jumlah artikel terklasifikasi. Bila satu DOI punya
 * beberapa versi klasifikasi untuk SDG yang sama, keyakinan tertinggi yang dipakai.
 *
 * Respons:
 *   summary  — korpus, artikel terklasifikasi, cakupan, SDG terwakili, rata-rata SDG per artikel,
 *              sitasi, peneliti & negara yang berkontribusi
 *   sdgs[17] — artikel, pangsa (% artikel terklasifikasi), sitasi, sitasi/artikel (≥ CPP_MIN
 *              artikel), keyakinan rata-rata, peneliti, jurnal, negara, pertumbuhan 3 tahun,
 *              tahun pertama & puncak, deret tahunan, 5 negara & 5 SDG pendamping teratas
 *   matrix   — 17×17 jumlah artikel yang memuat dua SDG sekaligus (diagonal = artikel SDG itu)
 *   pillars  — 5P PBB: People (1–5), Planet (6, 12–15), Prosperity (7–11), Peace (16), Partnership (17)
 *   yearly   — artikel terklasifikasi per tahun per pilar (tahun berjalan ditandai partial)
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Support\CountryGroups;

const SDGX_PILLARS = [
    'people'      => [1, 2, 3, 4, 5],
    'planet'      => [6, 12, 13, 14, 15],
    'prosperity'  => [7, 8, 9, 10, 11],
    'peace'       => [16],
    'partnership' => [17],
];
/** Sitasi per artikel hanya dihitung bila SDG punya ≥ batas ini artikel. */
const SDGX_CPP_MIN = 5;
/** Panjang deret tahunan (tahun terakhir). */
const SDGX_YEARS = 12;

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    $now   = (int) date('Y');
    $since = (int) ($_GET['since'] ?? 0);
    $since = ($since >= 1900 && $since <= $now) ? $since : 0;

    echo json_encode(sdgxBuild($pdo, $since, $now), JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[sdg_explorer] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data SDG gagal dimuat']);
}

function sdgxBuild(PDO $pdo, int $since, int $now): array
{
    // Publikasi: doi → [tahun, sitasi, jurnal]
    $docs = [];
    foreach ($pdo->query('SELECT doi, publication_year, citation_count, journal_id FROM publications')->fetchAll(PDO::FETCH_NUM) as [$doi, $y, $c, $j]) {
        $y = $y !== null ? (int) $y : null;
        if ($since && ($y === null || $y < $since)) continue;
        $docs[strtolower((string) $doi)] = [$y, (int) $c, $j !== null ? (int) $j : null];
    }

    // Klasifikasi: doi → [sdg → keyakinan tertinggi]
    $tags = [];
    foreach ($pdo->query('SELECT doi, sdg_number, MAX(confidence) FROM work_sdgs GROUP BY doi, sdg_number')->fetchAll(PDO::FETCH_NUM) as [$doi, $n, $conf]) {
        $doi = strtolower((string) $doi);
        $n = (int) $n;
        if ($n < 1 || $n > 17 || !isset($docs[$doi])) continue;
        $tags[$doi][$n] = $conf !== null ? (float) $conf : null;
    }

    // Penulis ber-ORCID per DOI, dan negara peneliti (profil, atau negara institusinya)
    $authors = [];
    foreach ($pdo->query('SELECT DISTINCT doi, orcid FROM publication_authors WHERE orcid IS NOT NULL AND orcid <> \'\'')->fetchAll(PDO::FETCH_NUM) as [$doi, $o]) {
        $doi = strtolower((string) $doi);
        if (isset($tags[$doi])) $authors[$doi][] = strtoupper((string) $o);
    }
    $country = [];
    foreach ($pdo->query('SELECT r.orcid, r.country, i.country FROM researchers r LEFT JOIN institutions i ON i.id = r.institution_id')->fetchAll(PDO::FETCH_NUM) as [$o, $rc, $ic]) {
        $iso = CountryGroups::iso(($rc ?: $ic) ?: null);
        if ($iso !== null) $country[strtoupper((string) $o)] = $iso;
    }

    $yearsFrom = max($since ?: 0, $now - SDGX_YEARS + 1);
    $empty = static fn () => [
        'articles' => 0, 'citations' => 0, 'conf' => [], 'researchers' => [], 'journals' => [], 'countries' => [],
        'yearly' => [], 'co' => [], 'years' => [],
    ];
    $per = array_fill(1, 17, null);
    foreach ($per as $n => $_) $per[$n] = $empty();
    $matrix = array_fill(1, 17, array_fill(1, 17, 0));
    $pillarDocs = array_fill_keys(array_keys(SDGX_PILLARS), 0);
    $yearly = [];
    $allResearchers = [];
    $allCountries = [];
    $tagCount = 0;
    $classifiedCites = 0;

    foreach ($tags as $doi => $set) {
        [$y, $c, $j] = $docs[$doi];
        $sdgs = array_keys($set);
        $tagCount += count($sdgs);
        $classifiedCites += $c;
        $people = $authors[$doi] ?? [];
        $nations = array_values(array_unique(array_filter(array_map(static fn ($o) => $country[$o] ?? null, $people))));
        foreach ($people as $o) $allResearchers[$o] = true;
        foreach ($nations as $iso) $allCountries[$iso] = true;

        foreach ($sdgs as $n) {
            $s = &$per[$n];
            $s['articles']++;
            $s['citations'] += $c;
            if ($set[$n] !== null) $s['conf'][] = $set[$n];
            foreach ($people as $o) $s['researchers'][$o] = true;
            if ($j !== null) $s['journals'][$j] = true;
            foreach ($nations as $iso) $s['countries'][$iso] = ($s['countries'][$iso] ?? 0) + 1;
            if ($y !== null) $s['years'][$y] = ($s['years'][$y] ?? 0) + 1;
            foreach ($sdgs as $m) $matrix[$n][$m]++;
            unset($s);
        }
        $inPillar = [];
        foreach (SDGX_PILLARS as $p => $members) {
            if (array_intersect($sdgs, $members)) {
                $pillarDocs[$p]++;
                $inPillar[] = $p;
            }
        }
        if ($y !== null && $y >= $yearsFrom && $y <= $now) {
            $yearly[$y] ??= ['year' => $y, 'total' => 0] + array_fill_keys(array_keys(SDGX_PILLARS), 0);
            $yearly[$y]['total']++;
            foreach ($inPillar as $p) $yearly[$y][$p]++;
        }
    }

    $classified = count($tags);
    $corpus = count($docs);
    $span = range($yearsFrom, $now);

    $sdgRows = [];
    foreach ($per as $n => $s) {
        ksort($s['years']);
        $ys = array_keys($s['years']);
        // Pertumbuhan: 3 tahun penuh terakhir dibanding 3 tahun sebelumnya (tahun berjalan tidak dihitung).
        $recent = $prev = 0;
        foreach ($s['years'] as $y => $k) {
            if ($y >= $now - 3 && $y <= $now - 1) $recent += $k;
            elseif ($y >= $now - 6 && $y <= $now - 4) $prev += $k;
        }
        arsort($s['countries']);
        $co = [];
        foreach ($matrix[$n] as $m => $k) {
            if ($m !== $n && $k > 0) $co[$m] = $k;
        }
        arsort($co);
        $peak = null;
        if ($s['years']) {
            $mx = max($s['years']);
            foreach ($s['years'] as $y => $k) if ($k === $mx) { $peak = $y; }
        }
        $sdgRows[] = [
            'sdg'          => $n,
            'articles'     => $s['articles'],
            'share'        => $classified ? round($s['articles'] / $classified * 100, 1) : 0.0,
            'citations'    => $s['citations'],
            'cpp'          => $s['articles'] >= SDGX_CPP_MIN ? round($s['citations'] / $s['articles'], 2) : null,
            'confidence'   => $s['conf'] ? round(array_sum($s['conf']) / count($s['conf']), 3) : null,
            'researchers'  => count($s['researchers']),
            'journals'     => count($s['journals']),
            'countries'    => count($s['countries']),
            'growth'       => $prev > 0 ? round(($recent - $prev) / $prev * 100, 1) : null,
            'recent3'      => $recent,
            'prev3'        => $prev,
            'firstYear'    => $ys ? min($ys) : null,
            'peakYear'     => $peak,
            'yearly'       => array_map(static fn ($y) => ['year' => $y, 'articles' => $s['years'][$y] ?? 0], $span),
            'topCountries' => array_map(static fn ($iso, $k) => ['iso' => $iso, 'articles' => $k], array_slice(array_keys($s['countries']), 0, 5), array_slice(array_values($s['countries']), 0, 5)),
            'cooccur'      => array_map(static fn ($m, $k) => ['sdg' => (int) $m, 'articles' => $k], array_slice(array_keys($co), 0, 5), array_slice(array_values($co), 0, 5)),
        ];
    }

    $pillars = [];
    foreach (SDGX_PILLARS as $p => $members) {
        $pillars[] = [
            'id'       => $p,
            'sdgs'     => $members,
            'articles' => $pillarDocs[$p],
            'share'    => $classified ? round($pillarDocs[$p] / $classified * 100, 1) : 0.0,
        ];
    }

    $years = [];
    foreach ($span as $y) {
        $years[] = ($yearly[$y] ?? ['year' => $y, 'total' => 0] + array_fill_keys(array_keys(SDGX_PILLARS), 0)) + ['partial' => $y === $now];
    }
    // Deret dimulai dari tahun pertama yang punya artikel (tanpa ekor kosong di depan).
    while ($years && $years[0]['total'] === 0) array_shift($years);

    return [
        'status'  => 'success',
        'filters' => ['since' => $since ?: null],
        'summary' => [
            'corpus'      => $corpus,
            'classified'  => $classified,
            'coverage'    => $corpus ? round($classified / $corpus * 100, 1) : null,
            'represented' => count(array_filter($sdgRows, static fn ($r) => $r['articles'] > 0)),
            'perArticle'  => $classified ? round($tagCount / $classified, 2) : null,
            'citations'   => $classifiedCites,
            'researchers' => count($allResearchers),
            'countries'   => count($allCountries),
            'cppMin'      => SDGX_CPP_MIN,
            'growthWindow' => ['recent' => [$now - 3, $now - 1], 'previous' => [$now - 6, $now - 4]],
        ],
        'sdgs'      => $sdgRows,
        'matrix'    => array_values(array_map('array_values', $matrix)),
        'pillars'   => $pillars,
        'yearly'    => $years,
        'timestamp' => date('c'),
    ];
}
