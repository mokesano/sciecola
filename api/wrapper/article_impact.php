<?php
declare(strict_types=1);

/**
 * @file api/wrapper/article_impact.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Data halaman /article-impact (Dampak Artikel) dan ringkasan di /platform.
 *
 * Endpoint:
 *   GET /api/article_impact.php?sdg=14&years=5&q=coral&sort=impact&page=1&limit=25
 *     sdg   1–17 (opsional)        years  1/3/5/10 tahun terakhir (opsional, 0 = semua)
 *     q     kata dalam judul        sort   impact | citations | velocity | recent
 *
 * Semua angka dihitung dari database Sciecola (tanpa data contoh):
 *   publications (tahun, sitasi, jurnal) → journals (SINTA, kuartil Scopus) → work_sdgs → publication_authors.
 *
 * Indeks Dampak Artikel (0–100) = persentil sitasi artikel di antara artikel seangkatan
 * (tahun terbit sama) di seluruh korpus, metode peringkat tengah:
 *     (jumlah sitasi lebih rendah + ½ × jumlah sitasi sama) / ukuran angkatan × 100.
 * Artikel tanpa sitasi bernilai 0. Normalisasi per angkatan membuat artikel lama dan baru
 * bisa dibandingkan (artikel lama sempat mengumpulkan sitasi lebih lama). Nilai tidak berubah
 * oleh filter: filter hanya memilih artikel yang ditampilkan.
 *
 * Kelas dampak: top1 (≥ 99), top10 (≥ 90), top25 (≥ 75), upper (≥ 50), lower (< 50, tersitasi), uncited.
 * Kecepatan sitasi = sitasi / (tahun ini − tahun terbit + 1).
 *
 * Respons data:
 *   summary      — artikel, sitasi, rata-rata & median sitasi, % tersitasi, indeks-h, PP(top10%),
 *                  PP(top1%), Gini sitasi, kecepatan rata-rata, rentang tahun (hasil filter)
 *   points       — titik artikel untuk peta dampak (tahun × sitasi), maks. ATI_POINTS
 *   classes      — distribusi kelas dampak hasil filter vs seluruh korpus
 *   articles     — satu halaman artikel (+ angkatan: ukuran, median, P90, peringkat)
 *   by_sdg       — 17 SDG (filter tahun & kata, tanpa filter SDG)
 *   by_year      — per tahun terbit (hasil filter)
 *   by_sinta / by_quartile — per akreditasi SINTA / kuartil Scopus jurnal (hasil filter)
 * Kolom lama (total_impact, academic_impact, impact_by_sdg, sinta_breakdown) tetap dikirim
 * untuk PlatformOverview.jsx.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

/** Batas titik pada peta dampak hero. */
const ATI_POINTS = 1600;
/** Angkatan dengan artikel lebih sedikit dari ini ditandai "angkatan kecil". */
const ATI_SMALL_COHORT = 10;
const ATI_CLASSES = ['top1', 'top10', 'top25', 'upper', 'lower', 'uncited'];

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
    // (/api/wrapper/article_impact.php) tanpa melalui front controller.
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }

    $sort = (string) ($_GET['sort'] ?? 'impact');
    $opts = [
        'sdg'   => max(0, min(17, (int) ($_GET['sdg'] ?? 0))),
        'years' => max(0, min(100, (int) ($_GET['years'] ?? 0))),
        'q'     => mb_substr(trim((string) ($_GET['q'] ?? '')), 0, 120),
        'sort'  => in_array($sort, ['impact', 'citations', 'velocity', 'recent', 'year'], true) ? ($sort === 'year' ? 'recent' : $sort) : 'impact',
        'page'  => max(1, (int) ($_GET['page'] ?? 1)),
        'limit' => min(100, max(1, (int) ($_GET['limit'] ?? 25))),
        'now'   => (int) date('Y'),
    ];

    echo json_encode([
        'status'    => 'success',
        'data'      => atiBuild($pdo, $opts),
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    http_response_code($code >= 400 && $code < 600 ? $code : 500);
    error_log('[article_impact] ' . $e->getMessage());
    echo json_encode(['status' => 'error', 'message' => $code === 503 ? $e->getMessage() : 'Data dampak artikel gagal dimuat']);
}

// ─── Perhitungan ─────────────────────────────────────────────────────────────

function atiBuild(PDO $pdo, array $o): array
{
    $now = $o['now'];

    // Korpus: doi → [tahun, sitasi, jurnal]
    $docs = [];
    foreach ($pdo->query('SELECT doi, publication_year, citation_count, journal_id FROM publications')->fetchAll(PDO::FETCH_NUM) as [$doi, $y, $c, $j]) {
        $y = $y !== null && (int) $y >= 1900 && (int) $y <= $now + 1 ? (int) $y : null;
        $docs[(string) $doi] = ['y' => $y, 'c' => max(0, (int) $c), 'j' => $j !== null ? (int) $j : null];
    }

    $sdgsOf = [];
    foreach ($pdo->query('SELECT DISTINCT doi, sdg_number FROM work_sdgs')->fetchAll(PDO::FETCH_NUM) as [$doi, $n]) {
        $n = (int) $n;
        if ($n >= 1 && $n <= 17 && isset($docs[$doi])) {
            $sdgsOf[$doi][$n] = true;
        }
    }

    $journals = [];
    foreach ($pdo->query('SELECT id, title, sinta_grade, quartile FROM journals')->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $g = strtoupper(trim((string) ($r['sinta_grade'] ?? '')));
        $q = (int) ($r['quartile'] ?? 0);
        $journals[(int) $r['id']] = [
            'title' => (string) $r['title'],
            'sinta' => preg_match('/^S[1-6]$/', $g) ? $g : null,
            'q'     => $q >= 1 && $q <= 4 ? 'Q' . $q : null,
        ];
    }

    // Angkatan (tahun terbit) → persentil peringkat tengah
    $cohorts = [];
    foreach ($docs as $d) {
        $cohorts[$d['y'] ?? 0][] = $d['c'];
    }
    $cohortStats = [];
    foreach ($cohorts as $y => $list) {
        sort($list);
        $eq   = array_count_values($list); // urutan naik mengikuti $list
        $less = [];
        $seen = 0;
        foreach ($eq as $val => $cnt) {
            $less[$val] = $seen;
            $seen += $cnt;
        }
        $cohortStats[$y] = ['n' => count($list), 'less' => $less, 'eq' => $eq,
                            'median' => atiQuantile($list, 0.5), 'p90' => atiQuantile($list, 0.9)];
    }
    foreach ($docs as &$d) {
        $cs = $cohortStats[$d['y'] ?? 0];
        $d['p'] = $d['c'] > 0 ? round(($cs['less'][$d['c']] + 0.5 * $cs['eq'][$d['c']]) / $cs['n'] * 100, 1) : 0.0;
        $d['k'] = atiClass($d['p'], $d['c']);
        $d['v'] = $d['y'] !== null ? round($d['c'] / max(1, $now - $d['y'] + 1), 2) : null;
    }
    unset($d);

    // Filter tahun & kata berlaku untuk semua bagian; filter SDG untuk semua kecuali by_sdg
    $minYear = $o['years'] > 0 ? $now - $o['years'] + 1 : null;
    $match = null;
    if ($o['q'] !== '') {
        $st = $pdo->prepare('SELECT doi FROM publications WHERE LOWER(title) LIKE ?');
        $st->execute(['%' . mb_strtolower($o['q']) . '%']);
        $match = array_fill_keys(array_map('strval', $st->fetchAll(PDO::FETCH_COLUMN)), true);
    }
    $base = [];
    foreach ($docs as $doi => $d) {
        if ($minYear !== null && ($d['y'] === null || $d['y'] < $minYear)) continue;
        if ($match !== null && !isset($match[$doi])) continue;
        $base[$doi] = $d;
    }
    $sdg = $o['sdg'];
    $set = $sdg > 0
        ? array_filter($base, static fn ($d, $doi) => isset($sdgsOf[$doi][$sdg]), ARRAY_FILTER_USE_BOTH)
        : $base;

    // Urutan & halaman
    $key = match ($o['sort']) {
        'citations' => static fn ($d) => [$d['c'], $d['p']],
        'velocity'  => static fn ($d) => [$d['v'] ?? -1, $d['c']],
        'recent'    => static fn ($d) => [$d['y'] ?? 0, $d['p'], $d['c']],
        default     => static fn ($d) => [$d['p'], $d['c']],
    };
    $keys = array_map('strval', array_keys($set));
    usort($keys, static fn ($a, $b) => ($key($set[$b]) <=> $key($set[$a])) ?: strcmp($a, $b));
    $total = count($keys);
    $pages = max(1, (int) ceil($total / $o['limit']));
    $page  = min($o['page'], $pages);
    $slice = array_slice($keys, ($page - 1) * $o['limit'], $o['limit']);
    $rank  = array_flip($keys);

    // Distribusi kelas: hasil filter vs korpus
    $classes = [];
    $corpusN = max(1, count($docs));
    $setN    = max(1, count($set));
    $cc = array_count_values(array_column($docs, 'k'));
    $sc = array_count_values(array_column($set, 'k'));
    foreach (ATI_CLASSES as $k) {
        $classes[] = ['class' => $k, 'articles' => $sc[$k] ?? 0, 'share' => round(($sc[$k] ?? 0) / $setN * 100, 1),
                      'corpus_share' => round(($cc[$k] ?? 0) / $corpusN * 100, 1)];
    }

    // Per SDG (tanpa filter SDG)
    $bySdg = [];
    for ($n = 1; $n <= 17; $n++) {
        $g = array_filter($base, static fn ($d, $doi) => isset($sdgsOf[$doi][$n]), ARRAY_FILTER_USE_BOTH);
        $bySdg[] = ['sdg' => $n] + atiGroup($g);
    }

    // Per tahun (hasil filter)
    $years = [];
    foreach ($set as $d) {
        if ($d['y'] !== null) $years[$d['y']][] = $d;
    }
    ksort($years);
    $byYear = [];
    foreach ($years as $y => $g) {
        $byYear[] = ['year' => $y, 'partial' => $y === $now] + atiGroup($g);
    }

    // Per akreditasi jurnal (hasil filter)
    $sinta = [];
    $quart = [];
    foreach ($set as $d) {
        $j = $d['j'] !== null ? ($journals[$d['j']] ?? null) : null;
        $sinta[$j['sinta'] ?? 'none'][] = $d;
        $quart[$j['q'] ?? 'none'][] = $d;
    }
    $bySinta = [];
    foreach (['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'none'] as $g) {
        if (!empty($sinta[$g])) $bySinta[] = ['grade' => $g] + atiGroup($sinta[$g]);
    }
    $byQuartile = [];
    foreach (['Q1', 'Q2', 'Q3', 'Q4', 'none'] as $g) {
        if (!empty($quart[$g])) $byQuartile[] = ['grade' => $g] + atiGroup($quart[$g]);
    }

    return [
        'summary'      => atiSummary($set, count($docs)),
        'points'       => atiPoints($pdo, $set, $sdgsOf),
        'classes'      => $classes,
        'articles'     => atiArticles($pdo, $slice, $set, $sdgsOf, $journals, $cohortStats, $rank),
        'total'        => $total,
        'page'         => $page,
        'limit'        => $o['limit'],
        'total_pages'  => $pages,
        'corpus'       => count($docs),
        'by_sdg'       => $bySdg,
        'by_year'      => $byYear,
        'by_sinta'     => $bySinta,
        'by_quartile'  => $byQuartile,
        'filters'      => ['sdg' => $sdg, 'years' => $o['years'], 'q' => $o['q'], 'sort' => $o['sort'], 'min_year' => $minYear, 'now' => $now],
        // kompatibilitas (klien lama)
        'impact_by_sdg'   => array_map(static fn ($r) => ['sdg' => $r['sdg'], 'article_count' => $r['articles'], 'academic' => $r['impact']], $bySdg),
        'sinta_breakdown' => array_map(static fn ($r) => ['sinta' => $r['grade'], 'article_count' => $r['articles'], 'academic' => $r['impact']],
            array_values(array_filter($bySinta, static fn ($r) => $r['grade'] !== 'none'))),
    ];
}

function atiClass(float $p, int $c): string
{
    if ($c === 0) return 'uncited';
    if ($p >= 99) return 'top1';
    if ($p >= 90) return 'top10';
    if ($p >= 75) return 'top25';
    if ($p >= 50) return 'upper';
    return 'lower';
}

/** Kuantil dari daftar terurut naik (interpolasi linier). */
function atiQuantile(array $sorted, float $q): float
{
    $n = count($sorted);
    if ($n === 0) return 0.0;
    $pos = ($n - 1) * $q;
    $lo  = (int) floor($pos);
    $hi  = (int) ceil($pos);
    return round($sorted[$lo] + ($sorted[$hi] - $sorted[$lo]) * ($pos - $lo), 2);
}

/** Ringkasan satu kelompok artikel. */
function atiGroup(array $g): array
{
    $n = count($g);
    if ($n === 0) {
        return ['articles' => 0, 'citations' => 0, 'cpp' => null, 'median' => null, 'impact' => null, 'pp10' => null, 'cited' => null, 'velocity' => null];
    }
    $c = array_column($g, 'c');
    sort($c);
    $top10 = count(array_filter($g, static fn ($d) => $d['p'] >= 90));
    $cited = count(array_filter($c, static fn ($x) => $x > 0));
    $vel   = array_values(array_filter(array_column($g, 'v'), static fn ($x) => $x !== null));
    return [
        'articles'  => $n,
        'citations' => array_sum($c),
        'cpp'       => round(array_sum($c) / $n, 2),
        'median'    => atiQuantile($c, 0.5),
        'impact'    => round(array_sum(array_column($g, 'p')) / $n, 1),
        'pp10'      => round($top10 / $n * 100, 1),
        'cited'     => round($cited / $n * 100, 1),
        'velocity'  => $vel ? round(array_sum($vel) / count($vel), 2) : null,
    ];
}

function atiSummary(array $set, int $corpus): array
{
    $c = array_column($set, 'c');
    rsort($c);
    $n   = count($c);
    $sum = array_sum($c);
    $h = 0;
    foreach ($c as $i => $x) {
        if ($x >= $i + 1) $h = $i + 1; else break;
    }
    // Gini sitasi (0 = merata, mendekati 1 = terkumpul pada sedikit artikel)
    $gini = null;
    if ($n > 1 && $sum > 0) {
        $acc = 0.0;
        foreach (array_reverse($c) as $i => $x) $acc += (2 * ($i + 1) - $n - 1) * $x;
        $gini = round($acc / ($n * $sum), 3);
    }
    $topN  = (int) max(1, ceil($n * 0.1));
    $years = array_values(array_filter(array_column($set, 'y'), static fn ($y) => $y !== null));
    return atiGroup($set) + [
        'h_index'          => $h,
        'pp1'              => $n ? round(count(array_filter($set, static fn ($d) => $d['p'] >= 99)) / $n * 100, 1) : null,
        'gini'             => $gini,
        'top10_cite_share' => $sum > 0 ? round(array_sum(array_slice($c, 0, $topN)) / $sum * 100, 1) : null,
        'max'              => $c[0] ?? 0,
        'year_from'        => $years ? min($years) : null,
        'year_to'          => $years ? max($years) : null,
        'corpus'           => $corpus,
    ];
}

function atiArticles(PDO $pdo, array $slice, array $set, array $sdgsOf, array $journals, array $cohortStats, array $rank): array
{
    if ($slice === []) return [];
    $in = implode(',', array_fill(0, count($slice), '?'));
    $st = $pdo->prepare("SELECT doi, title FROM publications WHERE doi IN ($in)");
    $st->execute($slice);
    $titles = $st->fetchAll(PDO::FETCH_KEY_PAIR);

    $authors = [];
    $st = $pdo->prepare("SELECT doi, name FROM publication_authors WHERE doi IN ($in) ORDER BY doi, sequence");
    $st->execute($slice);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $a) {
        $name = trim((string) $a['name']);
        if ($name !== '' && count($authors[$a['doi']] ?? []) < 8) {
            $authors[$a['doi']][] = $name;
        }
    }

    $out = [];
    foreach ($slice as $doi) {
        $d  = $set[$doi];
        $cs = $cohortStats[$d['y'] ?? 0];
        $j  = $d['j'] !== null ? ($journals[$d['j']] ?? null) : null;
        $sdgs = array_keys($sdgsOf[$doi] ?? []);
        sort($sdgs);
        $above = $cs['n'] - $cs['less'][$d['c']] - $cs['eq'][$d['c']]; // artikel seangkatan dengan sitasi lebih banyak
        $out[] = [
            'rank'       => $rank[$doi] + 1,
            'doi'        => $doi,
            'title'      => (string) ($titles[$doi] ?? $doi),
            'authors'    => $authors[$doi] ?? [],
            'journal'    => $j['title'] ?? '',
            'sinta'      => $j['sinta'] ?? null,
            'quartile'   => $j['q'] ?? null,
            'year'       => $d['y'],
            'citations'  => $d['c'],
            'velocity'   => $d['v'],
            'impact'     => $d['p'],
            'class'      => $d['k'],
            'sdgs'       => $sdgs,
            'cohort'     => ['n' => $cs['n'], 'median' => $cs['median'], 'p90' => $cs['p90'], 'rank' => $above + 1,
                             'small' => $cs['n'] < ATI_SMALL_COHORT],
            // kompatibilitas (PlatformOverview.jsx)
            'total_impact'    => $d['p'],
            'academic_impact' => $d['p'],
        ];
    }
    return $out;
}

/** Titik peta dampak: semua artikel top 10%, sisanya diambil merata. */
function atiPoints(PDO $pdo, array $set, array $sdgsOf): array
{
    $pick = [];
    $rest = [];
    foreach ($set as $doi => $d) {
        if ($d['y'] === null) continue;
        if ($d['k'] === 'top1' || $d['k'] === 'top10') $pick[] = (string) $doi; else $rest[] = (string) $doi;
    }
    $room = max(0, ATI_POINTS - count($pick));
    if (count($rest) > $room) {
        $step = count($rest) / max(1, $room);
        $sample = [];
        for ($i = 0; $i < $room; $i++) $sample[] = $rest[(int) floor($i * $step)];
        $rest = $sample;
    }
    $all = array_slice(array_merge($pick, $rest), 0, ATI_POINTS);

    // Judul hanya untuk artikel berdampak tertinggi (tooltip)
    $top = $all;
    usort($top, static fn ($a, $b) => [$set[$b]['p'], $set[$b]['c']] <=> [$set[$a]['p'], $set[$a]['c']]);
    $top = array_slice($top, 0, 60);
    $titles = [];
    if ($top) {
        $st = $pdo->prepare('SELECT doi, title FROM publications WHERE doi IN (' . implode(',', array_fill(0, count($top), '?')) . ')');
        $st->execute($top);
        $titles = $st->fetchAll(PDO::FETCH_KEY_PAIR);
    }
    $out = [];
    foreach ($all as $doi) {
        $d = $set[$doi];
        $sdgs = array_keys($sdgsOf[$doi] ?? []);
        $p = ['y' => $d['y'], 'c' => $d['c'], 'p' => $d['p'], 'k' => $d['k'], 's' => $sdgs ? min($sdgs) : null];
        if (isset($titles[$doi])) {
            $p['doi'] = $doi;
            $p['t'] = (string) $titles[$doi];
        }
        $out[] = $p;
    }
    return $out;
}
