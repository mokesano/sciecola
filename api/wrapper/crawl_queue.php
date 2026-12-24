<?php
declare(strict_types=1);

/**
 * @file api/wrapper/crawl_queue.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Antrean crawl ORCID/DOI untuk halaman Admin → Crawl Queue.
 *
 * Dipanggil lewat front controller: /api/crawl_queue.php → api/wrapper/crawl_queue.php
 *
 *   GET  /api/crawl_queue.php?action=status
 *   GET  /api/crawl_queue.php?action=list[&status=pending]
 *   POST /api/crawl_queue.php { "action": "enqueue", "type": "orcid"|"doi", "identifier": "..." }
 *   POST /api/crawl_queue.php { "action": "process" }
 *   POST /api/crawl_queue.php { "action": "clear_finished" }
 *   POST /api/crawl_queue.php { "action": "retry"[, "id": "job-…"] }   ulang pekerjaan gagal
 *
 * Hanya admin (akun admin yang login atau header X-Admin-Token), lihat AdminGuard.
 *
 * Alur "process" (src/Sdg/CrawlRunner.php, juga dijalankan cron aplikasi): mesin SDG lokal (api/sdgs/SDG_Classification_API.php) dijalankan
 * di proses yang sama untuk ORCID (init → batch per 3 karya) atau DOI, lalu setiap
 * hasilnya langsung disimpan ke database lewat CacheMigrator::migrateData().
 * Pekerjaan ORCID yang panjang dilanjutkan pada panggilan berikutnya (progress disimpan).
 * Antrean disimpan di ROOT/cache/crawl_queue.json (src/Sdg/CrawlQueue.php; diabaikan oleh migrasi cache).
 */

ob_start();

if (!defined('ROOT_PATH')) {
    define('ROOT_PATH', dirname(__DIR__, 2));
}
if (!defined('DB_DATABASE')) {
    require_once ROOT_PATH . '/config/config.php';
}
if (!class_exists(\Sciecola\Cache\CacheMigrator::class)) {
    require_once ROOT_PATH . '/includes/autoload.php';
}

use Sciecola\Cache\CacheMigrator;
use Sciecola\Sdg\CrawlQueue;
use Sciecola\Sdg\CrawlRunner;

const CQ_TIME_BUDGET  = 20.0;  // detik per permintaan "process"

function cq_respond(array $payload, int $code = 200): void
{
    while (ob_get_level()) {
        ob_end_clean();
    }
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ── Autentikasi admin ────────────────────────────────────────────────────────
// Akun admin yang login, atau header X-Admin-Token (= ADMIN_TOOL_TOKEN di .env).
\Sciecola\Auth\AdminGuard::require();

// ── Input ────────────────────────────────────────────────────────────────────
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$body   = [];
if ($method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($body)) {
        $body = $_POST;
    }
}
$action = (string) ($body['action'] ?? $_GET['action'] ?? 'status');

if (in_array($action, ['enqueue', 'process', 'clear_finished', 'retry'], true) && $method !== 'POST') {
    cq_respond(['status' => 'error', 'message' => "Aksi '{$action}' harus memakai POST."], 405);
}

// ── Penyimpanan & pemrosesan antrean ─────────────────────────────────────────
// Logika pemrosesan ada di src/Sdg/CrawlRunner.php, dipakai bersama cron aplikasi
// (src/Sdg/AppCron.php). Antrean juga dikerjakan otomatis oleh cron aplikasi.

function cq_read(): array
{
    return CrawlQueue::read();
}

function cq_write(array $queue): void
{
    CrawlQueue::write($queue);
}

function cq_counts(array $queue): array
{
    return CrawlRunner::counts($queue);
}

// ── Aksi ─────────────────────────────────────────────────────────────────────
switch ($action) {

    case 'status':
        cq_respond(['status' => 'success'] + cq_counts(cq_read()));

    case 'list':
        $queue  = cq_read();
        $filter = (string) ($_GET['status'] ?? '');
        if ($filter !== '') {
            $queue = array_values(array_filter($queue, static fn ($j) => ($j['status'] ?? '') === $filter));
        }
        cq_respond(['status' => 'success', 'total' => count($queue), 'jobs' => array_slice($queue, 0, 100)]);

    case 'enqueue':
        $raw  = trim((string) ($body['identifier'] ?? ''));
        $type = (string) ($body['type'] ?? '');
        if ($type === '') {
            $type = preg_match('/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i', $raw) ? 'orcid' : 'doi';
        }
        if ($type === 'orcid') {
            if (!preg_match('/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i', $raw, $m)) {
                cq_respond(['status' => 'error', 'message' => 'Format ORCID tidak valid (XXXX-XXXX-XXXX-XXXX).'], 400);
            }
            $identifier = strtoupper($m[1]);
            if (!\Sciecola\Support\Orcid::valid($identifier)) {
                cq_respond(['status' => 'error', 'message' => "ORCID {$identifier} tidak valid: digit pemeriksa (karakter terakhir) tidak cocok."], 400);
            }
        } elseif ($type === 'doi') {
            $identifier = CacheMigrator::normalizeDoi($raw);
            if ($identifier === '') {
                cq_respond(['status' => 'error', 'message' => 'Format DOI tidak valid (harus diawali 10.).'], 400);
            }
        } else {
            cq_respond(['status' => 'error', 'message' => "Tipe '{$type}' tidak didukung. Gunakan orcid atau doi."], 400);
        }

        $r = CrawlQueue::enqueue($type, $identifier, (int) ($body['priority'] ?? 5));
        cq_respond([
            'status'    => 'success',
            'duplicate' => $r['duplicate'],
            'job_id'    => $r['job_id'],
            'message'   => $r['duplicate']
                ? "{$identifier} sudah ada di antrean."
                : strtoupper($type) . " {$identifier} ditambahkan ke antrean.",
        ]);

    case 'process':
        @set_time_limit(120);
        // Cron aplikasi bisa sedang memegang antrean; tunggu sampai putarannya selesai.
        if (!CrawlRunner::acquire(CQ_TIME_BUDGET + 10)) {
            cq_respond(['status' => 'error', 'message' => 'Antrean sedang diproses oleh cron aplikasi. Coba lagi sebentar.'], 409);
        }
        try {
            $run = CrawlRunner::process(CQ_TIME_BUDGET);
        } catch (Throwable $e) {
            CrawlRunner::release();
            cq_respond(['status' => 'error', 'message' => 'Tidak bisa memulai proses: ' . $e->getMessage()], 503);
        }
        CrawlRunner::release();
        $touched = $run['touched'];
        $queue   = cq_read();

        $counts    = cq_counts($queue);
        $remaining = $counts['pending'] + $counts['running'];
        $done      = count(array_filter($touched, static fn ($t) => $t['status'] === 'completed'));
        $failed    = count(array_filter($touched, static fn ($t) => $t['status'] === 'failed'));
        // "Diproses" dulu terbaca seolah selesai. Pesan kini membedakan pekerjaan yang dilanjutkan
        // (belum tuntas), yang selesai, dan isi antrean (berjalan = sedang dikerjakan bertahap).
        $parts = [];
        if ($touched === []) {
            $parts[] = 'Tidak ada pekerjaan yang diproses.';
        } else {
            $parts[] = $done > 0
                ? sprintf('%d pekerjaan selesai pada putaran ini.', $done)
                : 'Belum ada pekerjaan yang selesai pada putaran ini.';
            $continued = count($touched) - $done - $failed;
            if ($continued > 0) $parts[] = sprintf('%d pekerjaan dilanjutkan (belum tuntas).', $continued);
            if ($failed > 0) $parts[] = sprintf('%d pekerjaan gagal.', $failed);
        }
        $parts[] = sprintf('Antrean: %d berjalan, %d menunggu, %d selesai, %d gagal.',
            $counts['running'], $counts['pending'], $counts['completed'], $counts['failed']);
        cq_respond([
            'status'    => 'success',
            'message'   => implode(' ', $parts),
            'jobs'      => $touched,
            'remaining' => $remaining,
            'done'      => $remaining === 0,
        ] + $counts);

    case 'retry':
        // Pekerjaan gagal dikembalikan ke antrean (status pending) dan dipindahkan ke ujung
        // antrean agar dicek ulang setelah yang sudah menunggu. Progres dan hasil yang sudah
        // tersimpan dipertahankan, sehingga ORCID dilanjutkan dari offset terakhir; pesan
        // error lama disimpan di last_error dan percobaan dihitung ulang dari nol.
        $id     = trim((string) ($body['id'] ?? ''));
        $queue  = cq_read();
        $keep   = [];
        $moved  = [];
        $now    = date('c');
        foreach ($queue as $job) {
            $match = ($job['status'] ?? '') === 'failed' && ($id === '' || (string) ($job['id'] ?? '') === $id);
            if (!$match) {
                $keep[] = $job;
                continue;
            }
            $job['last_error'] = $job['error'] ?? null;
            $job['error']      = null;
            $job['status']     = 'pending';
            $job['attempts']   = 0;
            $job['retries']    = (int) ($job['retries'] ?? 0) + 1;
            $job['retried_at'] = $now;
            $job['updated_at'] = $now;
            $job['eta_seconds'] = null;
            unset($job['failed_at']);
            $moved[] = $job;
        }
        if ($id !== '' && $moved === []) {
            cq_respond(['status' => 'error', 'message' => "Pekerjaan {$id} tidak ditemukan atau tidak berstatus gagal."], 404);
        }
        cq_write(array_merge($keep, $moved));
        $n = count($moved);
        cq_respond(['status' => 'success', 'retried' => $n,
            'message' => $n === 0 ? 'Tidak ada pekerjaan gagal.'
                : ($n === 1 ? "{$moved[0]['identifier']} dikembalikan ke antrean." : "{$n} pekerjaan gagal dikembalikan ke antrean.")]);

    case 'clear_finished':
        $queue = cq_read();
        $keep  = array_values(array_filter($queue, static fn ($j) => !in_array($j['status'] ?? '', ['completed', 'failed'], true)));
        cq_write($keep);
        cq_respond(['status' => 'success', 'removed' => count($queue) - count($keep),
            'message' => (count($queue) - count($keep)) . ' pekerjaan selesai/gagal dihapus dari daftar.']);

    default:
        cq_respond(['status' => 'error', 'message' => "Aksi tidak dikenal: {$action}"], 400);
}
