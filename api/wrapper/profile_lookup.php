<?php
declare(strict_types=1);

/**
 * @file api/wrapper/profile_lookup.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Multi-ID researcher profile dispatcher.
 *
 * Accepts one of ORCID / Scopus Author ID / SINTA ID / ResearcherID (Publons)
 * and dispatches to the appropriate underlying lookup. Only ORCID is fully
 * implemented today; the other IDs are wired through the sangia-apis
 * external service when it is configured, otherwise the endpoint returns a
 * structured `status: "unsupported"` payload so the frontend can render a
 * clear message instead of a blank error.
 *
 * Endpoints:
 *   GET /api/profile_lookup.php?type=orcid&id=0000-0000-0000-0000
 *   GET /api/profile_lookup.php?type=scopus&id=7005075676
 *   GET /api/profile_lookup.php?type=sinta&id=6009471
 *   GET /api/profile_lookup.php?type=researcherid&id=A-1234-2020
 *   GET /api/profile_lookup.php?type=sangiaid&id=48213097
 *
 * sangiaid (src/Researcher/SangiaId.php) = ID peneliti Sciecola, angka acak unik 8–11 digit:
 *  - milik peneliti ber-ORCID  → { status: 'redirect', orcid } (alamat utamanya /orcid/{orcid})
 *  - milik akun tanpa ORCID    → { status: 'success', kind: 'account', profile } (AccountProfile)
 *  - milik penulis tanpa ORCID (dikelompokkan per nama, SangiaId::forNames)
 *                              → { status: 'success', kind: 'author', profile, insight } (AuthorProfile),
 *                                atau { status: 'redirect', orcid, merged: true } bila nama itu cocok
 *                                dengan tepat satu peneliti ber-ORCID (profilnya digabung ke sana)
 * Profil ORCID kini juga membawa `insight` (src/Researcher/ProfileInsight.php): tren, kurva
 * Hirsch, SDG, karya teratas, rekan penulis tanpa dirinya sendiri, venue, sangiaid.
 *
 * Response envelope (all responses):
 *   { status: 'success' | 'error' | 'unsupported', profile?: {...}, message?: '...' }
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

$type = strtolower(trim($_GET['type'] ?? 'orcid'));
$id   = trim($_GET['id']   ?? '');

if ($id === '') {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Parameter id diperlukan']);
    exit;
}

// ── Format validators (per ID type) ──────────────────────────────────────────
$validators = [
    'orcid'        => '/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i',
    'scopus'       => '/^\d{6,12}$/',              // Scopus Author IDs are numeric 6-12 digits.
    'sinta'        => '/^\d{4,10}$/',              // SINTA IDs are numeric 4-10 digits (Kemendikbud).
    'researcherid' => '/^[A-Z]{1,3}-\d{4}-\d{4}$/i', // Legacy Publons/WoS ResearcherID: e.g. A-1234-2020.
    'sangiaid'     => '/^[1-9]\d{7,10}$/',           // ID peneliti Sciecola: angka acak 8–11 digit.
];

if (!isset($validators[$type])) {
    http_response_code(400);
    echo json_encode([
        'status'  => 'error',
        'message' => "type '$type' tidak dikenali. Pilihan: orcid, scopus, sinta, researcherid, sangiaid",
    ]);
    exit;
}
// ORCID: pola dan digit pemeriksa (ISO 7064 MOD 11-2) — ORCID salah ketik tidak diproses sama sekali.
if ($type === 'orcid' && \Sciecola\Support\Orcid::badChecksum($id)) {
    http_response_code(400);
    echo json_encode([
        'status'  => 'error',
        'message' => "ORCID $id tidak valid: digit pemeriksa (karakter terakhir) tidak cocok.",
    ]);
    exit;
}
if (!preg_match($validators[$type], $id)) {
    http_response_code(400);
    echo json_encode([
        'status'  => 'error',
        'message' => "Format " . ($type === 'sangiaid' ? 'Sangia ID' : $type) . " tidak valid: $id",
    ]);
    exit;
}

// ── Helper: call sangia-apis for cross-database lookup ───────────────────────
function callSangiaLookup(string $type, string $id): ?array
{
    $apiKey  = defined('SANGIA_API_KEY') ? SANGIA_API_KEY : (getenv('SANGIA_API_KEY') ?: '');
    $baseUrl = defined('SANGIA_API_BASE') ? SANGIA_API_BASE : 'https://api.sangia.org';
    if (empty($apiKey)) return null;

    $endpoints = [
        'scopus'       => '/api/v1/researcher/lookup/scopus',
        'sinta'        => '/api/v1/researcher/lookup/sinta',
        'researcherid' => '/api/v1/researcher/lookup/researcherid',
    ];
    if (!isset($endpoints[$type])) return null;

    $ch = curl_init($baseUrl . $endpoints[$type]);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 45,
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => json_encode(['id' => $id]),
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Accept: application/json',
            'X-API-Key: ' . $apiKey,
        ],
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($response === false) return null;
    $decoded = json_decode((string) $response, true);
    if (!is_array($decoded)) return null;
    // Sertakan kode HTTP agar pesan error dari sangia-apis (mis. 404/501) bisa diteruskan.
    $decoded['_http_code'] = (int) $httpCode;
    return $decoded;
}

// ── Dispatch ─────────────────────────────────────────────────────────────────
switch ($type) {

    case 'orcid':
        // Profil ORCID disusun langsung oleh ResearcherProfileService (database dulu,
        // lalu mesin SDG lokal). Dulu file researcher_profile.php di-require di sini,
        // yang memicu fatal error "Cannot redeclare callLocalApi()".
        if ($denied = \Sciecola\Auth\ProfilePrivacy::denial($id)) {
            http_response_code($denied[0]);
            echo json_encode(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], JSON_UNESCAPED_UNICODE);
            break;
        }
        @set_time_limit(90);
        ob_start();
        try {
            $data = \Sciecola\Sdg\ResearcherProfileService::build($id, ['refresh' => ($_GET['refresh'] ?? '') === 'true']);
            $works = is_array($data['works'] ?? null) ? $data['works'] : [];
            unset($data['works']);
            $data['profile'] = \Sciecola\Auth\ProfilePrivacy::filterProfile($id, (array) ($data['profile'] ?? []));
            // Analitik profil dari daftar karya lengkap; bagian yang disembunyikan pemilik tetap tersembunyi.
            $prefs = \Sciecola\Auth\ProfilePrivacy::prefs($id);
            $open  = !$prefs || \Sciecola\Auth\ProfilePrivacy::viewerIsPrivileged($id);
            $off   = static fn (string $k): bool => !$open && isset($prefs[$k]) && !(int) $prefs[$k];
            try {
                $data['insight'] = \Sciecola\Researcher\ProfileInsight::build(
                    \Sciecola\Database\Db::pdo(), $id, $works, $data['profile'],
                    $off('privacy_show_publications'), $off('privacy_show_collaborations'), $off('privacy_show_affiliations')
                );
            } catch (Throwable $e) {
                error_log('[profile_lookup] insight: ' . $e->getMessage());
                $data['insight'] = null;
            }
            $data['profile']['_source_type'] = 'orcid';
            $data['profile']['_source_id']   = strtoupper($id);
            ob_end_clean();
            echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        } catch (Throwable $e) {
            ob_end_clean();
            $code = in_array($e->getCode(), [400, 404, 502], true) ? (int) $e->getCode() : 500;
            http_response_code($code);
            echo json_encode(['status' => 'error', 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
        }
        break;

    case 'sangiaid':
        $pdo = \Sciecola\Database\Db::pdo();
        if ($pdo === null) {
            http_response_code(503);
            echo json_encode(['status' => 'error', 'message' => 'Database tidak dapat dihubungi']);
            break;
        }
        try {
            $owner = \Sciecola\Researcher\SangiaId::resolve($pdo, $id);
            $orcid = $owner['orcid'] ?? null;
            if ($owner && $orcid === null && $owner['user_id'] !== null) {
                // akun yang sudah menautkan ORCID sejak sangiaid-nya dibuat
                $st = $pdo->prepare("SELECT orcid FROM user_accounts WHERE id = ? AND orcid IS NOT NULL AND orcid <> ''");
                $st->execute([$owner['user_id']]);
                $linked = $st->fetchColumn();
                $orcid = $linked ? strtoupper((string) $linked) : null;
            }
            if ($owner && $orcid !== null) {
                echo json_encode(['status' => 'redirect', 'sangiaId' => $owner['sangia_id'], 'orcid' => $orcid]);
                break;
            }
            if ($owner && isset($owner['name_key'])) {
                // Penulis tanpa ORCID: digabung ke profil ORCID bila namanya cocok dengan tepat satu peneliti.
                $match = \Sciecola\Researcher\SangiaId::orcidForNameKey($pdo, $owner['name_key']);
                if ($match !== null && !\Sciecola\Auth\ProfilePrivacy::denial($match)) {
                    echo json_encode(['status' => 'redirect', 'sangiaId' => $owner['sangia_id'], 'orcid' => $match, 'merged' => true]);
                    break;
                }
                $built = \Sciecola\Researcher\AuthorProfile::build($pdo, $owner);
                if ($built === null) {
                    echo json_encode(['status' => 'not_found', 'message' => "Sangia ID $id tidak ditemukan"]);
                    break;
                }
                echo json_encode(['status' => 'success', 'kind' => 'author'] + $built, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
                break;
            }
            if ($owner && $owner['user_id'] !== null && ($denied = \Sciecola\Auth\ProfilePrivacy::accountDenial($owner['user_id']))) {
                // pengaturan privasi akun tanpa ORCID berlaku sama seperti profil ORCID
                http_response_code($denied[0]);
                echo json_encode(['status' => 'error', 'code' => $denied[1], 'message' => $denied[2]], JSON_UNESCAPED_UNICODE);
                break;
            }
            $profile = ($owner && $owner['user_id'] !== null)
                ? \Sciecola\Researcher\AccountProfile::build($pdo, $owner['user_id'], $owner['sangia_id'], \Sciecola\Auth\UserAuth::current())
                : null;
            if ($profile === null) {
                // 200 + status not_found, sama seperti cabang scopus/sinta di bawah (ErrorDocument server)
                echo json_encode(['status' => 'not_found', 'message' => "Sangia ID $id tidak ditemukan"]);
                break;
            }
            // "Tampilkan publikasi" dimatikan → daftar postingan disembunyikan dari pengunjung lain
            $ap = \Sciecola\Auth\ProfilePrivacy::accountPrefs($owner['user_id']);
            if ($ap && isset($ap['privacy_show_publications']) && !(int) $ap['privacy_show_publications']
                && !\Sciecola\Auth\ProfilePrivacy::viewerOwnsAccount($owner['user_id'])) {
                $profile['recentPosts'] = [];
                $profile['postsHidden'] = true;
            }
            echo json_encode(['status' => 'success', 'kind' => 'account', 'profile' => $profile], JSON_UNESCAPED_UNICODE);
        } catch (Throwable $e) {
            error_log('[profile_lookup] sangiaid: ' . $e->getMessage());
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'Profil gagal dimuat']);
        }
        break;

    case 'scopus':
    case 'sinta':
    case 'researcherid':
        // 1) Peneliti yang sudah ada di database (ID diatur pemilik di /my-profile, kolom
        //    researchers.*_id, atau external_ids dari profil ORCID tersimpan) → profil ORCID
        //    lengkap dengan analisis SDG, tanpa memanggil sangia-apis.
        if (($pdo = \Sciecola\Database\Db::pdo()) !== null) {
            $known = \Sciecola\Researcher\ExternalIds::resolve($pdo, $type, $id);
            if ($known !== null) {
                echo json_encode(['status' => 'redirect', 'type' => $type, 'id' => $id, 'orcid' => $known]);
                break;
            }
        }
        // 2) Belum ada di database: cari di sumber luar lewat sangia-apis.
        $sangia = callSangiaLookup($type, $id);
        $linkedOrcid = strtoupper(trim((string) ($sangia['profile']['orcid'] ?? '')));
        if ($sangia && ($sangia['status'] ?? '') === 'success'
            && preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $linkedOrcid)) {
            // Profil Scopus yang mencantumkan ORCID: profil ORCID memuat analisis SDG (crawl bila belum ada).
            echo json_encode(['status' => 'redirect', 'type' => $type, 'id' => $id, 'orcid' => $linkedOrcid]);
            break;
        }
        if ($sangia && ($sangia['status'] ?? '') === 'success' && !empty($sangia['profile'])) {
            unset($sangia['_http_code'], $sangia['raw_data']);
            $sangia['profile']['_source_type'] = $type;
            $sangia['profile']['_source_id']   = $id;
            echo json_encode($sangia, JSON_UNESCAPED_UNICODE);
            break;
        }
        // sangia-apis menjawab dengan error yang jelas (ID tidak ditemukan, kunci Scopus belum
        // diatur, atau tipe belum didukung): teruskan pesannya, jangan ganti dengan pesan generik.
        // 502: sumber hulu (mis. situs SINTA) sedang tidak bisa dijangkau — tampilkan sebagai error yang bisa dicoba ulang.
        // Kode HTTP sengaja 200: .htaccess memasang "ErrorDocument 502 /error/502.html", sehingga respons 502
        // bisa diganti halaman HTML oleh server dan frontend gagal membaca JSON-nya.
        if ($sangia && ($sangia['status'] ?? '') === 'error' && ($sangia['_http_code'] ?? 0) === 502) {
            http_response_code(200);
            echo json_encode([
                'status'  => 'error',
                'type'    => $type,
                'id'      => $id,
                'message' => (string) ($sangia['message'] ?? 'Sumber data sedang tidak bisa dijangkau.') . ' Coba lagi nanti.',
            ], JSON_UNESCAPED_UNICODE);
            break;
        }
        if ($sangia && ($sangia['status'] ?? '') === 'error' && in_array($sangia['_http_code'] ?? 0, [400, 404, 501, 503], true)) {
            http_response_code(200);
            echo json_encode([
                'status'  => ($sangia['_http_code'] === 404) ? 'not_found' : 'unsupported',
                'type'    => $type,
                'id'      => $id,
                'message' => (string) ($sangia['message'] ?? "Lookup untuk $type gagal."),
            ], JSON_UNESCAPED_UNICODE);
            break;
        }
        // Not configured or upstream returned no data — respond with a structured
        // "unsupported" envelope so the UI can present a helpful message.
        http_response_code(200);
        echo json_encode([
            'status'      => 'unsupported',
            'type'        => $type,
            'id'          => $id,
            'message'     => "Lookup untuk $type belum aktif di deployment ini. "
                . "Aktifkan SANGIA_API_KEY di config atau gunakan ORCID untuk sekarang.",
        ], JSON_UNESCAPED_UNICODE);
        break;

    default:
        http_response_code(400);
        echo json_encode(['status' => 'error', 'message' => "type '$type' tidak dikenali"]);
}
