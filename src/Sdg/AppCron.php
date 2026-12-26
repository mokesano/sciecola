<?php

declare(strict_types=1);

namespace Sciecola\Sdg;

use Throwable;

/**
 * @file src/Sdg/AppCron.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Cron aplikasi (bukan cron server): dipicu oleh kunjungan lewat api/wrapper/app_cron.php,
 *        dan bisa dijalankan admin dari halaman Admin → Cron Aplikasi (api/wrapper/cron_admin.php).
 *
 * Paling sering sekali per INTERVAL detik untuk seluruh pengunjung, satu putaran berisi:
 *   sweep       analisis profil yang terhenti (halaman ditutup, proses server habis) dititipkan
 *               ke antrean crawl dengan offset terakhirnya (ProfileAnalysis::sweep())
 *   queue       antrean crawl satu putaran (CrawlRunner::process()), sama seperti tombol
 *               "Proses Antrian Sekarang" di Admin; dilewati bila admin sedang memproses.
 *               Pekerjaan ORCID dipindahkan ke harvester sangia-apis bila tersedia
 *               (CrawlQueue::forwardToHarvester), jadi Sciecola tidak merayapi ORCID sendiri.
 *   harvest     pemantau harvester sangia-apis (harvest_jobs/harvest_runs) dan pemicu cadangan
 *               terakhir bila harvester tidak berjalan (HarvestBridge::step)
 *
 * Bila harvester sangia-apis aktif (tabel harvest_jobs ada), tugas pengayaan bergiliran
 * (citations, citing, journals, issn, researchers — juga expand, affiliations, ror) TIDAK dikerjakan Sciecola:
 * semuanya dikerjakan harvester. Sciecola hanya memantaunya (Admin → Cron Aplikasi menampilkan
 * hasil tiap tugas dari harvest_runs), dan "Jalankan" per tugas memicu harvester untuk tugas itu.
 *   lalu satu tugas pengayaan bergiliran (tugas tanpa pekerjaan dilewati ke berikutnya):
 *   citations   kutipan, referensi, halaman pertama pengutip tiap artikel (CitationEnricher →
 *               sangia-apis POST /api/v1/citation/batch)
 *   citing      halaman pengutip berikutnya sampai lengkap, tanpa batas (CitationEnricher::
 *               stepCiting → GET /api/v1/citation/citing)
 *   journals    metrik Scopus & SINTA tiap jurnal ber-ISSN (JournalMetrics)
 *   issn        ISSN jurnal dari Crossref (IssnResolver) — syarat metrik jurnal
 *   researchers profil Scopus/SINTA peneliti (ResearcherSources::step)
 * Semua hasil langsung disimpan ke database; tidak ada cache berkas.
 *
 * Status ringkas (giliran berikutnya, kunci putaran, hasil terakhir per tugas):
 * cache/background/app_cron.json. Riwayat tiap putaran: tabel app_cron_runs (AppCronLog).
 */
final class AppCron
{
    public const INTERVAL = 60;
    public const BUDGET   = 20.0;
    /** Waktu untuk pengayaan per putaran (satu panggilan citation/batch bisa ±20–60 detik). */
    public const ENRICH_BUDGET = 60.0;
    /** Putaran yang masih berjalan dianggap selesai/terhenti setelah ini. */
    private const MAX_RUN = 240;
    /** Urutan giliran; kutipan & pengutip lanjutan mendapat lebih banyak giliran (pekerjaan terbanyak). */
    public const TASKS = ['citations', 'citing', 'journals', 'citations', 'issn', 'citing', 'citations', 'researchers'];
    /** Semua tugas yang dikenal (untuk halaman admin & "Jalankan sekarang"). */
    public const ALL_TASKS = ['sweep', 'queue', 'harvest', 'citations', 'citing', 'expand', 'journals', 'issn', 'researchers', 'affiliations', 'ror'];
    /** Tugas yang dijalankan setiap putaran (bukan bergiliran). */
    public const EVERY_ROUND = ['sweep', 'queue', 'harvest'];

    public static function file(): string
    {
        $root = defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2);
        return $root . '/cache/background/app_cron.json';
    }

    public static function state(): array
    {
        $d = json_decode((string) @file_get_contents(self::file()), true);
        return is_array($d) ? $d : [];
    }

    /**
     * Ambil kunci putaran (atomik). $force = admin: abaikan INTERVAL, tetapi tetap tidak
     * bersamaan dengan putaran lain yang masih berjalan.
     */
    private static function claim(bool $force): bool
    {
        $file = self::file();
        if (!is_dir(dirname($file))) {
            @mkdir(dirname($file), 0750, true);
        }
        $fh = @fopen($file, 'c+');
        if ($fh === false) {
            return false;
        }
        try {
            if (!flock($fh, LOCK_EX | ($force ? 0 : LOCK_NB))) {
                return false;
            }
            $d = json_decode((string) stream_get_contents($fh), true);
            $d = is_array($d) ? $d : [];
            if (!$force && time() - (int) ($d['last_run'] ?? 0) < self::INTERVAL) {
                return false;
            }
            if ((int) ($d['running_until'] ?? 0) > time()) {
                return false; // putaran sebelumnya (pengayaan panjang) belum selesai
            }
            $d['last_run'] = time();
            $d['running_until'] = time() + self::MAX_RUN;
            $d['last_run_at'] = date('c');
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, (string) json_encode($d, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
            return true;
        } finally {
            flock($fh, LOCK_UN);
            fclose($fh);
        }
    }

    private static function record(array $info, array $taskResults): void
    {
        $d = array_merge(self::state(), $info);
        $last = (array) ($d['tasks'] ?? []);
        foreach ($taskResults as $task => $r) {
            $prev = (array) ($last[$task] ?? []);
            $last[$task] = ['at' => date('c'), 'result' => $r];
            // hasil terakhir yang benar-benar bekerja tetap disimpan walau putaran berikutnya kosong
            if (!empty($r['ran']) || !empty($r['error'])) {
                $last[$task] += ['worked_at' => date('c'), 'worked' => $r];
            } elseif (isset($prev['worked_at'])) {
                $last[$task] += ['worked_at' => $prev['worked_at'], 'worked' => $prev['worked'] ?? null];
            }
        }
        $d['tasks'] = $last;
        @file_put_contents(self::file(), (string) json_encode($d, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
    }

    /** Putaran dari kunjungan (dibatasi INTERVAL). */
    public static function tick(): array
    {
        return self::runRound(false, 'visitor');
    }

    /**
     * Satu putaran penuh: sweep, antrean, lalu satu tugas pengayaan bergiliran.
     * @return array{ran:bool, tasks?:array<string,array>, message?:?string, busy?:bool}
     */
    public static function runRound(bool $force, string $source): array
    {
        if (!self::claim($force)) {
            return ['ran' => false, 'busy' => $force];
        }
        $t0 = microtime(true);
        $started = date('Y-m-d H:i:s');
        $results = [];
        $msg = null;
        foreach (self::EVERY_ROUND as $task) {
            $results[$task] = self::runOne($task, self::BUDGET);
        }
        $next = (int) (self::state()['next_task'] ?? 0);
        try {
            // Perayapan pengayaan dikerjakan harvester sangia-apis bila tersedia; Sciecola hanya memantau.
            if (!self::harvesterActive()) {
                [$enrich, $next] = self::enrich($next, self::ENRICH_BUDGET);
                $results += $enrich;
            }
        } catch (Throwable $e) {
            $msg = mb_substr($e->getMessage(), 0, 300);
            error_log('[AppCron] enrich: ' . $e->getMessage());
        }
        return self::finish($t0, $started, $source, $results, $msg, ['next_task' => $next]);
    }

    /**
     * Satu tugas saja, dari admin ("Jalankan sekarang"). Tidak bersamaan dengan putaran lain.
     */
    public static function runTask(string $task, string $source = 'admin'): array
    {
        if (!in_array($task, self::ALL_TASKS, true)) {
            return ['ran' => false, 'error' => 'Tugas tidak dikenal: ' . $task];
        }
        if (!self::claim(true)) {
            return ['ran' => false, 'busy' => true];
        }
        $t0 = microtime(true);
        $started = date('Y-m-d H:i:s');
        if (in_array($task, \Sciecola\Harvest\HarvestBridge::TASKS, true) && self::harvesterActive()) {
            // dikerjakan harvester: picu tugas itu di sangia-apis (jawaban 202, hasil terlihat di harvest_runs)
            $code = \Sciecola\Harvest\HarvestBridge::trigger($task);
            $results = [$task => ['ran' => true, 'delegated' => true, 'triggered' => $code === 202, 'http' => $code]
                + ($code === 202 ? [] : ['error' => 'Pemicu harvester Sangia APIs gagal (HTTP ' . $code . ')'])];
        } else {
            $results = [$task => self::runOne($task, self::ENRICH_BUDGET)];
        }
        return self::finish($t0, $started, $source, $results, null, []);
    }

    /** Harvester sangia-apis tersedia (tabel harvest_jobs ada di database bersama). */
    public static function harvesterActive(): bool
    {
        try {
            return \Sciecola\Harvest\HarvestBridge::available(\Sciecola\Database\Db::pdo());
        } catch (Throwable) {
            return false;
        }
    }

    private static function finish(float $t0, string $started, string $source, array $results, ?string $msg, array $extra): array
    {
        $ms = (int) round((microtime(true) - $t0) * 1000);
        foreach ($results as $r) {
            if (!empty($r['error']) && $msg === null) {
                $msg = mb_substr((string) $r['error'], 0, 300);
            }
        }
        self::record($extra + [
            'last_finished_at' => date('c'),
            'last_ms'          => $ms,
            'last_message'     => $msg,
            'last_source'      => $source,
            'running_until'    => 0,
        ], $results);
        AppCronLog::add($started, $ms, $source, $results, $msg);
        return ['ran' => true, 'tasks' => $results, 'message' => $msg, 'ms' => $ms];
    }

    /** Menjalankan satu tugas; tidak pernah melempar. */
    private static function runOne(string $task, float $budget): array
    {
        $t = microtime(true);
        try {
            $r = match ($task) {
                'sweep' => (static function (): array {
                    $n = ProfileAnalysis::sweep();
                    return ['ran' => $n > 0, 'moved' => $n];
                })(),
                'queue' => (static function () use ($budget): array {
                    if (!CrawlRunner::acquire(0.0)) {
                        return ['ran' => false, 'skipped' => 'admin sedang memproses antrean'];
                    }
                    try {
                        $forwarded = CrawlQueue::forwardToHarvester();
                        $c = CrawlRunner::counts(CrawlQueue::read());
                        if ($c['pending'] + $c['running'] === 0) {
                            return $forwarded > 0 ? ['ran' => true, 'forwarded' => $forwarded] : ['ran' => false];
                        }
                        $res = CrawlRunner::process(min(self::BUDGET, $budget));
                        $done = count(array_filter($res['touched'], static fn ($j) => $j['status'] === 'completed'));
                        return ['ran' => true, 'jobs' => count($res['touched']), 'completed' => $done]
                            + array_intersect_key($res['counts'], ['pending' => 1, 'running' => 1, 'failed' => 1]);
                    } finally {
                        CrawlRunner::release();
                    }
                })(),
                'harvest' => (static function (): array {
                    $pdo = \Sciecola\Database\Connection::reconnect()->getPdo();
                    return \Sciecola\Harvest\HarvestBridge::step($pdo);
                })(),
                default => self::enrichTask($task, $budget),
            };
        } catch (Throwable $e) {
            $r = ['ran' => true, 'error' => mb_substr($e->getMessage(), 0, 300)];
            error_log('[AppCron] ' . $task . ': ' . $e->getMessage());
        }
        $r['ms'] ??= (int) round((microtime(true) - $t) * 1000);
        return $r;
    }

    private static function enrichTask(string $task, float $left): array
    {
        $pdo = \Sciecola\Database\Connection::reconnect()->getPdo();
        \Sciecola\Database\Db::use($pdo);
        return match ($task) {
            'citations'   => (new \Sciecola\Citation\CitationEnricher($pdo))->step(),
            'citing'      => (new \Sciecola\Citation\CitationEnricher($pdo))->stepCiting(min(40.0, $left)),
            'journals'    => (new \Sciecola\Journal\JournalMetrics($pdo))->step(min(30.0, $left)),
            'issn'        => (static function () use ($pdo, $left): array {
                $res = new \Sciecola\Journal\IssnResolver($pdo);
                if ($res->pendingCount() === 0) {
                    return ['ran' => false];
                }
                return ['ran' => true] + $res->fill(10, min(20.0, $left));
            })(),
            'researchers' => \Sciecola\Researcher\ResearcherSources::step($pdo, min(30.0, $left)),
            'expand', 'affiliations', 'ror' => ['ran' => false, 'skipped' => 'hanya dikerjakan harvester Sangia APIs'],
        };
    }

    /**
     * Tugas pengayaan bergiliran, mulai dari giliran ke-$start. Tugas yang tidak punya
     * pekerjaan (ran = false) dilewati ke tugas berikutnya selama waktu masih ada.
     * @return array{0:array<string,array>,1:int} [hasil per tugas, giliran berikutnya]
     */
    public static function enrich(int $start, float $budget): array
    {
        $tasks = self::TASKS;
        $i = $start >= 0 && $start < count($tasks) ? $start : 0;
        $deadline = microtime(true) + $budget;
        $done = [];
        for ($n = 0; $n < count($tasks); $n++) {
            $task = $tasks[($i + $n) % count($tasks)];
            $left = $deadline - microtime(true);
            if ($left < 5) {
                break;
            }
            if (isset($done[$task])) {
                continue; // sudah dicoba di putaran ini dan tidak ada pekerjaan
            }
            $r = self::runOne($task, $left);
            $done[$task] = $r;
            if (!empty($r['ran'])) {
                // tugas ini bekerja: putaran berikutnya mulai dari tugas sesudahnya
                return [$done, ($i + $n + 1) % count($tasks)];
            }
        }
        return [$done, ($i + 1) % count($tasks)];
    }
}
