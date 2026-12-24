<?php

declare(strict_types=1);

namespace Sciecola\Sdg;

use RuntimeException;
use Sciecola\Cache\CacheMigrator;
use Throwable;

/**
 * @file src/Sdg/CrawlRunner.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Menjalankan antrean crawl (cache/crawl_queue.json) satu putaran.
 *
 * Dipindahkan dari api/wrapper/crawl_queue.php (aksi "process") agar dipakai bersama oleh:
 *   - tombol "Proses Antrian Sekarang" di Admin → Crawl Queue (api/wrapper/crawl_queue.php)
 *   - cron aplikasi (src/Sdg/AppCron.php, dipicu lewat api/wrapper/app_cron.php)
 * Logika per pekerjaan sama persis dengan sebelumnya. Kunci berkas (cache/crawl_runner.lock)
 * memastikan hanya satu proses yang mengerjakan antrean pada satu waktu.
 */
final class CrawlRunner
{
    public const BATCH_LIMIT  = 3;     // karya per langkah batch ORCID
    public const MAX_ATTEMPTS = 3;

    /** @var resource|null */
    private static $lock = null;

    private static function lockFile(): string
    {
        return dirname(CrawlQueue::file()) . '/crawl_runner.lock';
    }

    /**
     * Mengambil kunci antrean. $waitSeconds = 0 → tidak menunggu (cron); admin menunggu
     * sebentar bila cron sedang memegang kunci.
     */
    public static function acquire(float $waitSeconds = 0.0): bool
    {
        if (self::$lock !== null) {
            return true;
        }
        $dir = dirname(self::lockFile());
        if (!is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        $fh = @fopen(self::lockFile(), 'c');
        if ($fh === false) {
            return true; // tanpa berkas kunci tetap jalan (perilaku lama)
        }
        $until = microtime(true) + $waitSeconds;
        do {
            if (flock($fh, LOCK_EX | LOCK_NB)) {
                self::$lock = $fh;
                return true;
            }
            if ($waitSeconds <= 0) {
                break;
            }
            usleep(500000);
        } while (microtime(true) < $until);
        fclose($fh);
        return false;
    }

    public static function release(): void
    {
        if (self::$lock !== null) {
            flock(self::$lock, LOCK_UN);
            fclose(self::$lock);
            self::$lock = null;
        }
    }

    /** @return array{total:int,pending:int,running:int,completed:int,failed:int} */
    public static function counts(array $queue): array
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

    /**
     * Menyimpan hasil mesin ke database. Panggilan ORCID/Crossref di mesin SDG bisa memakan
     * puluhan detik; selama itu koneksi MySQL menganggur dan bisa diputus server (wait_timeout)
     * sehingga INSERT berikutnya gagal "2006 MySQL server has gone away". Koneksi diperiksa
     * dan dibuka ulang (beserta CacheMigrator-nya) tepat sebelum menyimpan.
     */
    public static function migrate(array $payload, string $label): array
    {
        static $pdo = null;
        static $migrator = null;
        $conn = \Sciecola\Database\Connection::reconnect();
        if ($migrator === null || $pdo !== $conn->getPdo()) {
            $pdo      = $conn->getPdo();
            $root     = defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2);
            $migrator = new CacheMigrator($pdo, $root . '/cache');
            \Sciecola\Database\Db::use($pdo);
        }
        return $migrator->migrateData($payload, $label);
    }

    private static function addResult(array &$job, array $migrated, bool $countPublications = true): void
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
    private static function advance(array &$job, float $deadline): bool
    {
        $id = (string) $job['identifier'];

        if ($job['type'] === 'doi') {
            $res = SdgEngine::doi($id);
            self::addResult($job, self::migrate($res, 'crawl:doi:' . $id));
            $job['status'] = 'completed';
            return true;
        }

        // ORCID: init sekali, lalu batch bertahap
        if (!isset($job['progress']['total'])) {
            $init = SdgEngine::orcidInit($id);
            // Daftar awal (stub) tidak dihitung: karya yang sama dihitung saat batch berSDG-nya tersimpan.
            self::addResult($job, self::migrate($init, 'crawl:orcid_init:' . $id), false);
            $job['progress'] = ['offset' => 0, 'total' => (int) ($init['total_works'] ?? 0)];
        }

        while ($job['progress']['offset'] < $job['progress']['total']) {
            if (microtime(true) > $deadline) {
                return false; // lanjutkan di panggilan berikutnya
            }
            $offset = (int) $job['progress']['offset'];
            $batch  = SdgEngine::orcidBatch($id, $offset, self::BATCH_LIMIT);
            self::addResult($job, self::migrate($batch, "crawl:orcid_batch:{$id}:{$offset}"));
            $next = (int) ($batch['next_offset'] ?? ($offset + self::BATCH_LIMIT));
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

    /**
     * Satu putaran: pekerjaan pending/running dikerjakan berurutan sampai $budget detik habis.
     * Pemanggil wajib memegang kunci (acquire()).
     *
     * @return array{touched:list<array>,counts:array}
     */
    public static function process(float $budget): array
    {
        $deadline = microtime(true) + $budget;
        \Sciecola\Database\Connection::getInstance()->getPdo();
        SdgEngine::load();

        // Urutan diambil di awal; tiap pekerjaan dibaca ulang dari berkas sebelum dikerjakan dan
        // digabungkan kembali sesudahnya, sehingga pekerjaan yang ditambahkan pihak lain selama
        // putaran berjalan (pengunjung profil, tombol Ulangi) tidak tertimpa.
        $ids = [];
        foreach (CrawlQueue::read() as $j) {
            if (in_array($j['status'] ?? '', ['pending', 'running'], true)) {
                $ids[] = (string) ($j['id'] ?? '');
            }
        }
        $touched = [];
        foreach ($ids as $jid) {
            if (microtime(true) > $deadline) {
                break;
            }
            $job = null;
            foreach (CrawlQueue::read() as $j) {
                if ((string) ($j['id'] ?? '') === $jid) {
                    $job = $j;
                    break;
                }
            }
            if ($job === null || !in_array($job['status'] ?? '', ['pending', 'running'], true)) {
                continue; // dihapus/diambil alih sejak putaran dimulai
            }
            $job['status']     = 'running';
            $job['updated_at'] = date('c');
            $job['started_at'] ??= date('c');
            CrawlQueue::write(self::mergeJob(CrawlQueue::read(), $job));
            $before = (int) ($job['progress']['offset'] ?? 0);
            $t0     = microtime(true);

            try {
                self::advance($job, $deadline);
                $job['error'] = null;
            } catch (Throwable $e) {
                $job['attempts'] = (int) ($job['attempts'] ?? 0) + 1;
                $job['error']    = mb_substr($e->getMessage(), 0, 300);
                $job['status']   = $job['attempts'] >= self::MAX_ATTEMPTS ? 'failed' : 'pending';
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
            CrawlQueue::write(self::mergeJob(CrawlQueue::read(), $job));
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
                'max_attempts' => self::MAX_ATTEMPTS,
                'result'     => $job['result'],
                'error'      => $job['error'],
            ];
        }

        return ['touched' => $touched, 'counts' => self::counts(CrawlQueue::read())];
    }

    /** Ganti pekerjaan ber-id sama di $queue dengan $job (pekerjaan lain dibiarkan). */
    private static function mergeJob(array $queue, array $job): array
    {
        foreach ($queue as $i => $j) {
            if (($j['id'] ?? null) === ($job['id'] ?? null)) {
                $queue[$i] = $job;
                return $queue;
            }
        }
        return $queue; // pekerjaan sudah dihapus dari antrean (mis. dibersihkan) — jangan dihidupkan lagi
    }
}
