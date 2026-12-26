<?php

declare(strict_types=1);

namespace Sciecola\Sdg;

/**
 * @file src/Sdg/CrawlQueue.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Penyimpanan antrean crawl ORCID/DOI (ROOT/cache/crawl_queue.json).
 *        Dipakai oleh api/wrapper/crawl_queue.php, src/Sdg/CrawlRunner.php (tombol admin dan
 *        cron aplikasi), dan oleh analisis profil (src/Sdg/ProfileAnalysis.php) yang terhenti
 *        sehingga sisanya dititipkan ke antrean.
 */
final class CrawlQueue
{
    public static function file(): string
    {
        $root = defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2);
        return $root . '/cache/crawl_queue.json';
    }

    /** @return list<array<string,mixed>> */
    public static function read(): array
    {
        $file = self::file();
        if (!is_file($file)) {
            return [];
        }
        $data = json_decode((string) file_get_contents($file), true);
        if (!is_array($data)) {
            return [];
        }
        // Format lama bisa berupa map {job_id: job}; normalisasi ke list.
        return array_values(array_filter($data, 'is_array'));
    }

    public static function write(array $queue): void
    {
        $dir = dirname(self::file());
        if (!is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        file_put_contents(
            self::file(),
            json_encode(array_values($queue), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE),
            LOCK_EX
        );
    }

    /**
     * Menambahkan pekerjaan bila belum ada yang menunggu/berjalan untuk identifier yang sama.
     * $progress/$result: titik lanjut dari analisis yang terhenti (ORCID dilanjutkan dari offset itu).
     * @return array{job_id:string,duplicate:bool}
     */
    public static function enqueue(string $type, string $identifier, int $priority = 5, string $source = 'admin', ?array $progress = null, ?array $result = null): array
    {
        if ($type === 'orcid' && !\Sciecola\Support\Orcid::valid($identifier)) {
            throw new \InvalidArgumentException('ORCID tidak valid: ' . $identifier);
        }
        // Perayapan ORCID dikerjakan harvester sangia-apis bila tersedia (src/Harvest/HarvestBridge.php);
        // Sciecola hanya mencatat permintaannya ke harvest_jobs.
        if ($type === 'orcid' && \Sciecola\Harvest\HarvestBridge::available($pdo = \Sciecola\Database\Db::pdo())) {
            $h = \Sciecola\Harvest\HarvestBridge::enqueue($pdo, $identifier, $priority, $source);
            return ['job_id' => 'harvest-' . $h['id'], 'duplicate' => $h['duplicate'], 'harvester' => true];
        }
        $queue = self::read();
        foreach ($queue as $job) {
            if (($job['identifier'] ?? '') === $identifier && in_array($job['status'] ?? '', ['pending', 'running'], true)) {
                return ['job_id' => (string) $job['id'], 'duplicate' => true];
            }
        }
        $jobId   = 'job-' . substr(bin2hex(random_bytes(8)), 0, 12);
        $queue[] = [
            'id'         => $jobId,
            'type'       => $type,
            'identifier' => $identifier,
            'priority'   => $priority,
            'status'     => 'pending',
            'attempts'   => 0,
            'progress'   => $progress,
            'result'     => $result,
            'error'      => null,
            'source'     => $source,
            'created_at' => date('c'),
            'updated_at' => date('c'),
        ];
        usort($queue, static fn ($a, $b) => ($b['priority'] ?? 5) <=> ($a['priority'] ?? 5)
            ?: strcmp((string) ($a['created_at'] ?? ''), (string) ($b['created_at'] ?? '')));
        self::write($queue);
        return ['job_id' => $jobId, 'duplicate' => false];
    }

    /**
     * Memindahkan pekerjaan ORCID di antrean berkas ke harvester sangia-apis (bila tersedia).
     * Entri tetap ada dengan status "forwarded" + harvest_job_id agar terlihat di Admin → Crawl Queue.
     * Pemanggil wajib memegang kunci antrean (CrawlRunner::acquire()).
     * @return int jumlah pekerjaan yang dipindahkan
     */
    public static function forwardToHarvester(): int
    {
        $pdo = \Sciecola\Database\Db::pdo();
        if (!\Sciecola\Harvest\HarvestBridge::available($pdo)) {
            return 0;
        }
        $queue = self::read();
        $n = 0;
        foreach ($queue as $i => $job) {
            if (($job['type'] ?? '') !== 'orcid' || !in_array($job['status'] ?? '', ['pending', 'running'], true)) {
                continue;
            }
            try {
                $h = \Sciecola\Harvest\HarvestBridge::enqueue($pdo, (string) $job['identifier'], (int) ($job['priority'] ?? 5), 'queue:' . ($job['source'] ?? 'admin'));
            } catch (\Throwable $e) {
                error_log('[CrawlQueue] forward ' . ($job['identifier'] ?? '') . ': ' . $e->getMessage());
                continue;
            }
            $queue[$i]['status'] = 'forwarded';
            $queue[$i]['harvest_job_id'] = $h['id'];
            $queue[$i]['updated_at'] = date('c');
            $n++;
        }
        if ($n > 0) {
            self::write($queue);
        }
        return $n;
    }

    /** Pekerjaan pending/running untuk identifier ini, atau null. */
    public static function active(string $identifier): ?array
    {
        foreach (self::read() as $job) {
            if (($job['identifier'] ?? '') === $identifier && in_array($job['status'] ?? '', ['pending', 'running'], true)) {
                return $job;
            }
        }
        return null;
    }

    /**
     * Mengeluarkan pekerjaan pending (belum dipegang runner) untuk identifier ini dari antrean,
     * agar dianalisis langsung oleh halaman profil. Mengembalikan pekerjaan itu, atau null.
     */
    public static function take(string $identifier): ?array
    {
        $queue = self::read();
        foreach ($queue as $i => $job) {
            if (($job['identifier'] ?? '') === $identifier && ($job['status'] ?? '') === 'pending') {
                unset($queue[$i]);
                self::write($queue);
                return $job;
            }
        }
        return null;
    }
}
