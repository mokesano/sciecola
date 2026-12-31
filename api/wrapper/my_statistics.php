<?php
declare(strict_types=1);

/**
 * @file api/wrapper/my_statistics.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief My Statistics API — data halaman /dashboard/my-statistics.
 *
 * Endpoints:
 *   GET /api/my_statistics.php?orcid=...                ringkasan, profil SDG, negara pembaca,
 *                                                       sumber sitasi, artikel teratas
 *   GET /api/my_statistics.php?orcid=...&part=trends&range=1|6|12|all
 *                                                       tren kunjungan profil (ringan; tanpa
 *                                                       membangun profil, dipanggil ulang saat
 *                                                       rentang diganti)
 *
 * Semua angka berasal dari data nyata:
 * - Kunjungan profil/artikel: user_activity_log (activity_type 'viewed'; kategori 'researcher'
 *   dengan target ORCID, kategori 'article' dengan target DOI), hanya pengguna lain yang login
 *   (pengunjung anonim tidak tercatat; kunjungan ke profil sendiri tidak dihitung).
 * - Negara pembaca: negara (researchers.country) para pengunjung tersebut.
 * - Publikasi, sitasi, SDG: ResearcherProfileService (database dulu, lalu mesin SDG).
 * - Sumber sitasi: publications.citation_sources — jumlah sitasi per sumber dari perayap kutipan
 *   Sangia APIs (OpenAlex, OpenCitations, Crossref, PubMed, Semantic Scholar), dijumlahkan untuk
 *   semua karya peneliti. Bukan Scopus: label "Scopus (Sangia)" dulu hanya menandai bahwa
 *   Sangia Wizdam Score dihitung oleh sangia-apis.
 * - Sitasi per bulan belum dilacak di mana pun → tidak dikirim (dulu angka acak).
 * Data yang belum ada dikirim sebagai array kosong; frontend menampilkan empty state.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Auth-Token');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

function ms_fail(int $code, string $message): void
{
    http_response_code($code);
    echo json_encode(['status' => 'error', 'message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

$orcid = strtoupper(trim((string) ($_GET['orcid'] ?? '')));
if ($orcid === '' || !preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $orcid)) {
    ms_fail(400, 'Parameter orcid valid diperlukan');
}
$part = (string) ($_GET['part'] ?? 'main');

/**
 * Tren kunjungan profil per hari (range=1 → 30 hari terakhir) atau per bulan (6, 12, all).
 * 'all' dimulai dari bulan kunjungan pertama (paling sedikit 12, paling banyak 60 bulan).
 * Dikelompokkan di PHP agar sama di MySQL & PostgreSQL. Bucket tanpa kunjungan bernilai 0;
 * `total` = jumlah kunjungan dalam rentang (0 → frontend menampilkan empty state).
 */
function ms_trends(PDO $pdo, string $orcid, string $range): array
{
    $now = new DateTimeImmutable('now');
    $all = static function (string $since) use ($pdo, $orcid): array {
        $st = $pdo->prepare(
            "SELECT created_at FROM user_activity_log
              WHERE activity_type = 'viewed' AND category = 'researcher'
                AND UPPER(target_id) = ? AND UPPER(orcid) <> ? AND created_at >= ?"
        );
        $st->execute([$orcid, $orcid, $since]);
        return $st->fetchAll(PDO::FETCH_COLUMN);
    };

    if ($range === '1') {
        $start = $now->setTime(0, 0)->modify('-29 days');
        $buckets = [];
        for ($d = $start; $d <= $now; $d = $d->modify('+1 day')) $buckets[$d->format('Y-m-d')] = 0;
        foreach ($all($start->format('Y-m-d H:i:s')) as $ts) {
            $k = substr((string) $ts, 0, 10);
            if (isset($buckets[$k])) $buckets[$k]++;
        }
        $unit = 'day';
    } else {
        if ($range === 'all') {
            $st = $pdo->prepare(
                "SELECT MIN(created_at) FROM user_activity_log
                  WHERE activity_type = 'viewed' AND category = 'researcher'
                    AND UPPER(target_id) = ? AND UPPER(orcid) <> ?"
            );
            $st->execute([$orcid, $orcid]);
            $first = $st->fetchColumn();
            $months = 12;
            if ($first) {
                $f = new DateTimeImmutable(substr((string) $first, 0, 7) . '-01');
                $months = (int) (($now->format('Y') - $f->format('Y')) * 12 + $now->format('n') - $f->format('n')) + 1;
            }
            $months = max(12, min(60, $months));
        } else {
            $months = $range === '6' ? 6 : 12;
        }
        $start = $now->modify('first day of this month')->setTime(0, 0)->modify('-' . ($months - 1) . ' months');
        $buckets = [];
        for ($i = 0, $m = $start; $i < $months; $i++, $m = $m->modify('+1 month')) $buckets[$m->format('Y-m')] = 0;
        foreach ($all($start->format('Y-m-d H:i:s')) as $ts) {
            $k = substr((string) $ts, 0, 7);
            if (isset($buckets[$k])) $buckets[$k]++;
        }
        $unit = 'month';
    }
    $series = [];
    foreach ($buckets as $period => $views) $series[] = ['period' => $period, 'views' => $views];
    return ['unit' => $unit, 'total' => array_sum($buckets), 'series' => $series];
}

try {
    $pdo = \Sciecola\Database\Db::pdo();
} catch (Throwable $e) {
    error_log('[my_statistics] db: ' . $e->getMessage());
    ms_fail(503, 'Basis data belum dapat dijangkau.');
}

// ── Bagian ringan: tren kunjungan saja ──────────────────────────────────────
if ($part === 'trends') {
    $range = (string) ($_GET['range'] ?? '12');
    if (!in_array($range, ['1', '6', '12', 'all'], true)) $range = '12';
    try {
        $trends = ms_trends($pdo, $orcid, $range);
    } catch (Throwable $e) {
        error_log('[my_statistics] trends: ' . $e->getMessage());
        ms_fail(500, 'Gagal memuat tren kunjungan.');
    }
    echo json_encode(['status' => 'success', 'orcid' => $orcid, 'range' => $range] + ['impactTrends' => $trends],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ── Profil lewat ResearcherProfileService (database dulu, lalu mesin SDG) ──
@set_time_limit(90);
ob_start();
try {
    $profileData = \Sciecola\Sdg\ResearcherProfileService::build($orcid);
    ob_end_clean();
} catch (Throwable $e) {
    ob_end_clean();
    error_log('[my_statistics] profile: ' . $e->getMessage());
    ms_fail(502, 'Gagal mengambil data profil peneliti.');
}
$profile = $profileData['profile'] ?? [];
$works   = is_array($profileData['works'] ?? null) ? $profileData['works'] : [];

// ── Kunjungan profil (sepanjang waktu) & negara pengunjung ──────────────────
$profileViews = 0;
$countryViews = [];
try {
    $st = $pdo->prepare(
        "SELECT COUNT(*) FROM user_activity_log
          WHERE activity_type = 'viewed' AND category = 'researcher' AND UPPER(target_id) = ? AND UPPER(orcid) <> ?"
    );
    $st->execute([$orcid, $orcid]);
    $profileViews = (int) $st->fetchColumn();
} catch (Throwable $e) {
    error_log('[my_statistics] views: ' . $e->getMessage());
}

// ── Kunjungan artikel milik peneliti (DOI dari daftar karya) ────────────────
$dois = [];
foreach ($works as $w) {
    $d = strtolower(trim((string) ($w['doi'] ?? '')));
    if ($d !== '') $dois[$d] = true;
}
$articleViews = [];
try {
    // Pengunjung profil + pengunjung artikel → negara pembaca.
    $viewers = [];
    $st = $pdo->prepare(
        "SELECT orcid FROM user_activity_log
          WHERE activity_type = 'viewed' AND category = 'researcher' AND UPPER(target_id) = ? AND UPPER(orcid) <> ?"
    );
    $st->execute([$orcid, $orcid]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $v) $viewers[] = strtoupper((string) $v);

    if ($dois) {
        foreach (array_chunk(array_keys($dois), 400) as $chunk) {
            $in = implode(',', array_fill(0, count($chunk), '?'));
            $st = $pdo->prepare(
                "SELECT LOWER(target_id) AS doi, orcid FROM user_activity_log
                  WHERE activity_type = 'viewed' AND category = 'article'
                    AND LOWER(target_id) IN ($in) AND UPPER(orcid) <> ?"
            );
            $st->execute([...$chunk, $orcid]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $articleViews[$r['doi']] = ($articleViews[$r['doi']] ?? 0) + 1;
                $viewers[] = strtoupper((string) $r['orcid']);
            }
        }
    }

    if ($viewers) {
        $uniq = array_values(array_unique($viewers));
        $countryOf = [];
        foreach (array_chunk($uniq, 400) as $chunk) {
            $in = implode(',', array_fill(0, count($chunk), '?'));
            $st = $pdo->prepare("SELECT UPPER(orcid) AS o, country FROM researchers WHERE UPPER(orcid) IN ($in)");
            $st->execute($chunk);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $c = strtoupper(trim((string) ($r['country'] ?? '')));
                if ($c !== '') $countryOf[$r['o']] = $c;
            }
        }
        foreach ($viewers as $v) {
            if (isset($countryOf[$v])) $countryViews[$countryOf[$v]] = ($countryViews[$countryOf[$v]] ?? 0) + 1;
        }
    }
} catch (Throwable $e) {
    error_log('[my_statistics] readers: ' . $e->getMessage());
}
arsort($countryViews);
$demographics = [];
foreach (array_slice($countryViews, 0, 5, true) as $c => $n) {
    // Kode negara (ISO alpha-2) dikirim apa adanya; nama lengkap ditampilkan di frontend.
    $demographics[] = ['country' => (string) $c, 'views' => $n];
}

// ── Profil SDG (sdgFocus sudah urut terbanyak dari ResearcherProfileService) ─
// Dulu diurutkan ulang dengan arsort() pada array objek — urutannya jadi menurut nomor SDG.
$sdgRadar = [];
foreach (array_slice(array_values($profile['sdgFocus'] ?? []), 0, 8) as $s) {
    $sdgRadar[] = [
        'sdg'      => (int) $s['sdg'],
        'subject'  => 'SDG ' . (int) $s['sdg'],
        'name'     => $s['name'] ?? 'SDG ' . (int) $s['sdg'],
        'value'    => (int) ($s['percentage'] ?? 0),
        'articles' => (int) ($s['count'] ?? 0),
        'fullMark' => 100,
    ];
}

// ── Sumber sitasi: jumlah per sumber (publications.citation_sources) untuk semua karya ──
// Satu sitasi bisa tercatat di beberapa sumber, jadi batang tidak dijumlahkan; total sitasi
// profil memakai jumlah terbesar per karya (CitationStore::updatePublication).
$SOURCE_LABELS = [
    'openalex' => 'OpenAlex', 'opencitations' => 'OpenCitations', 'crossref' => 'Crossref',
    'pubmed' => 'PubMed', 'semantic_scholar' => 'Semantic Scholar',
];
$perSource = array_fill_keys(array_keys($SOURCE_LABELS), 0);
$checked = 0; // karya yang sudah diperiksa perayap kutipan (citation_sources terisi)
try {
    foreach (array_chunk(array_keys($dois), 400) as $chunk) {
        $in = implode(',', array_fill(0, count($chunk), '?'));
        $st = $pdo->prepare("SELECT citation_sources FROM publications WHERE LOWER(doi) IN ($in) AND citation_sources IS NOT NULL");
        $st->execute($chunk);
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $json) {
            $counts = json_decode((string) $json, true);
            if (!is_array($counts)) continue;
            $checked++;
            foreach ($counts as $src => $n) {
                $src = strtolower((string) $src);
                if (isset($perSource[$src])) $perSource[$src] += max(0, (int) $n);
            }
        }
    }
} catch (Throwable $e) {
    // Kolom citation_sources dibuat CitationSchema saat perayap pertama kali berjalan.
    error_log('[my_statistics] citation sources: ' . $e->getMessage());
}
$sources = [];
if ($checked > 0) {
    foreach ($SOURCE_LABELS as $key => $label) {
        $sources[] = ['key' => $key, 'source' => $label, 'count' => $perSource[$key]];
    }
}

// ── Artikel teratas: sitasi terbanyak, lalu kunjungan, lalu tahun terbaru ────
$top = [];
foreach ($works as $w) {
    $title = trim((string) ($w['title'] ?? ''));
    if ($title === '') continue;
    $doi = strtolower(trim((string) ($w['doi'] ?? '')));
    $top[] = [
        'doi'       => $doi ?: null,
        'title'     => $title,
        'year'      => isset($w['year']) ? (int) $w['year'] : null,
        'citations' => (int) ($w['cited_by_count'] ?? $w['citations'] ?? 0),
        'views'     => $doi !== '' ? ($articleViews[$doi] ?? 0) : 0,
    ];
}
usort($top, static fn ($a, $b) => [$b['citations'], $b['views'], $b['year'] ?? 0] <=> [$a['citations'], $a['views'], $a['year'] ?? 0]);
$top = array_slice($top, 0, 5);

echo json_encode([
    'status'  => 'success',
    'orcid'   => $orcid,
    'summary' => [
        'publications' => (int) ($profile['publications'] ?? 0),
        'citations'    => (int) ($profile['citations'] ?? 0),
        'hIndex'       => (int) ($profile['hIndex'] ?? 0),
        'i10Index'     => (int) ($profile['i10Index'] ?? 0),
        'views'        => $profileViews,
        'sdgsInvolved' => (int) ($profile['sdgsInvolved'] ?? 0),
    ],
    'sdgRadar'        => $sdgRadar,
    'demographics'    => $demographics,
    'citationSources' => $sources,
    'citationSourcesChecked' => $checked, // jumlah karya yang sudah diperiksa sumber sitasinya
    'topArticles'     => $top,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
