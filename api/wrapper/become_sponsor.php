<?php
declare(strict_types=1);

/**
 * @file api/wrapper/become_sponsor.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Become Sponsor API - Manages sponsorship applications and related information.
 * This API serves both public data (tiers, testimonials, stats) and handles sponsorship applications.
 * 
 * Endpoints:
 * GET  /api/wrapper/become_sponsor.php?action=tiers        → list of tiers + counts
 * GET  /api/wrapper/become_sponsor.php?action=testimonials → top sponsor testimonials
 * GET  /api/wrapper/become_sponsor.php?action=stats        → coverage stats
 * POST /api/wrapper/become_sponsor.php?action=apply        → insert sponsorship application
 *
 * Tables: sponsors, sponsor_categories, sponsorship_applications
 */

use Sciecola\Support\Newsletter;
use Sciecola\Support\SponsorApplications;

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $action = $_GET['action'] ?? 'tiers';
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'POST' || $action === 'apply') {
        echo json_encode(handleApplication());
        exit;
    }

    switch ($action) {
        case 'tiers':
            echo json_encode(['status' => 'success', 'data' => fetchTiers()]);
            break;
        case 'testimonials':
            $limit = min(10, max(1, (int)($_GET['limit'] ?? 3)));
            echo json_encode(['status' => 'success', 'data' => fetchTestimonials($limit)]);
            break;
        case 'stats':
            $stats = fetchStats();
            if ($stats === null) {
                // Angka 0 palsu menyesatkan — beri tahu frontend bahwa data tidak tersedia.
                http_response_code(503);
                echo json_encode(['status' => 'error', 'message' => 'Statistik belum tersedia']);
                break;
            }
            echo json_encode(['status' => 'success', 'data' => $stats]);
            break;
        default:
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'Invalid action']);
    }

} catch (Throwable $e) {
    error_log('[become_sponsor] ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => 'Terjadi kesalahan server.']);
}

/* ─── tiers ──────────────────────────────────────────────────────────────── */

function defaultTiers(): array
{
    return [
        ['id' => 'platinum', 'name' => 'Platinum', 'price_label' => 'Custom', 'level' => 4, 'highlight' => true,  'sponsor_count' => 0],
        ['id' => 'gold',     'name' => 'Gold',     'price_label' => 'Custom', 'level' => 3, 'highlight' => false, 'sponsor_count' => 0],
        ['id' => 'silver',   'name' => 'Silver',   'price_label' => 'Custom', 'level' => 2, 'highlight' => false, 'sponsor_count' => 0],
        ['id' => 'bronze',   'name' => 'Bronze',   'price_label' => 'Custom', 'level' => 1, 'highlight' => false, 'sponsor_count' => 0],
    ];
}

function fetchTiers(): array
{
    $tiers = defaultTiers();
    if (!defined('DB_HOST') || !DB_HOST) return $tiers;

    try {
        $pdo = pdo();
        $stmt = $pdo->query(
            'SELECT tier, COUNT(*) AS cnt FROM sponsors
             WHERE is_active = 1 GROUP BY tier'
        );
        $counts = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $counts[$r['tier']] = (int)$r['cnt'];
        }
        foreach ($tiers as &$t) {
            $t['sponsor_count'] = $counts[$t['id']] ?? 0;
        }
    } catch (Exception $e) { /* fall through with defaults */ }

    return $tiers;
}

/* ─── testimonials (existing sponsors with descriptions) ─────────────────── */

function fetchTestimonials(int $limit): array
{
    if (!defined('DB_HOST') || !DB_HOST) return [];

    try {
        $pdo = pdo();

        $stmt = $pdo->prepare(
            "SELECT id, organization, tier, logo_url, description, website,
                    EXTRACT(YEAR FROM since_date) AS since_year
             FROM sponsors
             WHERE is_active = 1 AND description IS NOT NULL AND description <> ''
             ORDER BY CASE tier WHEN 'platinum' THEN 1 WHEN 'gold' THEN 2 WHEN 'silver' THEN 3 WHEN 'bronze' THEN 4 ELSE 5 END, since_date ASC
             LIMIT ?"
        );
        $stmt->bindValue(1, $limit, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        return array_map(fn (array $r): array => [
            'id'           => (int)$r['id'],
            'organization' => $r['organization'],
            'tier'         => $r['tier'],
            'logo'         => $r['logo_url'],
            'quote'        => $r['description'],
            'website'      => $r['website'],
            'since'        => (int)$r['since_year'],
        ], $rows);
    } catch (Exception $e) {
        return [];
    }
}

/* ─── coverage stats ─────────────────────────────────────────────────────── */

function fetchStats(): ?array
{
    $defaults = [
        'active_sponsors'  => 0,
        'researcher_reach' => 0,
        'countries_count'  => 0,
        'publications'     => 0,
    ];
    if (!defined('DB_HOST') || !DB_HOST) return null;

    try {
        $pdo = pdo();
        return [
            'active_sponsors'  => (int)$pdo->query('SELECT COUNT(*) FROM sponsors WHERE is_active=1')->fetchColumn(),
            'researcher_reach' => (int)$pdo->query('SELECT COUNT(*) FROM researchers')->fetchColumn(),
            'countries_count'  => (int)$pdo->query('SELECT COUNT(DISTINCT country) FROM researchers WHERE country IS NOT NULL AND country <> \'\'')->fetchColumn(),
            'publications'     => (int)$pdo->query('SELECT COUNT(*) FROM publications')->fetchColumn(),
        ];
    } catch (Exception $e) {
        error_log('[become_sponsor] stats: ' . $e->getMessage());
        return null;
    }
}

/* ─── POST: insert application ──────────────────────────────────────────── */

function handleApplication(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '', true);
    if (!is_array($data)) $data = $_POST;

    // Honeypot: kolom tersembunyi yang hanya diisi bot — jawab seolah berhasil, simpan apa pun.
    if (trim((string)($data['company_url'] ?? '')) !== '') {
        return ['status' => 'success', 'application_id' => null];
    }

    $clip = static fn (string $k, int $max): string => mb_substr(trim(strip_tags((string)($data[$k] ?? ''))), 0, $max);
    $organization  = $clip('organization_name', 200);
    $contactName   = $clip('contact_name', 120);
    $email         = mb_strtolower($clip('email', 190));
    $phone         = $clip('phone', 40);
    $website       = $clip('website', 300);
    $country       = $clip('country', 60);
    $orgType       = $clip('organization_type', 40);
    $tier          = strtolower($clip('tier', 20));
    $message       = trim(strip_tags((string)($data['message'] ?? '')));
    $newsletter    = !empty($data['newsletter']);
    $privacy       = !empty($data['privacy']);

    /* validation */
    $errors = [];
    if ($organization === '')                                  $errors['organization_name'] = 'required';
    if ($orgType === '')                                       $errors['organization_type'] = 'required';
    if ($contactName === '')                                   $errors['contact_name']      = 'required';
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) $errors['email']       = 'invalid';
    if (!in_array($tier, SponsorApplications::TIERS, true))    $errors['tier']              = 'invalid';
    if ($website !== '' && !filter_var($website, FILTER_VALIDATE_URL)) $errors['website']   = 'invalid';
    if (mb_strlen($message) < 20)                              $errors['message']           = 'too_short';
    elseif (mb_strlen($message) > 2000)                        $errors['message']           = 'too_long';
    if (!$privacy)                                             $errors['privacy']           = 'required';

    if (!empty($errors)) {
        http_response_code(422);
        return ['status' => 'error', 'message' => 'Validation failed', 'errors' => $errors];
    }

    $descBlocks = [];
    if ($orgType !== '') $descBlocks[] = "Type: $orgType";
    if ($country !== '') $descBlocks[] = "Country: $country";
    if ($newsletter)     $descBlocks[] = 'Newsletter: yes';

    $app = [
        'organization' => $organization, 'contact_name' => $contactName, 'email' => $email,
        'phone' => $phone, 'website' => $website, 'tier' => $tier, 'message' => $message,
        'org_type' => $orgType, 'country' => $country, 'description' => implode(' | ', $descBlocks),
    ];

    try {
        if (SponsorApplications::tooManyFrom($email)) {
            http_response_code(429);
            return ['status' => 'error', 'code' => 'RATE_LIMIT', 'message' => 'Terlalu banyak pengajuan. Coba lagi dalam satu jam.'];
        }
        $id = SponsorApplications::store($app);
    } catch (Throwable $e) {
        // Jangan pernah melaporkan "berhasil" bila pengajuan tidak tersimpan.
        error_log('[become_sponsor] ' . $e->getMessage());
        http_response_code(503);
        return ['status' => 'error', 'code' => 'STORE', 'message' => 'Pengajuan belum dapat disimpan. Silakan hubungi kami lewat halaman Kontak.'];
    }

    SponsorApplications::notify($id, $app);
    if ($newsletter) {
        try {
            Newsletter::subscribe($email, 'sponsor', (string)($_SERVER['REMOTE_ADDR'] ?? ''));
        } catch (Throwable $e) {
            error_log('[become_sponsor] newsletter: ' . $e->getMessage());
        }
    }

    return [
        'status'         => 'success',
        'message'        => 'Application submitted successfully.',
        'application_id' => $id,
    ];
}

/* ─── helpers ────────────────────────────────────────────────────────────── */

/** Koneksi database bersama aplikasi (src/Database/Db.php). */
function pdo(): PDO
{
    return SponsorApplications::pdo();
}
