<?php
declare(strict_types=1);

/**
 * @file api/wrapper/my_profile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief My Profile API – profil peneliti (ResearcherProfileService) + ID eksternal milik pemilik
 * Uses the ORCID stored in the request (from frontend AuthContext).
 * 
 * Endpoints:
 * GET  /api/my_profile.php?orcid=0000-0002-1234-5678
 * POST /api/my_profile.php { action:"update", fields:{bio, title, department, socialLinks, avatar} }
 *      → disimpan ke database (Sciecola\Researcher\PublicProfile, sama dengan /dashboard/manage-profile)
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

$body   = [];
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $raw  = file_get_contents('php://input');
    $body = json_decode($raw, true) ?? $_POST;
}

$action = $body['action'] ?? $_GET['action'] ?? 'get';
// Membaca profil (data publik ORCID) boleh untuk ORCID mana pun; mengubah hanya untuk
// ORCID milik akun yang login. Nilai orcid dari permintaan tidak dipercaya untuk update.
$orcid  = in_array($action, ['update', 'external_ids', 'sources'], true)
    ? \Sciecola\Auth\UserAuth::requireOrcid()
    : trim($body['orcid'] ?? $_GET['orcid'] ?? '');

if (empty($orcid)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Parameter orcid diperlukan']);
    exit;
}
if (!preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i', $orcid)) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Format ORCID tidak valid']);
    exit;
}

switch ($action) {

    case 'get':
        // Dulu researcher_profile.php di-require di sini dan keluarannya ditangkap. Berkas itu
        // mengakhiri skrip dengan exit (rp_respond), sehingga kode sesudah require tidak pernah
        // jalan: ID eksternal yang tersimpan tidak ikut terkirim dan hilang setelah halaman dimuat
        // ulang. Sekarang profil disusun langsung lewat layanan yang sama.
        if ($denied = \Sciecola\Auth\ProfilePrivacy::denial($orcid)) {
            http_response_code($denied[0]);
            echo json_encode(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], JSON_UNESCAPED_UNICODE);
            break;
        }
        @set_time_limit(90);
        ob_start();
        try {
            $data = \Sciecola\Sdg\ResearcherProfileService::build($orcid, ['refresh' => ($_GET['refresh'] ?? '') === 'true']);
            unset($data['works']);
            if (isset($data['profile']) && is_array($data['profile'])) {
                $data['profile'] = \Sciecola\Auth\ProfilePrivacy::filterProfile($orcid, $data['profile']);
            }
        } catch (Throwable $e) {
            ob_end_clean();
            $code = in_array($e->getCode(), [400, 404, 502], true) ? (int) $e->getCode() : 500;
            http_response_code($code);
            echo json_encode(['status' => 'error', 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
            break;
        }
        ob_end_clean();

        // ID eksternal yang diatur pemilik (Manajemen ID Eksternal) hanya untuk pemilik ORCID.
        $me = \Sciecola\Auth\UserAuth::current();
        if ($me && strtoupper((string) ($me['orcid'] ?? '')) === strtoupper($orcid)
            && ($pdo = \Sciecola\Database\Db::pdo()) !== null) {
            try {
                $data['externalIds'] = \Sciecola\Researcher\ExternalIds::forOrcid($pdo, $orcid);
            } catch (Throwable $e) {
                error_log('[my_profile] external ids: ' . $e->getMessage());
            }
        }
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        break;

    case 'update':
        // Dulu: menulis cache/user_overlays/{ORCID}.json yang tidak pernah dibaca, sehingga
        // perubahan tidak pernah tampil. Kini disimpan ke database lewat PublicProfile (sumber
        // yang sama dengan /dashboard/manage-profile dan yang dipakai saat profil disusun).
        // Berkas overlay lama dipindahkan ke database lalu dihapus.
        $pdo = \Sciecola\Database\Db::pdo();
        if ($pdo === null) {
            http_response_code(503);
            echo json_encode(['status' => 'error', 'message' => 'Database tidak dapat dihubungi']);
            break;
        }
        try {
            \Sciecola\Researcher\PublicProfile::migrateLegacyOverlays($pdo, ROOT_PATH . '/cache/user_overlays');
            $fields = is_array($body['fields'] ?? null) ? $body['fields'] : [];
            // Nama kunci lama → kunci formulir Kelola Profil. researchInterests tidak disimpan
            // (minat riset berasal dari kata kunci ORCID).
            $map    = ['bio' => 'bio', 'title' => 'position', 'department' => 'department', 'socialLinks' => 'socialLinks'];
            $update = [];
            foreach ($map as $from => $to) {
                if (!array_key_exists($from, $fields)) continue;
                $update[$to] = $to === 'socialLinks'
                    ? array_values(array_filter((array) $fields[$from], static fn ($u) => is_string($u) && trim($u) !== ''))
                    : (string) $fields[$from];
            }
            $me      = \Sciecola\Auth\UserAuth::current() ?? [];
            $profile = \Sciecola\Researcher\PublicProfile::update($pdo, $orcid, $update, (string) ($me['email'] ?? ''));
            if (array_key_exists('avatar', $fields)) {
                $a = $fields['avatar'];
                \Sciecola\Researcher\PublicProfile::setAvatar($pdo, $orcid, is_string($a) && $a !== '' ? $a : null);
                $profile = \Sciecola\Researcher\PublicProfile::get($pdo, $orcid);
            }
            $updated = array_values(array_intersect(array_keys($fields), ['bio', 'title', 'department', 'socialLinks', 'avatar']));
            $ignored = array_values(array_diff(array_keys($fields), $updated));
            echo json_encode(['status' => 'success', 'updated' => $updated, 'ignored' => $ignored, 'profile' => $profile], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } catch (Throwable $e) {
            $code = $e->getCode() === 400 ? 400 : 500;
            if ($code === 500) error_log('[my_profile] update: ' . $e->getMessage());
            http_response_code($code);
            echo json_encode(['status' => 'error', 'message' => $code === 400 ? $e->getMessage() : 'Profil gagal disimpan'], JSON_UNESCAPED_UNICODE);
        }
        break;

    case 'sources':
        // Afiliasi & bidang riset dari Scopus/SINTA (sangia-apis, di-cache 7 hari) untuk Profil Saya.
        // Dipanggil terpisah setelah profil tampil agar halaman tidak menunggu situs luar.
        $pdo = \Sciecola\Database\Db::pdo();
        if ($pdo === null) {
            echo json_encode(['status' => 'success', 'sources' => []]);
            break;
        }
        @set_time_limit(100);
        try {
            echo json_encode(['status' => 'success', 'sources' => \Sciecola\Researcher\ResearcherSources::forOrcid($pdo, $orcid)], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        } catch (Throwable $e) {
            error_log('[my_profile] sources: ' . $e->getMessage());
            echo json_encode(['status' => 'success', 'sources' => []]);
        }
        break;

    case 'external_ids':
        // Simpan ID eksternal (POST {action, ids:{scopusId:..}, synced:[..]}). Sebelumnya tombol
        // Simpan di /my-profile hanya mengubah state React, sehingga ID hilang setelah refresh.
        $pdo = \Sciecola\Database\Db::pdo();
        if ($pdo === null) {
            http_response_code(503);
            echo json_encode(['status' => 'error', 'message' => 'Database tidak dapat dihubungi']);
            break;
        }
        try {
            $me  = \Sciecola\Auth\UserAuth::current() ?? [];
            $ids = \Sciecola\Researcher\ExternalIds::save(
                $pdo,
                $orcid,
                is_array($body['ids'] ?? null) ? $body['ids'] : [],
                is_array($body['synced'] ?? null) ? array_values(array_filter($body['synced'], 'is_string')) : [],
                (string) ($me['name'] ?? '')
            );
            echo json_encode(['status' => 'success', 'externalIds' => $ids], JSON_UNESCAPED_UNICODE);
        } catch (Throwable $e) {
            $code = $e->getCode() === 400 ? 400 : 500;
            if ($code === 500) error_log('[my_profile] save external ids: ' . $e->getMessage());
            http_response_code($code);
            echo json_encode(['status' => 'error', 'message' => $code === 400 ? $e->getMessage() : 'ID eksternal gagal disimpan']);
        }
        break;

    default:
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => "Action tidak dikenali: $action"]);
}
