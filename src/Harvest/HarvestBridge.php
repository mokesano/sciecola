<?php

declare(strict_types=1);

namespace Sciecola\Harvest;

use PDO;
use Throwable;

/**
 * @file src/Harvest/HarvestBridge.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Penghubung Sciecola ↔ harvester sangia-apis (wizdam-apis/src/Harvest).
 *
 * Semua perayapan (ORCID, Scopus Author ID, kutipan, referensi, pengutip, metrik jurnal, ISSN,
 * profil Scopus/SINTA) dikerjakan sangia-apis, bukan Sciecola. Sciecola hanya
 *   - mencatat permintaan ke tabel harvest_jobs (database bersama) — enqueue();
 *   - memantau antrean, riwayat putaran (harvest_runs) dan hasil tiap tugas untuk
 *     Admin → Cron Aplikasi — status(), taskResults();
 *   - menjadi pemicu prioritas 3 (bergantung pada pengunjung): bila harvester tidak berjalan lebih
 *     dari FALLBACK_AFTER detik, cron aplikasi memanggil GET /api/v1/harvest/tick dengan header
 *     X-Harvest-Key = HARVEST_TICK_SECRET (nama & nilai sama dengan .env sangia-apis) dan
 *     X-Harvest-Trigger: sciecola. Bila HARVEST_TICK_SECRET belum diisi di Sciecola, dipakai
 *     POST /api/v1/harvest/run dengan SANGIA_API_KEY.
 * Tiga prioritas pemicu: 1 Cron Jobs cPanel (bin/harvest.php) → 2 pemicu eksternal tiap 5 menit
 * (cron-job.org/UptimeRobot ke /api/v1/harvest/tick) → 3 cron aplikasi Sciecola. sangia-apis
 * menunda pemicu yang lebih rendah bila yang lebih tinggi sedang aktif (Harvester::shouldDefer).
 *
 * Tabel harvest_* dibuat oleh sangia-apis (HarvestSchema). Selama tabel itu belum ada
 * (sangia-apis versi lama / belum pernah dijalankan), available() = false dan Sciecola memakai
 * antrean lokal seperti sebelumnya.
 */
final class HarvestBridge
{
    public const JOBS = 'harvest_jobs';
    public const RUNS = 'harvest_runs';
    /** Pemicu cadangan dipakai bila putaran terakhir lebih tua dari ini (detik). */
    public const FALLBACK_AFTER = 900;
    /** Tugas pengayaan yang dikerjakan harvester (Sangia\Api\Harvest\Harvester::ALL_TASKS). */
    public const TASKS = ['citations', 'citing', 'expand', 'journals', 'issn', 'researchers', 'affiliations', 'ror'];

    private static ?bool $available = null;

    public static function available(?PDO $pdo): bool
    {
        if ($pdo === null) {
            return false;
        }
        if (self::$available !== null) {
            return self::$available;
        }
        try {
            $pdo->query('SELECT 1 FROM ' . self::JOBS . ' WHERE 1 = 0');
            return self::$available = true;
        } catch (Throwable) {
            return self::$available = false;
        }
    }

    /**
     * Mencatat permintaan perayapan ORCID; pekerjaan pending/running yang sama tidak digandakan
     * (prioritasnya dinaikkan bila perlu). Aturan sama dengan HarvestQueue::enqueue di sangia-apis.
     * @param 'new'|'full' $mode full = klasifikasi ulang semua karya
     * @return array{id:int,duplicate:bool}
     */
    public static function enqueue(PDO $pdo, string $orcid, int $priority = 5, string $source = 'sciecola', string $mode = 'new'): array
    {
        $orcid = strtoupper(trim($orcid));
        if (!\Sciecola\Support\Orcid::valid($orcid)) {
            throw new \InvalidArgumentException('ORCID tidak valid: ' . $orcid);
        }
        $priority = max(0, min(10, $priority));
        $now = date('Y-m-d H:i:s');
        $st = $pdo->prepare('SELECT id, priority FROM ' . self::JOBS . "
            WHERE job_type = 'orcid' AND identifier = ? AND status IN ('pending', 'running') ORDER BY id LIMIT 1");
        $st->execute([$orcid]);
        if ($row = $st->fetch(PDO::FETCH_ASSOC)) {
            if ($priority > (int) $row['priority']) {
                $pdo->prepare('UPDATE ' . self::JOBS . ' SET priority = ?, updated_at = ? WHERE id = ?')->execute([$priority, $now, (int) $row['id']]);
            }
            return ['id' => (int) $row['id'], 'duplicate' => true];
        }
        $progress = $mode === 'full' ? json_encode(['mode' => 'full']) : null;
        $pdo->prepare('INSERT INTO ' . self::JOBS . "
            (job_type, identifier, priority, status, attempts, source, progress_json, created_at, updated_at)
            VALUES ('orcid', ?, ?, 'pending', 0, ?, ?, ?, ?)")
            ->execute([$orcid, $priority, mb_substr($source, 0, 40), $progress, $now, $now]);
        return ['id' => (int) $pdo->lastInsertId(), 'duplicate' => false];
    }

    /** Pekerjaan pending/running untuk ORCID ini, atau null. */
    public static function active(PDO $pdo, string $orcid): ?array
    {
        if (!self::available($pdo)) {
            return null;
        }
        $st = $pdo->prepare('SELECT id, status, priority, progress_json, result_json, error, created_at, updated_at FROM ' . self::JOBS . "
            WHERE job_type = 'orcid' AND identifier = ? AND status IN ('pending', 'running') ORDER BY id DESC LIMIT 1");
        $st->execute([strtoupper(trim($orcid))]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row ? self::publicJob($row) : null;
    }

    /** Ringkasan untuk halaman admin: jumlah per status, putaran terakhir, riwayat & pekerjaan aktif. */
    public static function status(PDO $pdo, int $runs = 20, int $jobs = 30): array
    {
        if (!self::available($pdo)) {
            return ['available' => false, 'fallbackConfigured' => self::tickSecret() !== '' || \Sciecola\Integration\SangiaApiClient::configured()];
        }
        $counts = ['pending' => 0, 'running' => 0, 'completed' => 0, 'failed' => 0];
        foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM ' . self::JOBS . ' GROUP BY status')->fetchAll(PDO::FETCH_ASSOC) as $r) {
            if (isset($counts[$r['status']])) $counts[$r['status']] = (int) $r['n'];
        }
        $recent = [];
        foreach ($pdo->query('SELECT id, trigger_by, started_at, finished_at, duration_ms, jobs, summary_json, message FROM ' . self::RUNS
                . ' ORDER BY id DESC LIMIT ' . max(1, min(200, $runs)))->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $sum = json_decode((string) ($r['summary_json'] ?? ''), true) ?: [];
            unset($r['summary_json']);
            $r['refresh_enqueued'] = (int) ($sum['refresh_enqueued'] ?? 0) + (int) ($sum['scopus_enqueued'] ?? 0);
            $r['discovered'] = (int) ($sum['discovered'] ?? 0);
            $r['jobsDone'] = array_map(static fn ($j) => array_intersect_key((array) $j, array_flip(['id', 'type', 'identifier', 'status', 'offset', 'total', 'advanced', 'error', 'ms'])), (array) ($sum['jobs'] ?? []));
            $r['tasksDone'] = array_map(static fn ($t) => array_intersect_key((array) $t, array_flip(['ran', 'error', 'skipped', 'ms'])), (array) ($sum['tasks'] ?? []));
            $recent[] = $r;
        }
        $list = [];
        foreach ($pdo->query('SELECT id, job_type, identifier, priority, status, attempts, source, requested_by, progress_json, result_json, error, created_at, updated_at, finished_at FROM '
                . self::JOBS . " ORDER BY CASE status WHEN 'running' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, priority DESC, id DESC LIMIT " . max(1, min(200, $jobs)))->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $list[] = self::publicJob($row);
        }
        $since = date('Y-m-d H:i:s', time() - 86400);
        $st = $pdo->prepare('SELECT COUNT(*) FROM ' . self::JOBS . " WHERE status = 'completed' AND finished_at > ?");
        $st->execute([$since]);
        $last = $recent[0] ?? null;
        return [
            'available'          => true,
            'counts'             => $counts,
            'completed24h'       => (int) $st->fetchColumn(),
            'lastRun'            => $last,
            'lastRunAge'         => $last ? time() - (int) strtotime((string) ($last['finished_at'] ?? $last['started_at'])) : null,
            'runs'               => $recent,
            'jobs'               => $list,
            'fallbackConfigured' => self::tickSecret() !== '' || \Sciecola\Integration\SangiaApiClient::configured(),
            'fallbackAfter'      => self::FALLBACK_AFTER,
        ];
    }

    /**
     * Tugas "harvest" cron aplikasi: memantau harvester dan, bila perlu, memicunya (cadangan).
     * Tidak merayapi apa pun di Sciecola.
     */
    public static function step(PDO $pdo): array
    {
        if (!self::available($pdo)) {
            // Tabel harvest_* dibuat sangia-apis pada putaran pertamanya: picu sekali per FALLBACK_AFTER
            // agar harvester mulai walau Cron Jobs cPanel / pemicu eksternal belum dipasang.
            $f = (defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2)) . '/cache/background/harvest_trigger.json';
            $last = (int) (json_decode((string) @file_get_contents($f), true)['at'] ?? 0);
            if (time() - $last < self::FALLBACK_AFTER || (self::tickSecret() === '' && !\Sciecola\Integration\SangiaApiClient::configured())) {
                return ['ran' => false, 'skipped' => 'Harvester Sangia APIs belum pernah berjalan (tabel harvest_jobs belum ada)'];
            }
            @file_put_contents($f, json_encode(['at' => time()]), LOCK_EX);
            $code = self::trigger();
            return ['ran' => true, 'triggered' => $code === 202, 'http' => $code]
                + (in_array($code, [200, 202], true) ? [] : ['error' => 'Harvester Sangia APIs belum aktif dan pemicu Sciecola gagal (HTTP ' . $code . ')']);
        }
        $st = $pdo->query('SELECT MAX(COALESCE(finished_at, started_at)) FROM ' . self::RUNS);
        $lastAt = $st ? $st->fetchColumn() : null;
        $age = $lastAt ? time() - (int) strtotime((string) $lastAt) : null;
        $pending = (int) $pdo->query('SELECT COUNT(*) FROM ' . self::JOBS . " WHERE status IN ('pending', 'running')")->fetchColumn();
        $out = ['pending' => $pending, 'last_run_age' => $age];
        // Tugas pengayaan harvester (kutipan, jurnal, …) selalu punya pekerjaan, jadi yang menentukan
        // hanyalah apakah harvester berjalan sendiri (cron server / pemicu eksternal).
        if ($age !== null && $age < self::FALLBACK_AFTER) {
            return ['ran' => false] + $out;
        }
        $code = self::trigger();
        return ['ran' => true, 'triggered' => $code === 202, 'http' => $code] + $out
            + (in_array($code, [200, 202], true) ? [] : ['error' => 'Harvester Sangia APIs tidak berjalan ' . ($age === null ? 'sama sekali' : 'sejak ' . round($age / 60) . ' menit')
                . ' dan pemicu Sciecola gagal (HTTP ' . $code . ')']);
    }

    /**
     * Pemicu prioritas 3. Dengan HARVEST_TICK_SECRET: GET /api/v1/harvest/tick (X-Harvest-Key,
     * X-Harvest-Trigger: sciecola, X-Harvest-Task bila $task). Tanpa kunci itu: POST /api/v1/harvest/run
     * dengan SANGIA_API_KEY. sangia-apis menjawab 202 (dikerjakan) atau 200 "deferred" (ditunda
     * karena cron server / pemicu eksternal sedang aktif).
     * @return int kode HTTP (0 = tidak terjangkau / belum dikonfigurasi)
     */
    public static function trigger(?string $task = null): int
    {
        $secret = self::tickSecret();
        if ($secret !== '') {
            $headers = ['Accept: application/json', 'X-Harvest-Key: ' . $secret, 'X-Harvest-Trigger: sciecola'];
            if ($task !== null) {
                $headers[] = 'X-Harvest-Task: ' . $task;
            }
            $ch = curl_init(rtrim(\Sciecola\Integration\SangiaApiClient::base(), '/') . '/api/v1/harvest/tick');
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT        => 10,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_HTTPHEADER     => $headers,
            ]);
            curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            return $code;
        }
        if (!\Sciecola\Integration\SangiaApiClient::configured()) {
            return 0;
        }
        $r = \Sciecola\Integration\SangiaApiClient::send('POST', '/api/v1/harvest/run', $task !== null ? ['task' => $task] : [], [], 10);
        return (int) ($r['code'] ?? 0);
    }

    /** HARVEST_TICK_SECRET dari .env Sciecola (nama & nilai sama dengan .env sangia-apis). */
    private static function tickSecret(): string
    {
        $v = (string) (getenv('HARVEST_TICK_SECRET') ?: ($_ENV['HARVEST_TICK_SECRET'] ?? ''));
        return strlen($v) >= 32 ? $v : '';
    }

    /**
     * Hasil terakhir tiap tugas harvester dari riwayat putaran (harvest_runs.summary_json):
     * [task => ['at' => waktu, 'result' => hasil, 'worked_at' => …, 'worked' => hasil yang bekerja]].
     */
    public static function taskResults(PDO $pdo, int $scan = 300): array
    {
        if (!self::available($pdo)) {
            return [];
        }
        $out = [];
        $rows = $pdo->query('SELECT started_at, finished_at, summary_json FROM ' . self::RUNS . ' ORDER BY id DESC LIMIT ' . max(1, min(2000, $scan)))->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $sum = json_decode((string) ($row['summary_json'] ?? ''), true);
            foreach ((array) ($sum['tasks'] ?? []) as $task => $res) {
                $at = (string) ($row['finished_at'] ?? $row['started_at']);
                $out[$task] ??= ['at' => $at, 'result' => $res];
                if (!isset($out[$task]['worked']) && (!empty($res['ran']) || !empty($res['error']))) {
                    $out[$task]['worked_at'] = $at;
                    $out[$task]['worked'] = $res;
                }
            }
        }
        return $out;
    }

    private static function publicJob(array $row): array
    {
        $p = json_decode((string) ($row['progress_json'] ?? ''), true) ?: [];
        $r = json_decode((string) ($row['result_json'] ?? ''), true) ?: [];
        unset($row['progress_json'], $row['result_json'], $p['stubs']);
        $row['progress'] = $p;
        $row['result'] = $r;
        foreach (['id', 'priority', 'attempts'] as $k) {
            if (isset($row[$k])) $row[$k] = (int) $row[$k];
        }
        return $row;
    }
}
