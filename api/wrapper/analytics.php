<?php
declare(strict_types=1);

/**
 * @file api/wrapper/analytics.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Data halaman /analytics (Dasbor Analitik platform).
 *
 * Endpoint:
 *   GET /api/analytics.php?years=5
 *     years  0 = semua tahun, N = N tahun terakhir termasuk tahun berjalan (default 5, maks. 30)
 *
 * Semua angka dihitung dari database Sciecola, tanpa data contoh:
 *   publications (tahun, sitasi, jurnal, jenis) → work_sdgs → publication_authors → researchers.
 * Satu DOI dihitung sekali. Peneliti = pemilik ORCID yang menulis ≥ 1 karya pada periode,
 * profil privat tidak dihitung (Ranking::researchers). Sitasi per karya hanya ditampilkan bila
 * ≥ Ranking::CPP_MIN karya. Tahun berjalan ditandai `partial`; pertumbuhan membandingkan dua
 * tahun penuh terakhir (tahun lalu vs dua tahun lalu), bukan tahun berjalan.
 *
 * Respons data:
 *   period        — rentang tahun, tahun berjalan, tahun pembanding pertumbuhan
 *   summary       — karya, sitasi, tersitasi, sitasi/karya, median, indeks-h korpus, karya ber-SDG,
 *                   peneliti, institusi, negara, jurnal (periode); total korpus
 *   growth        — karya, peneliti aktif, karya ber-SDG: tahun penuh terakhir vs sebelumnya
 *   yearly        — per tahun: karya, sitasi, tersitasi, karya ber-SDG, peneliti, peneliti baru, jurnal
 *   sdgs          — 17 SDG: karya, porsi, sitasi, sitasi/karya, % tersitasi, peneliti, seri tahunan
 *   pairs         — pasangan SDG yang paling sering muncul bersama dalam satu karya
 *   multi         — karya dengan ≥ 2 SDG, rata-rata SDG per karya ber-SDG
 *   citations     — sebaran sitasi per karya (kelompok 0, 1–4, 5–9, 10–24, 25–49, ≥ 50)
 *   doc_types     — jenis dokumen
 *   journals / researchers / institutions — 10 teratas pada periode
 *   completeness  — kelengkapan data seluruh korpus (tahun, jurnal, penulis ber-ORCID, SDG, abstrak, jenis)
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

use Sciecola\Researcher\Metrics;
use Sciecola\Researcher\Ranking;

/** Jumlah baris pada daftar teratas. */
const ANX_TOP = 10;
/** Jumlah pasangan SDG yang dikirim. */
const ANX_PAIRS = 12;
/** Kelompok sitasi per karya: [dari, sampai] (sampai null = ke atas). */
const ANX_CITE_BUCKETS = [[0, 0], [1, 4], [5, 9], [10, 24], [25, 49], [50, null]];

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    // Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
    // (/api/wrapper/analytics.php) tanpa melalui front controller.
    require_once ROOT_PATH . '/includes/autoload.php';

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        throw new RuntimeException('Database tidak dapat dihubungi', 503);
    }
    $years = isset($_GET['years']) ? max(0, min(30, (int) $_GET['years'])) : 5;

    echo json_encode([
        'status'    => 'success',
        'data'      => anxBuild($pdo, $years, (int) date('Y')),
        'timestamp' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (Throwable $e) {
    error_log('[analytics] ' . $e->getMessage());
    http_response_code(503);
    echo json_encode(['status' => 'error', 'message' => 'Data analitik belum dapat dimuat.']);
}

function anxBuild(PDO $pdo, int $years, int $now): array
{
    $from = $years > 0 ? $now - $years + 1 : null;

    // ── Karya ────────────────────────────────────────────────────────────
    $docs = []; // doi → [sitasi, tahun|null, journal_id|null, jenis]
    try {
        $rows = $pdo->query('SELECT doi, citation_count, publication_year, journal_id, type FROM publications')->fetchAll(PDO::FETCH_NUM);
    } catch (Throwable) { // basis data lama tanpa kolom type
        $rows = $pdo->query('SELECT doi, citation_count, publication_year, journal_id, NULL FROM publications')->fetchAll(PDO::FETCH_NUM);
    }
    foreach ($rows as [$doi, $c, $y, $j, $tp]) {
        $y = ($y !== null && (int) $y >= 1900 && (int) $y <= $now + 1) ? (int) $y : null;
        $docs[strtolower((string) $doi)] = [max(0, (int) $c), $y, $j !== null ? (int) $j : null, anxType($tp)];
    }
    $set = $from === null ? $docs : array_filter($docs, static fn ($d) => $d[1] !== null && $d[1] >= $from);

    $sdgOf = []; // doi → [sdg => true]
    try {
        foreach ($pdo->query('SELECT DISTINCT doi, sdg_number FROM work_sdgs')->fetchAll(PDO::FETCH_NUM) as [$doi, $n]) {
            $doi = strtolower((string) $doi);
            $n = (int) $n;
            if ($n >= 1 && $n <= 17 && isset($docs[$doi])) $sdgOf[$doi][$n] = true;
        }
    } catch (Throwable) {
    }

    $byDoi = []; // doi → [ORCID…]
    foreach ($pdo->query('SELECT DISTINCT orcid, doi FROM publication_authors WHERE orcid IS NOT NULL')->fetchAll(PDO::FETCH_NUM) as [$o, $doi]) {
        $doi = strtolower((string) $doi);
        if (isset($docs[$doi])) $byDoi[$doi][strtoupper((string) $o)] = true;
    }

    // ── Peneliti yang boleh ditampilkan (profil privat tidak dihitung) ─────
    $people = [];
    foreach (Ranking::researchers($pdo) as $r) $people[$r['orcid']] = $r;

    $firstYear = []; // ORCID → tahun karya pertama di seluruh korpus
    foreach ($byDoi as $doi => $os) {
        $y = $docs[$doi][1];
        if ($y === null) continue;
        foreach (array_keys($os) as $o) {
            if (isset($people[$o]) && (!isset($firstYear[$o]) || $y < $firstYear[$o])) $firstYear[$o] = $y;
        }
    }

    // ── Satu lintasan atas karya pada periode ─────────────────────────────
    $cites = [];
    $citations = 0;
    $cited = 0;
    $sdgWorks = 0;
    $multi = 0;
    $sdgLinks = 0;
    $active = [];     // ORCID → [doi => true]
    $journals = [];   // journal_id → [karya, sitasi, karya ber-SDG]
    $types = [];
    $yr = [];         // tahun → agregat
    $sdg = [];        // sdg → agregat
    $pairs = [];
    $buckets = array_fill(0, count(ANX_CITE_BUCKETS), 0);
    foreach ($set as $doi => [$c, $y, $j, $tp]) {
        $cites[] = $c;
        $citations += $c;
        if ($c > 0) $cited++;
        foreach (ANX_CITE_BUCKETS as $i => [$lo, $hi]) {
            if ($c >= $lo && ($hi === null || $c <= $hi)) { $buckets[$i]++; break; }
        }
        $types[$tp] = ($types[$tp] ?? 0) + 1;
        $s = array_keys($sdgOf[$doi] ?? []);
        sort($s);
        if ($s) {
            $sdgWorks++;
            $sdgLinks += count($s);
            if (count($s) > 1) $multi++;
        }
        $authors = array_values(array_filter(array_keys($byDoi[$doi] ?? []), static fn ($o) => isset($people[$o])));
        foreach ($authors as $o) $active[$o][$doi] = true;
        if ($j !== null) {
            $journals[$j] ??= [0, 0, 0];
            $journals[$j][0]++;
            $journals[$j][1] += $c;
            if ($s) $journals[$j][2]++;
        }
        if ($y !== null) {
            $yr[$y] ??= ['works' => 0, 'citations' => 0, 'cited' => 0, 'sdg_works' => 0, 'r' => [], 'j' => []];
            $yr[$y]['works']++;
            $yr[$y]['citations'] += $c;
            if ($c > 0) $yr[$y]['cited']++;
            if ($s) $yr[$y]['sdg_works']++;
            foreach ($authors as $o) $yr[$y]['r'][$o] = true;
            if ($j !== null) $yr[$y]['j'][$j] = true;
        }
        foreach ($s as $n) {
            $sdg[$n] ??= ['works' => 0, 'citations' => 0, 'cited' => 0, 'r' => [], 'y' => []];
            $sdg[$n]['works']++;
            $sdg[$n]['citations'] += $c;
            if ($c > 0) $sdg[$n]['cited']++;
            foreach ($authors as $o) $sdg[$n]['r'][$o] = true;
            if ($y !== null) $sdg[$n]['y'][$y] = ($sdg[$n]['y'][$y] ?? 0) + 1;
        }
        for ($a = 0, $m = count($s); $a < $m; $a++) {
            for ($b = $a + 1; $b < $m; $b++) {
                $k = $s[$a] . '-' . $s[$b];
                $pairs[$k] = ($pairs[$k] ?? 0) + 1;
            }
        }
    }
    $works = count($set);
    $pct = static fn (int $a, int $b): ?float => $b > 0 ? round($a / $b * 100, 1) : null;
    $cpp = static fn (int $c, int $n): ?float => $n >= Ranking::CPP_MIN ? round($c / $n, 2) : null;

    // ── Rentang tahun ─────────────────────────────────────────────────────
    $yearsSeen = array_keys($yr);
    $lo = $from ?? ($yearsSeen ? min($yearsSeen) : null);
    $hi = $yearsSeen ? max(max($yearsSeen), $from !== null ? $now : 0) : ($from !== null ? $now : null);
    $axis = ($lo !== null && $hi !== null) ? range($lo, $hi) : [];
    $last = in_array($now - 1, $axis, true) && in_array($now - 2, $axis, true) ? $now - 1 : null;

    $yearly = array_map(static function (int $y) use ($yr, $firstYear, $now) {
        $v = $yr[$y] ?? ['works' => 0, 'citations' => 0, 'cited' => 0, 'sdg_works' => 0, 'r' => [], 'j' => []];
        $new = 0;
        foreach (array_keys($v['r']) as $o) if (($firstYear[$o] ?? null) === $y) $new++;
        return [
            'year'            => $y,
            'works'           => $v['works'],
            'citations'       => $v['citations'],
            'cited'           => $v['cited'],
            'sdg_works'       => $v['sdg_works'],
            'researchers'     => count($v['r']),
            'new_researchers' => $new,
            'journals'        => count($v['j']),
            'partial'         => $y >= $now,
        ];
    }, $axis);
    $yv = array_column($yearly, null, 'year');
    $grow = static function (string $k) use ($yv, $last): ?array {
        if ($last === null) return null;
        $cur = (int) $yv[$last][$k];
        $prev = (int) $yv[$last - 1][$k];
        return ['current' => $cur, 'previous' => $prev, 'pct' => $prev > 0 ? round(($cur - $prev) / $prev * 100, 1) : null];
    };

    // ── SDG ───────────────────────────────────────────────────────────────
    $sdgs = [];
    for ($n = 1; $n <= 17; $n++) {
        $v = $sdg[$n] ?? ['works' => 0, 'citations' => 0, 'cited' => 0, 'r' => [], 'y' => []];
        $cur = $last !== null ? ($v['y'][$last] ?? 0) : null;
        $prev = $last !== null ? ($v['y'][$last - 1] ?? 0) : null;
        $sdgs[] = [
            'sdg'          => $n,
            'works'        => $v['works'],
            'share'        => $pct($v['works'], $works),
            'share_mapped' => $pct($v['works'], $sdgWorks),
            'citations'    => $v['citations'],
            'cpp'          => $cpp($v['citations'], $v['works']),
            'cited_share'  => $pct($v['cited'], $v['works']),
            'researchers'  => count($v['r']),
            'series'       => array_map(static fn ($y) => $v['y'][$y] ?? 0, $axis),
            'growth'       => $last !== null ? ['current' => $cur, 'previous' => $prev, 'pct' => $prev > 0 ? round(($cur - $prev) / $prev * 100, 1) : null] : null,
        ];
    }

    arsort($pairs);
    $pairRows = [];
    foreach (array_slice($pairs, 0, ANX_PAIRS, true) as $k => $c) {
        [$a, $b] = array_map('intval', explode('-', (string) $k));
        $pairRows[] = ['a' => $a, 'b' => $b, 'works' => $c, 'share' => $pct($c, $sdgWorks)];
    }

    // ── Jurnal ────────────────────────────────────────────────────────────
    $jMeta = [];
    if ($journals) {
        foreach ($pdo->query('SELECT id, title, issn, e_issn, quartile, sinta_grade, cite_score FROM journals')->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $jMeta[(int) $r['id']] = $r;
        }
    }
    uasort($journals, static fn ($a, $b) => [$b[0], $b[1]] <=> [$a[0], $a[1]]);
    $journalRows = [];
    foreach ($journals as $id => [$n, $c, $s]) {
        $m = $jMeta[$id] ?? null;
        if (!$m || trim((string) $m['title']) === '') continue;
        $journalRows[] = [
            'name'      => (string) $m['title'],
            'issn'      => ($m['issn'] ?: $m['e_issn']) ?: null,
            'works'     => $n,
            'citations' => $c,
            'cpp'       => $cpp($c, $n),
            'sdg_share' => $pct($s, $n),
            'quartile'  => $m['quartile'] !== null && (int) $m['quartile'] >= 1 ? (int) $m['quartile'] : null,
            'sinta'     => $m['sinta_grade'] ?: null,
            'citescore' => $m['cite_score'] !== null ? round((float) $m['cite_score'], 2) : null,
        ];
        if (count($journalRows) >= ANX_TOP) break;
    }

    // ── Peneliti & institusi aktif pada periode ─────────────────────────────
    $researcherRows = [];
    $inst = [];
    $countries = [];
    foreach ($active as $o => $ds) {
        $p = $people[$o];
        $c = 0;
        foreach (array_keys($ds) as $d) $c += $docs[$d][0];
        $researcherRows[] = [
            'orcid'       => $o,
            'id'          => $p['id'] ?? null,
            'name'        => $p['name'] ?? null,
            'verified'    => (bool) ($p['verified'] ?? false),
            'institution' => $p['institution'] ?? null,
            'country'     => $p['country'] ?? null,
            'works'       => count($ds),
            'citations'   => $c,
            'h_index'     => $p['hIndex'] ?? null,
            'wizdam'      => isset($p['wizdam']['score']) ? round((float) $p['wizdam']['score'], 2) : null,
        ];
        if (!empty($p['country'])) $countries[$p['country']] = true;
        $iname = trim((string) ($p['institution']['name'] ?? ''));
        if ($iname !== '') {
            $k = mb_strtolower($iname);
            $inst[$k] ??= ['name' => $iname, 'code' => $p['institution']['code'] ?? null, 'country' => $p['country'] ?? null, 'r' => 0, 'd' => []];
            $inst[$k]['r']++;
            $inst[$k]['d'] += $ds;
        }
    }
    usort($researcherRows, static fn ($a, $b) => [$b['citations'], $b['works']] <=> [$a['citations'], $a['works']]);
    $instRows = array_map(static function ($i) use ($docs, $cpp) {
        $c = 0;
        foreach (array_keys($i['d']) as $d) $c += $docs[$d][0];
        return ['name' => $i['name'], 'code' => $i['code'], 'country' => $i['country'], 'researchers' => $i['r'],
            'works' => count($i['d']), 'citations' => $c, 'cpp' => $cpp($c, count($i['d']))];
    }, array_values($inst));
    usort($instRows, static fn ($a, $b) => [$b['researchers'], $b['works']] <=> [$a['researchers'], $a['works']]);

    arsort($types);
    $typeRows = [];
    foreach ($types as $tp => $n) $typeRows[] = ['type' => (string) $tp, 'works' => $n, 'share' => $pct($n, $works)];

    // ── Kelengkapan data seluruh korpus ───────────────────────────────────
    $corpus = count($docs);
    $withYear = 0;
    $withJournal = 0;
    $withType = 0;
    foreach ($docs as [, $y, $j, $tp]) {
        if ($y !== null) $withYear++;
        if ($j !== null) $withJournal++;
        if ($tp !== 'unknown') $withType++;
    }
    $withOrcid = count(array_filter($byDoi));
    $abstracts = null;
    try {
        $abstracts = (int) $pdo->query("SELECT COUNT(*) FROM publications WHERE abstract IS NOT NULL AND abstract <> ''")->fetchColumn();
    } catch (Throwable) {
    }
    $complete = [
        ['key' => 'year',     'works' => $withYear],
        ['key' => 'journal',  'works' => $withJournal],
        ['key' => 'orcid',    'works' => $withOrcid],
        ['key' => 'sdg',      'works' => count($sdgOf)],
        ['key' => 'abstract', 'works' => $abstracts],
        ['key' => 'type',     'works' => $withType],
    ];
    $complete = array_values(array_filter(array_map(static fn ($r) => $r['works'] === null ? null : $r + ['share' => $pct($r['works'], $corpus)], $complete)));

    sort($cites);
    return [
        'period' => [
            'years'        => $years,
            'from'         => $lo,
            'to'           => $hi,
            'current_year' => $now,
            'partial'      => $hi !== null && $hi >= $now,
            'growth_year'  => $last,
            'undated'      => $from === null ? count(array_filter($set, static fn ($d) => $d[1] === null)) : 0,
        ],
        'summary' => [
            'works'        => $works,
            'corpus'       => $corpus,
            'citations'    => $citations,
            'cited'        => $cited,
            'cited_share'  => $pct($cited, $works),
            'cpp'          => $cpp($citations, $works),
            'median'       => $works ? Ranking::median($cites) : null,
            'h_index'      => $works ? Metrics::hIndex($cites) : null,
            'sdg_works'    => $sdgWorks,
            'sdg_share'    => $pct($sdgWorks, $works),
            'researchers'  => count($active),
            'institutions' => count($inst),
            'countries'    => count($countries),
            'journals'     => count($journals),
        ],
        'growth' => $last === null ? null : [
            'year'        => $last,
            'previous'    => $last - 1,
            'works'       => $grow('works'),
            'researchers' => $grow('researchers'),
            'sdg_works'   => $grow('sdg_works'),
        ],
        'yearly'       => $yearly,
        'sdgs'         => $sdgs,
        'pairs'        => $pairRows,
        'multi'        => ['works' => $multi, 'share' => $pct($multi, $sdgWorks), 'avg' => $sdgWorks ? round($sdgLinks / $sdgWorks, 2) : null],
        'citations'    => array_map(static fn ($b, $n) => ['from' => $b[0], 'to' => $b[1], 'works' => $n, 'share' => $pct($n, $works)], ANX_CITE_BUCKETS, $buckets),
        'doc_types'    => $typeRows,
        'journals'     => $journalRows,
        'researchers'  => array_slice($researcherRows, 0, ANX_TOP),
        'institutions' => array_slice($instRows, 0, ANX_TOP),
        'completeness' => $complete,
    ];
}

/** Jenis dokumen Crossref/OpenAlex dinormalkan: huruf kecil, pemisah "-"; kosong = unknown. */
function anxType($t): string
{
    $t = strtolower(trim((string) $t));
    if ($t === '') return 'unknown';
    $t = preg_replace('/[\s_]+/', '-', $t) ?? $t;
    return match ($t) {
        'article', 'journal-article' => 'journal-article',
        'proceedings-article', 'conference-paper', 'conference' => 'conference-paper',
        'review', 'review-article' => 'review',
        'book-chapter', 'chapter' => 'book-chapter',
        'posted-content', 'preprint' => 'preprint',
        default => $t,
    };
}
