<?php
declare(strict_types=1);

/**
 * @file api/wrapper/cron_admin.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Admin → Cron Aplikasi: status, daftar tugas, riwayat putaran, dan "Jalankan sekarang".
 *
 *   GET  /api/cron_admin.php?action=status
 *   GET  /api/cron_admin.php?action=log[&limit=50&offset=0&status=ok|idle|error&task=citations]
 *   POST /api/cron_admin.php { "action": "run" }                       satu putaran penuh sekarang
 *   POST /api/cron_admin.php { "action": "run", "task": "citations" }  satu tugas sekarang
 *
 * Hanya admin (akun admin yang login atau header X-Admin-Token), lihat AdminGuard.
 * Logika cron: src/Sdg/AppCron.php; riwayat: src/Sdg/AppCronLog.php (tabel app_cron_runs).
 */

ob_start();
error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
if (!defined('DB_DATABASE')) require_once ROOT_PATH . '/config/config.php';
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Sdg\AppCron;
use Sciecola\Sdg\AppCronLog;

function ca_respond(array $payload, int $code = 200): void
{
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

\Sciecola\Auth\AdminGuard::require();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$body = [];
if ($method === 'POST') {
    $body = json_decode((string) file_get_contents('php://input'), true);
    $body = is_array($body) ? $body : $_POST;
}
$action = (string) ($body['action'] ?? $_GET['action'] ?? 'status');
if ($action === 'run' && $method !== 'POST') {
    ca_respond(['status' => 'error', 'message' => "Aksi 'run' harus memakai POST."], 405);
}

$pdo = \Sciecola\Database\Db::pdo();
if ($pdo === null) {
    ca_respond(['status' => 'error', 'message' => 'Database tidak tersedia'], 503);
}

/** Jalankan $fn; galat dicatat dan dikembalikan sebagai ['error' => …]. */
function ca_try(callable $fn): array
{
    try {
        return $fn();
    } catch (Throwable $e) {
        error_log('[cron_admin] ' . $e->getMessage());
        return ['error' => mb_substr($e->getMessage(), 0, 200)];
    }
}

/** Angka progres tiap tugas dari database / berkas antrean. */
function ca_task_stats(PDO $pdo): array
{
    \Sciecola\Citation\CitationSchema::ensure($pdo);
    $one = static function (string $sql, array $a = []) use ($pdo): int {
        $st = $pdo->prepare($sql);
        $st->execute($a);
        return (int) $st->fetchColumn();
    };

    $stats = [];
    $stats['sweep'] = ca_try(static function (): array {
        $running = array_filter(\Sciecola\Sdg\ProfileAnalysis::all(), static fn ($e) => ($e['status'] ?? '') === 'running');
        $open = array_filter($running, static fn ($e) => time() - (int) ($e['seen_at'] ?? 0) < \Sciecola\Sdg\ProfileAnalysis::PAGE_TIMEOUT);
        return ['running' => count($running), 'page_open' => count($open)];
    });
    $stats['queue'] = ca_try(static fn (): array => \Sciecola\Sdg\CrawlRunner::counts(\Sciecola\Sdg\CrawlQueue::read()));
    $stats['harvest'] = ca_try(static function () use ($pdo): array {
        $h = \Sciecola\Harvest\HarvestBridge::status($pdo, 1, 1);
        return empty($h['available']) ? ['available' => false] : ($h['counts'] + ['completed_24h' => $h['completed24h'], 'last_run_age' => $h['lastRunAge']]);
    });
    $cit = ca_try(static fn (): array => (new \Sciecola\Citation\CitationEnricher($pdo))->stats());
    $stats['citations'] = array_diff_key($cit, ['citing_pending' => 1]);
    $stats['citing'] = isset($cit['citing_pending']) ? ['pending' => $cit['citing_pending'], 'links' => $cit['links'] ?? 0] : $cit;
    $stats['journals'] = ca_try(static fn (): array => [
        'with_issn'        => $one('SELECT COUNT(*) FROM journals j WHERE (j.issn IS NOT NULL OR j.e_issn IS NOT NULL) AND EXISTS (SELECT 1 FROM publications p WHERE p.journal_id = j.id)'),
        'metrics_ok'       => $one("SELECT COUNT(*) FROM journals WHERE metrics_status = 'ok'"),
        'metrics_not_found'=> $one("SELECT COUNT(*) FROM journals WHERE metrics_status = 'not_found'"),
        'sinta_ok'         => $one("SELECT COUNT(*) FROM journals WHERE sinta_status = 'ok'"),
        'sinta_not_found'  => $one("SELECT COUNT(*) FROM journals WHERE sinta_status = 'not_found'"),
    ]);
    $stats['issn'] = ca_try(static fn (): array => [
        'pending' => (new \Sciecola\Journal\IssnResolver($pdo))->pendingCount(),
        'with_articles' => $one('SELECT COUNT(*) FROM journals j WHERE EXISTS (SELECT 1 FROM publications p WHERE p.journal_id = j.id)'),
    ]);
    $stats['expand'] = ca_try(static function () use ($one, $pdo): array {
        if (!\Sciecola\Harvest\HarvestBridge::available($pdo)) {
            return [];
        }
        try {
            return [
                'added'     => $one("SELECT COUNT(*) FROM harvest_seen_dois WHERE status = 'added'"),
                'not_found' => $one("SELECT COUNT(*) FROM harvest_seen_dois WHERE status = 'not_found'"),
            ];
        } catch (\Throwable) {
            return []; // tabel dibuat harvester saat tugas expand pertama berjalan
        }
    });
    // Afiliasi dari artikel & sinkronisasi ROR (tabel dibuat harvester saat pertama berjalan)
    $stats['affiliations'] = ca_try(static function () use ($one): array {
        try {
            return [
                'researchers'  => $one('SELECT COUNT(*) FROM researchers'),
                'from_article' => $one("SELECT COUNT(*) FROM researchers WHERE affiliation_source = 'article'"),
                'no_affil'     => $one('SELECT COUNT(*) FROM researchers WHERE institution_id IS NULL'),
                'checked'      => $one("SELECT COUNT(*) FROM affiliation_lookups WHERE status = 'ok'"),
            ];
        } catch (\Throwable) {
            return [];
        }
    });
    $stats['ror'] = ca_try(static function () use ($one): array {
        try {
            return [
                'institutions' => $one('SELECT COUNT(*) FROM institutions WHERE merged_into IS NULL'),
                'with_ror'     => $one('SELECT COUNT(*) FROM institutions WHERE merged_into IS NULL AND ror_id IS NOT NULL'),
                'merged'       => $one('SELECT COUNT(*) FROM institutions WHERE merged_into IS NOT NULL'),
                'not_found'    => $one("SELECT COUNT(*) FROM institutions WHERE merged_into IS NULL AND ror_status = 'not_found'"),
            ];
        } catch (\Throwable) {
            return [];
        }
    });
    $stats['researchers'] = ca_try(static fn (): array => [
        'profiles_ok'     => $one('SELECT COUNT(*) FROM ' . \Sciecola\Citation\CitationSchema::PROFILES . ' WHERE ok = 1'),
        'profiles_failed' => $one('SELECT COUNT(*) FROM ' . \Sciecola\Citation\CitationSchema::PROFILES . ' WHERE ok = 0'),
        'with_scopus'     => $one("SELECT COUNT(*) FROM researchers WHERE scopus_id IS NOT NULL AND scopus_id <> ''"),
    ]);
    return $stats;
}

switch ($action) {
    case 'status':
        $s = AppCron::state();
        $running = (int) ($s['running_until'] ?? 0) > time();
        $nextIn = max(0, AppCron::INTERVAL - (time() - (int) ($s['last_run'] ?? 0)));
        $rot = AppCron::TASKS;
        $tasks = [];
        $stats = ca_task_stats($pdo);
        // Tugas perayapan yang dikerjakan harvester sangia-apis: hasil terakhir dari harvest_runs
        $harvesterOn = \Sciecola\Harvest\HarvestBridge::available($pdo);
        $hres = $harvesterOn ? ca_try(static fn (): array => \Sciecola\Harvest\HarvestBridge::taskResults($pdo)) : [];
        foreach (AppCron::ALL_TASKS as $id) {
            $byHarvester = $harvesterOn && in_array($id, \Sciecola\Harvest\HarvestBridge::TASKS, true);
            if (in_array($id, ['expand', 'affiliations', 'ror'], true) && !$harvesterOn) {
                continue; // hanya ada di harvester
            }
            $last = $byHarvester ? ($hres[$id] ?? null) : ($s['tasks'][$id] ?? null);
            $tasks[] = [
                'id'         => $id,
                'kind'       => $byHarvester ? 'harvester' : (in_array($id, AppCron::EVERY_ROUND, true) ? 'every_round' : 'rotation'),
                'turns'      => count(array_keys($rot, $id, true)),
                'lastAt'     => $last['at'] ?? null,
                'lastResult' => $last['result'] ?? null,
                'workedAt'   => $last['worked_at'] ?? null,
                'worked'     => $last['worked'] ?? null,
                'stats'      => $stats[$id] ?? null,
            ];
        }
        ca_respond([
            'status' => 'success',
            'cron'   => [
                'interval'       => AppCron::INTERVAL,
                'lastRunAt'      => $s['last_run_at'] ?? null,
                'lastFinishedAt' => $s['last_finished_at'] ?? null,
                'lastMs'         => isset($s['last_ms']) ? (int) $s['last_ms'] : null,
                'lastMessage'    => $s['last_message'] ?? null,
                'lastSource'     => $s['last_source'] ?? null,
                'running'        => $running,
                'nextDueIn'      => $running ? null : $nextIn,
                'nextTask'       => $rot[(int) ($s['next_task'] ?? 0) % count($rot)] ?? null,
                'rotation'       => $rot,
                'apiConfigured'  => \Sciecola\Integration\SangiaApiClient::configured(),
                'finishRequest'  => function_exists('fastcgi_finish_request') || function_exists('litespeed_finish_request'),
            ],
            'summary' => ca_try(static fn (): array => AppCronLog::summary($pdo)),
            // Harvester sangia-apis (perayapan ORCID): antrean, putaran terakhir, riwayat, pekerjaan aktif
            'harvester' => ca_try(static fn (): array => \Sciecola\Harvest\HarvestBridge::status($pdo)),
            'tasks'   => $tasks,
            'time'    => date('c'),
        ]);

    case 'log':
        $status = in_array($_GET['status'] ?? '', ['ok', 'idle', 'error'], true) ? (string) $_GET['status'] : null;
        $task = in_array($_GET['task'] ?? '', AppCron::ALL_TASKS, true) ? (string) $_GET['task'] : null;
        $r = AppCronLog::recent($pdo, (int) ($_GET['limit'] ?? 50), (int) ($_GET['offset'] ?? 0), $status, $task);
        ca_respond(['status' => 'success'] + $r);

    case 'run':
        @set_time_limit(300);
        ignore_user_abort(true);
        if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
        $task = (string) ($body['task'] ?? '');
        $r = $task === '' ? AppCron::runRound(true, 'admin') : AppCron::runTask($task, 'admin');
        if (empty($r['ran'])) {
            $msg = !empty($r['busy']) ? 'Putaran cron lain sedang berjalan. Coba lagi sebentar.' : ($r['error'] ?? 'Tidak dijalankan.');
            ca_respond(['status' => 'error', 'message' => $msg], !empty($r['busy']) ? 409 : 400);
        }
        ca_respond(['status' => 'success'] + $r);

    default:
        ca_respond(['status' => 'error', 'message' => "Aksi tidak dikenal: {$action}"], 400);
}
