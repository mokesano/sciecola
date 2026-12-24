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
 *
 * Hanya admin (akun admin yang login atau header X-Admin-Token), lihat AdminGuard.
 *
 * Alur "process": mesin SDG lokal (api/sdgs/SDG_Classification_API.php) dijalankan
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
use Sciecola\Sdg\SdgEngine;

const CQ_BATCH_LIMIT  = 3;     // karya per langkah batch ORCID
const CQ_TIME_BUDGET  = 20.0;  // detik per permintaan "process"
const CQ_MAX_ATTEMPTS = 3;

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

if (in_array($action, ['enqueue', 'process', 'clear_finished'], true) && $method !== 'POST') {
    cq_respond(['status' => 'error', 'message' => "Aksi '{$action}' harus memakai POST."], 405);
}

// ── Penyimpanan antrean ──────────────────────────────────────────────────────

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
    $c = ['total' => count($queue), 'pending' => 0, 'running' => 0, 'completed' => 0, 'failed' => 0];
    foreach ($queue as $job) {
        $s = $job['status'] ?? 'pending';
        if (isset($c[$s])) {
            $c[$s]++;
        }
    }
    return $c;
}

// ── Mesin SDG & database ─────────────────────────────────────────────────────

function cq_pdo(): PDO
{
    return \Sciecola\Database\Connection::getInstance()->getPdo();
}

/**
 * Menyimpan hasil mesin ke database. Panggilan ORCID/Crossref di mesin SDG bisa memakan
 * puluhan detik; selama itu koneksi MySQL menganggur dan bisa diputus server (wait_timeout)
 * sehingga INSERT berikutnya gagal "2006 MySQL server has gone away". Koneksi diperiksa
 * dan dibuka ulang (beserta CacheMigrator-nya) tepat sebelum menyimpan.
 */
function cq_migrate(array $payload, string $label): array
{
    static $pdo = null;
    static $migrator = null;
    $conn = \Sciecola\Database\Connection::reconnect();
    if ($migrator === null || $pdo !== $conn->getPdo()) {
        $pdo      = $conn->getPdo();
        $migrator = new CacheMigrator($pdo, ROOT_PATH . '/cache');
        \Sciecola\Database\Db::use($pdo);
    }
    return $migrator->migrateData($payload, $label);
}

function cq_add_result(array &$job, array $migrated, bool $countPublications = true): void
{
    $job['result'] = $job['result'] ?? ['publications' => 0, 'sdg_rows' => 0, 'researchers' => 0];
    $keys = $countPublications ? ['publications', 'sdg_rows', 'researchers'] : ['sdg_rows', 'researchers'];
    foreach ($keys as $k) {
        $job['result'][$k] += (int) ($migrated['records'][$k] ?? 0);
    }
    if ($migrated['status'] === 'failed') {
        throw new RuntimeException('Gagal menyimpan ke database: ' . $migrated['message']);
    }
}

/**
 * Memajukan satu pekerjaan selama waktu masih tersedia.
 * @return bool true bila pekerjaan selesai (completed/failed)
 */
function cq_advance(array &$job, float $deadline): bool
{
    $id = (string) $job['identifier'];

    if ($job['type'] === 'doi') {
        $res = SdgEngine::doi($id);
        cq_add_result($job, cq_migrate($res, 'crawl:doi:' . $id));
        $job['status'] = 'completed';
        return true;
    }

    // ORCID: init sekali, lalu batch bertahap
    if (!isset($job['progress']['total'])) {
        $init = SdgEngine::orcidInit($id);
        // Daftar awal (stub) tidak dihitung: karya yang sama dihitung saat batch berSDG-nya tersimpan.
        cq_add_result($job, cq_migrate($init, 'crawl:orcid_init:' . $id), false);
        $job['progress'] = ['offset' => 0, 'total' => (int) ($init['total_works'] ?? 0)];
    }

    while ($job['progress']['offset'] < $job['progress']['total']) {
        if (microtime(true) > $deadline) {
            return false; // lanjutkan di panggilan berikutnya
        }
        $offset = (int) $job['progress']['offset'];
        $batch  = SdgEngine::orcidBatch($id, $offset, CQ_BATCH_LIMIT);
        cq_add_result($job, cq_migrate($batch, "crawl:orcid_batch:{$id}:{$offset}"));
        $next = (int) ($batch['next_offset'] ?? ($offset + CQ_BATCH_LIMIT));
        $job['progress']['offset'] = max($next, $offset + 1);
        $job['updated_at'] = date('c');
        if (!empty($batch['is_done'])) {
            break;
        }
    }

    $job['progress']['offset'] = $job['progress']['total'];
    $job['status'] = 'completed';
    return true;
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
        $deadline = microtime(true) + CQ_TIME_BUDGET;
        try {
            cq_pdo();
            SdgEngine::load();
        } catch (Throwable $e) {
            cq_respond(['status' => 'error', 'message' => 'Tidak bisa memulai proses: ' . $e->getMessage()], 503);
        }

        $queue   = cq_read();
        $touched = [];
        foreach ($queue as $i => &$job) {
            if (!in_array($job['status'] ?? '', ['pending', 'running'], true)) {
                continue;
            }
            if (microtime(true) > $deadline) {
                break;
            }
            $job['status']     = 'running';
            $job['updated_at'] = date('c');
            $job['started_at'] ??= date('c');
            cq_write($queue);
            $before = (int) ($job['progress']['offset'] ?? 0);
            $t0     = microtime(true);

            try {
                cq_advance($job, $deadline);
                $job['error'] = null;
            } catch (Throwable $e) {
                $job['attempts'] = (int) ($job['attempts'] ?? 0) + 1;
                $job['error']    = mb_substr($e->getMessage(), 0, 300);
                $job['status']   = $job['attempts'] >= CQ_MAX_ATTEMPTS ? 'failed' : 'pending';
            }
            // Waktu tugas dicatat di berkas antrean (tidak hilang saat halaman dimuat ulang):
            // mulai, selesai/gagal, lama kerja, jumlah putaran, dan riwayat 40 putaran terakhir.
            $now   = date('c');
            $ms    = (int) round((microtime(true) - $t0) * 1000);
            $after = (int) ($job['progress']['offset'] ?? 0);
            $adv   = max(0, $after - $before);
            $job['updated_at'] = $now;
            $job['rounds']     = (int) ($job['rounds'] ?? 0) + 1;
            $job['work_ms']    = (int) ($job['work_ms'] ?? 0) + $ms;
            $job['analyzed']   = (int) ($job['analyzed'] ?? 0) + $adv;
            if ($job['status'] === 'completed') $job['completed_at'] = $now;
            if ($job['status'] === 'failed') $job['failed_at'] = $now;
            $total = (int) ($job['progress']['total'] ?? 0);
            $rate  = $job['work_ms'] > 0 ? $job['analyzed'] / $job['work_ms'] : 0; // karya per milidetik kerja
            $job['eta_seconds'] = in_array($job['status'], ['running', 'pending'], true) && $rate > 0 && $total > $after
                ? (int) round(($total - $after) / $rate / 1000) : null;
            $job['history'] = array_slice(array_merge((array) ($job['history'] ?? []), [[
                'at' => $now, 'ms' => $ms, 'status' => $job['status'], 'offset' => $after, 'total' => $total,
                'advanced' => $adv, 'error' => $job['error'], 'attempts' => (int) ($job['attempts'] ?? 0),
                'result' => $job['status'] === 'completed' ? $job['result'] : null,
            ]]), -40);
            cq_write($queue);
            $touched[] = [
                'id'         => $job['id'],
                'identifier' => $job['identifier'],
                'status'     => $job['status'],
                'progress'   => $job['progress'],
                'advanced'   => $adv, // karya yang dianalisis putaran ini
                'at'         => $now,
                'round_ms'   => $ms,
                'started_at' => $job['started_at'],
                'completed_at' => $job['completed_at'] ?? null,
                'work_ms'    => $job['work_ms'],
                'rounds'     => $job['rounds'],
                'eta_seconds' => $job['eta_seconds'],
                'attempts'   => (int) ($job['attempts'] ?? 0),
                'max_attempts' => CQ_MAX_ATTEMPTS,
                'result'     => $job['result'],
                'error'      => $job['error'],
            ];
        }
        unset($job);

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

    case 'clear_finished':
        $queue = cq_read();
        $keep  = array_values(array_filter($queue, static fn ($j) => !in_array($j['status'] ?? '', ['completed', 'failed'], true)));
        cq_write($keep);
        cq_respond(['status' => 'success', 'removed' => count($queue) - count($keep),
            'message' => (count($queue) - count($keep)) . ' pekerjaan selesai/gagal dihapus dari daftar.']);

    default:
        cq_respond(['status' => 'error', 'message' => "Aksi tidak dikenal: {$action}"], 400);
}
