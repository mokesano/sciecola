<?php
declare(strict_types=1);

/**
 * @file api/wrapper/manage_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Kelola profil publik (/dashboard/manage-profile) — hanya untuk pemilik ORCID yang login.
 *
 * Endpoints:
 *   GET  /api/manage_profile.php                       isian tersimpan + nilai bawaan (placeholder)
 *   GET  /api/manage_profile.php?part=source           data profil dari ORCID/artikel (isian awal formulir;
 *                                                       pengganti tampilan /dashboard/my-profile yang dinonaktifkan)
 *   POST /api/manage_profile.php {action:"save", profile:{...}}
 *   POST /api/manage_profile.php {action:"avatar", image:"data:image/webp;base64,..."}
 *   POST /api/manage_profile.php {action:"remove_avatar"}
 * Penyimpanan: Sciecola\Researcher\PublicProfile (tabel researcher_public_profiles).
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Auth\UserAuth;
use Sciecola\Researcher\PublicProfile;

function mp_out(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

$orcid = strtoupper(UserAuth::requireOrcid()); // menolak bila belum login / belum menautkan ORCID
$user  = UserAuth::current() ?? [];

try {
    $pdo = \Sciecola\Database\Db::pdo();
} catch (Throwable $e) {
    $pdo = null;
}
if ($pdo === null) {
    mp_out(['status' => 'error', 'message' => 'Basis data belum dapat dijangkau.'], 503);
}

/** Nilai bawaan dari data yang sudah ada (placeholder formulir; tidak disimpan). */
// Berkas overlay lama (cache/user_overlays, aksi update lama my_profile.php) → database, lalu dihapus.
try {
    PublicProfile::migrateLegacyOverlays($pdo, ROOT_PATH . '/cache/user_overlays');
} catch (Throwable $e) {
    error_log('[manage_profile] migrasi overlay: ' . $e->getMessage());
}

$defaults = static function () use ($pdo, $orcid, $user): array {
    $d = ['name' => (string) ($user['name'] ?? ''), 'accountEmail' => (string) ($user['email'] ?? ''),
          'company' => '', 'location' => '', 'bio' => ''];
    try {
        $st = $pdo->prepare('SELECT r.name, r.country, i.name AS institution FROM researchers r
                               LEFT JOIN institutions i ON i.id = r.institution_id WHERE UPPER(r.orcid) = ?');
        $st->execute([$orcid]);
        if ($r = $st->fetch(PDO::FETCH_ASSOC)) {
            $d['name']     = (string) ($r['name'] ?: $d['name']);
            $d['company']  = (string) ($r['institution'] ?? '');
            $d['location'] = (string) ($r['country'] ?? '');
        }
    } catch (Throwable $e) {
        error_log('[manage_profile] defaults: ' . $e->getMessage());
    }
    return $d;
};

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
try {
    if ($method === 'GET' && ($_GET['part'] ?? '') === 'source') {
        // Data yang dulu tampil di /dashboard/my-profile (biografi, afiliasi, jabatan, lokasi, tautan),
        // TANPA isian Kelola Profil, agar formulir bisa diisi awal dengan data asli. Dipanggil terpisah
        // dari GET utama karena profil yang belum tersimpan di database diambil dari ORCID (lebih lama).
        @set_time_limit(60);
        ob_start();
        try {
            $p = \Sciecola\Sdg\ResearcherProfileService::build($orcid, ['with_impact' => false, 'public_overlay' => false, 'time_budget' => 20.0])['profile'] ?? [];
        } finally {
            ob_end_clean();
        }
        $str = static fn ($v): string => is_string($v) ? trim($v) : '';
        $aff = [];
        foreach ((array) ($p['affiliations'] ?? []) as $a) {
            if (!is_array($a) || $str($a['name'] ?? null) === '') continue;
            $aff[] = ['name' => $str($a['name']), 'department' => $str($a['department'] ?? null), 'role' => $str($a['role'] ?? null)];
        }
        $links = [];
        foreach ((array) ($p['socialLinks'] ?? []) as $k => $u) {
            // ORCID & Scopus sudah tampil sebagai ID; tautan lain (LinkedIn, ResearchGate, Scholar, situs) diisikan.
            if (in_array($k, ['orcid', 'scopus', 'accounts'], true) || !is_string($u) || !preg_match('#^https?://#i', $u)) continue;
            $links[$k] = $u;
        }
        $title = $str($p['title'] ?? null);
        $location = $str($p['location'] ?? null);
        mp_out(['status' => 'success', 'source' => [
            'name'         => $str($p['name'] ?? null),
            'bio'          => $str($p['bio'] ?? null),
            'position'     => $title === 'Researcher' ? ($aff[0]['role'] ?? '') : $title, // 'Researcher' = bawaan bila ORCID kosong
            'department'   => $str($p['department'] ?? null) ?: ($aff[0]['department'] ?? ''),
            'company'      => $str($p['univ'] ?? null) ?: ($aff[0]['name'] ?? ''),
            'location'     => $location === 'Unknown' ? '' : $location,
            'website'      => $links['website'] ?? '',
            'socialLinks'  => array_values(array_diff_key($links, ['website' => 1])),
            'affiliations' => $aff,
            'affiliationSource' => $p['affiliationSource'] ?? null,
            'researchInterests' => array_values(array_filter(array_map($str, (array) ($p['researchInterests'] ?? [])))),
        ]]);
    }
    if ($method === 'GET') {
        mp_out(['status' => 'success', 'orcid' => $orcid, 'profile' => PublicProfile::get($pdo, $orcid), 'defaults' => $defaults()]);
    }
    if ($method !== 'POST') {
        mp_out(['status' => 'error', 'message' => 'Metode tidak didukung.'], 405);
    }
    $body   = json_decode((string) file_get_contents('php://input'), true);
    $body   = is_array($body) ? $body : [];
    $action = (string) ($body['action'] ?? '');

    switch ($action) {
        case 'save':
            $saved = PublicProfile::save($pdo, $orcid, is_array($body['profile'] ?? null) ? $body['profile'] : [], (string) ($user['email'] ?? ''));
            mp_out(['status' => 'success', 'profile' => $saved]);
        case 'avatar':
            PublicProfile::setAvatar($pdo, $orcid, (string) ($body['image'] ?? ''));
            mp_out(['status' => 'success', 'profile' => PublicProfile::get($pdo, $orcid)]);
        case 'remove_avatar':
            PublicProfile::setAvatar($pdo, $orcid, null);
            mp_out(['status' => 'success', 'profile' => PublicProfile::get($pdo, $orcid)]);
        default:
            mp_out(['status' => 'error', 'message' => 'Aksi tidak dikenali.'], 400);
    }
} catch (Throwable $e) {
    if ($e->getCode() === 400) {
        mp_out(['status' => 'error', 'message' => $e->getMessage()], 400);
    }
    error_log('[manage_profile] ' . $e->getMessage());
    mp_out(['status' => 'error', 'message' => 'Profil gagal diproses. Coba lagi beberapa saat lagi.'], 500);
}
