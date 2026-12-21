<?php
declare(strict_types=1);

/**
 * @file api/wrapper/research_matching.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Research Matching API.
 *
 * Endpoints:
 * GET  /api/research_matching.php?action=stats   ringkasan kumpulan peneliti yang bisa dicocokkan
 * POST /api/research_matching.php                hitung kecocokan
 *      { keywords, sdgGoals[], institution, location, level: leading|established|emerging }
 *
 * Skor kecocokan = irisan SDG dari karya peneliti (70%) + kecocokan kata kunci keahlian (30%);
 * bila hanya satu kriteria diisi, kriteria itu berbobot 100%. Tidak ada data contoh: bila
 * database tidak terjangkau, endpoint menjawab 503 agar halaman menampilkan galat, bukan
 * "tidak ada hasil".
 */

use Sciecola\Database\Db;

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: no-store');

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
// Muat autoloader Sciecola\ sendiri agar berkas ini tetap jalan saat dipanggil langsung
// (/api/wrapper/research_matching.php) tanpa melalui front controller.
require_once ROOT_PATH . '/includes/autoload.php';

/** Rentang h-index per tingkat keahlian (sama dengan label di halaman). */
const RM_LEVELS = ['leading' => [41, PHP_INT_MAX], 'established' => [20, 40], 'emerging' => [0, 19]];
const RM_LIMIT  = 20;

function rm_out(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function rm_fail(string $code, string $message, int $http): void
{
    rm_out(['status' => 'error', 'code' => $code, 'message' => $message], $http);
}

function rm_pdo(): PDO
{
    $pdo = Db::pdo();
    if (!$pdo) rm_fail('UNAVAILABLE', 'Basis data belum dapat dijangkau.', 503);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    return $pdo;
}

/** Satu angka ringkasan; null bila kuerinya gagal (tabel belum ada, dll.). */
function rm_scalar(PDO $pdo, string $sql): ?int
{
    try {
        $v = $pdo->query($sql)->fetchColumn();
        return $v === false || $v === null ? 0 : (int) $v;
    } catch (\Throwable $e) {
        error_log('[research_matching] stats: ' . $e->getMessage());
        return null;
    }
}

function rm_stats(): array
{
    $pdo = rm_pdo();
    $notBusy = "(r.collaboration_status IS NULL OR r.collaboration_status <> 'busy')";
    $data = [
        'researchers'  => rm_scalar($pdo, "SELECT COUNT(*) FROM researchers r WHERE {$notBusy}"),
        'open'         => rm_scalar($pdo, "SELECT COUNT(*) FROM researchers r WHERE r.collaboration_status = 'open'"),
        'with_sdg'     => rm_scalar($pdo, "SELECT COUNT(DISTINCT r.orcid) FROM researchers r
                                             JOIN publication_authors pa ON pa.orcid = r.orcid
                                             JOIN work_sdgs ws ON ws.doi = pa.doi WHERE {$notBusy}"),
        'sdgs_covered' => rm_scalar($pdo, "SELECT COUNT(DISTINCT ws.sdg_number) FROM researchers r
                                             JOIN publication_authors pa ON pa.orcid = r.orcid
                                             JOIN work_sdgs ws ON ws.doi = pa.doi WHERE {$notBusy}"),
        'institutions' => rm_scalar($pdo, "SELECT COUNT(DISTINCT r.institution_id) FROM researchers r
                                             WHERE r.institution_id IS NOT NULL AND {$notBusy}"),
    ];
    if (count(array_filter($data, static fn ($v) => $v !== null)) === 0) {
        rm_fail('UNAVAILABLE', 'Ringkasan peneliti belum tersedia.', 503);
    }
    return ['status' => 'success', 'data' => $data, 'limit' => RM_LIMIT, 'timestamp' => date('c')];
}

/**
 * Cocokkan filter institusi dengan nama lengkap atau singkatannya, sehingga "UMRAH" menemukan
 * "Universitas Maritim Raja Ali Haji" dan "IPB" menemukan "IPB University".
 */
function rm_institution_matches(string $name, string $needle): bool
{
    $name = mb_strtolower($name);
    if ($name === '') return false;
    if (str_contains($name, $needle)) return true;
    $words = preg_split('/[^\p{L}\p{N}]+/u', $name, -1, PREG_SPLIT_NO_EMPTY) ?: [];
    $initials = implode('', array_map(static fn ($w) => mb_substr($w, 0, 1), $words));
    return mb_strlen($needle) >= 2 && str_contains($initials, str_replace([' ', '.'], '', $needle));
}

function rm_match(): array
{
    $input = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($input)) $input = [];

    $wantSdgs = array_values(array_unique(array_filter(
        array_map('intval', (array) ($input['sdgGoals'] ?? $input['sdgs'] ?? [])),
        static fn ($n) => $n >= 1 && $n <= 17
    )));
    $keywords = array_values(array_unique(array_filter(
        preg_split('/[\s,;]+/', mb_strtolower(trim(mb_substr(
            (string) ($input['keywords'] ?? '') . ' ' . (string) ($input['expertise'] ?? ''), 0, 300)))) ?: [],
        static fn ($w) => mb_strlen($w) >= 3
    )));
    $location    = mb_strtolower(trim(mb_substr((string) ($input['location'] ?? ''), 0, 120)));
    $institution = mb_strtolower(trim(mb_substr((string) ($input['institution'] ?? ''), 0, 160)));
    $level       = (string) ($input['level'] ?? '');
    $range       = RM_LEVELS[$level] ?? null;

    // Tanpa kriteria tidak ada dasar untuk memberi skor.
    if (!$wantSdgs && !$keywords) {
        rm_fail('NO_CRITERIA', 'Isi kata kunci (min. 3 huruf) atau pilih minimal satu SDG.', 422);
    }

    $pdo = rm_pdo();

    // Kandidat: peneliti + SDG nyata dari karya mereka (work_sdgs) + jumlah publikasi & kolaborator.
    $rows = $pdo->query("
        SELECT r.orcid, r.name, r.h_index, r.country, r.collaboration_status, r.profile_photo_url,
               i.name AS institution,
               (SELECT GROUP_CONCAT(DISTINCT ws.sdg_number)
                  FROM publication_authors pa JOIN work_sdgs ws ON ws.doi = pa.doi
                 WHERE pa.orcid = r.orcid) AS sdgs,
               (SELECT GROUP_CONCAT(DISTINCT re.field_name) FROM researcher_expertise re WHERE re.orcid = r.orcid) AS expertise,
               (SELECT COUNT(DISTINCT pa.doi) FROM publication_authors pa WHERE pa.orcid = r.orcid) AS pub_count,
               (SELECT COUNT(DISTINCT co.name) FROM publication_authors pa
                  JOIN publication_authors co ON co.doi = pa.doi AND (co.orcid IS NULL OR co.orcid <> r.orcid)
                 WHERE pa.orcid = r.orcid) AS collab_count
        FROM researchers r
        LEFT JOIN institutions i ON i.id = r.institution_id
        WHERE r.collaboration_status IS NULL OR r.collaboration_status <> 'busy'
    ")->fetchAll(PDO::FETCH_ASSOC);

    $candidates = count($rows);
    $matches = [];
    foreach ($rows as $r) {
        if (empty($r['orcid'])) continue; // tanpa ORCID tidak ada profil yang bisa dibuka
        $h = (int) ($r['h_index'] ?? 0);
        if ($range && ($h < $range[0] || $h > $range[1])) continue;
        if ($location !== '' && !str_contains(mb_strtolower((string) $r['country']), $location)) continue;
        if ($institution !== '' && !rm_institution_matches((string) $r['institution'], $institution)) continue;

        $sdgs = array_values(array_unique(array_filter(array_map('intval', explode(',', (string) ($r['sdgs'] ?? ''))),
            static fn ($n) => $n >= 1 && $n <= 17)));
        sort($sdgs);
        $expertise = array_values(array_filter(array_map('trim', explode(',', (string) ($r['expertise'] ?? '')))));
        $haystack  = mb_strtolower(implode(' ', $expertise) . ' ' . $r['name']);

        $commonSdgs = $wantSdgs ? array_values(array_intersect($wantSdgs, $sdgs)) : [];
        $hitWords   = $keywords ? array_values(array_filter($keywords, static fn ($k) => str_contains($haystack, $k))) : [];
        $sdgShare   = $wantSdgs ? count($commonSdgs) / count($wantSdgs) : 0.0;
        $kwShare    = $keywords ? count($hitWords) / count($keywords) : 0.0;
        $weightSdg  = $wantSdgs ? ($keywords ? 0.7 : 1.0) : 0.0;
        $weightKw   = $keywords ? ($wantSdgs ? 0.3 : 1.0) : 0.0;
        $score      = (int) round(100 * ($sdgShare * $weightSdg + $kwShare * $weightKw));
        if ($score === 0) continue;

        $matches[] = [
            'id'             => $r['orcid'],
            'orcid'          => $r['orcid'],
            'name'           => $r['name'] ?: $r['orcid'],
            'institution'    => $r['institution'] ?? '',
            'location'       => $r['country'] ?? '',
            'avatar'         => $r['profile_photo_url'] ?: null,
            'match_score'    => $score,
            // Alasan terstruktur: diterjemahkan di frontend.
            'matched_sdgs'     => $commonSdgs,
            'matched_keywords' => $hitWords,
            'score_parts'    => [
                'sdg'     => $wantSdgs ? (int) round(100 * $sdgShare * $weightSdg) : null,
                'keyword' => $keywords ? (int) round(100 * $kwShare * $weightKw) : null,
            ],
            'sdg_focus'      => $sdgs,
            'h_index'        => $h,
            'publications'   => (int) $r['pub_count'],
            'collaborations' => (int) $r['collab_count'],
            'collaboration_status' => $r['collaboration_status'] ?: null, // open | limited | null
            'expertise'      => $expertise,
        ];
    }

    // Layanan premium: anggota mendapat lencana; bila fitur prioritas pencocokan berlaku,
    // anggota yang cocok ditampilkan lebih dulu (tetap hanya yang memenuhi kriteria).
    $tiers = [];
    $priority = false;
    try {
        $tiers = \Sciecola\Premium\Premium::tiersForOrcids($pdo, array_column($matches, 'orcid'));
        $priority = \Sciecola\Premium\Premium::active('priority_matching');
    } catch (\Throwable $e) {
        error_log('[research_matching] premium: ' . $e->getMessage());
    }
    foreach ($matches as &$mm) {
        $mm['premium_tier'] = $tiers[strtoupper((string) $mm['orcid'])] ?? null;
        $mm['priority'] = $priority && $mm['premium_tier'] !== null;
    }
    unset($mm);
    usort($matches, static fn ($x, $y) => ($y['priority'] <=> $x['priority'])
        ?: ($y['match_score'] <=> $x['match_score'])
        ?: ($y['publications'] <=> $x['publications']));

    $found = count($matches);
    return [
        'status'     => 'success',
        'matches'    => array_slice($matches, 0, RM_LIMIT),
        'total'      => $found,          // semua yang cocok (sebelum dibatasi)
        'shown'      => min($found, RM_LIMIT),
        'candidates' => $candidates,     // peneliti yang dinilai
        'limit'      => RM_LIMIT,
        'timestamp'  => date('c'),
    ];
}

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($method === 'POST') {
        rm_out(rm_match());
    } elseif ($method === 'GET' && ($_GET['action'] ?? '') === 'stats') {
        rm_out(rm_stats());
    } else {
        rm_fail('METHOD', 'Method not allowed', 405);
    }
} catch (\Throwable $e) {
    error_log('[research_matching] ' . $e->getMessage());
    rm_fail('SERVER', 'Pencocokan belum dapat diproses. Coba lagi nanti.', 500);
}
