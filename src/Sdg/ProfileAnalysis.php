<?php

declare(strict_types=1);

namespace Sciecola\Sdg;

use Throwable;

/**
 * @file src/Sdg/ProfileAnalysis.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Analisis latar untuk ORCID yang dibuka publik (/orcid/…), terpisah dari antrean crawl.
 *
 * Alur:
 *   1. ResearcherProfileService menganalisis ±25 detik pertama secara langsung.
 *   2. Sisanya dicatat di sini (cache/background/profile_analysis.json) lalu:
 *        a. server meneruskannya setelah respons terkirim (continueAfterResponse →
 *           fastcgi_finish_request / litespeed_finish_request), dan
 *        b. halaman profil yang terbuka ikut mendorong (aksi "step" di
 *           api/wrapper/profile_analysis.php) bila tidak ada proses server yang berjalan.
 *      Hanya satu pihak yang bekerja pada satu waktu (lease per ORCID).
 *   3. Bila keduanya berhenti (halaman ditutup dan proses server habis waktunya), sisa analisis
 *      dititipkan ke antrean crawl dengan offset terakhirnya (sweep(), dijalankan cron aplikasi),
 *      lalu dilanjutkan cron aplikasi atau tombol admin.
 * Pengunjung juga bisa memilih "Masukkan ke antrean" (toQueue) dari dialog di halaman profil.
 */
final class ProfileAnalysis
{
    public const BATCH_LIMIT   = 5;
    /** Detik tanpa denyut halaman sebelum halaman dianggap tertutup. */
    public const PAGE_TIMEOUT  = 90;
    /** Lease ditulis ulang setiap batch; lebih lama dari satu batch terlama. */
    private const LEASE        = 75;
    private const MAX_FAILURES = 3;
    private const KEEP_DONE    = 86400;

    private static ?string $holder = null;

    public static function file(): string
    {
        $root = defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2);
        return $root . '/cache/background/profile_analysis.json';
    }

    private static function holder(): string
    {
        return self::$holder ??= substr(bin2hex(random_bytes(6)), 0, 12);
    }

    /**
     * Baca-ubah-tulis berkas status dengan kunci eksklusif.
     * @template T
     * @param callable(array<string,array>):array{0:array<string,array>,1:T} $fn
     * @return T
     */
    private static function mutate(callable $fn)
    {
        $file = self::file();
        if (!is_dir(dirname($file))) {
            @mkdir(dirname($file), 0750, true);
        }
        $fh = @fopen($file, 'c+');
        if ($fh === false) {
            [, $out] = $fn([]);
            return $out;
        }
        try {
            flock($fh, LOCK_EX);
            $raw  = stream_get_contents($fh);
            $data = json_decode((string) $raw, true);
            $data = is_array($data) ? $data : [];
            [$data, $out] = $fn($data);
            ftruncate($fh, 0);
            rewind($fh);
            fwrite($fh, (string) json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            fflush($fh);
            return $out;
        } finally {
            flock($fh, LOCK_UN);
            fclose($fh);
        }
    }

    /** @return array<string,array> */
    public static function all(): array
    {
        $file = self::file();
        if (!is_file($file)) {
            return [];
        }
        $data = json_decode((string) @file_get_contents($file), true);
        return is_array($data) ? $data : [];
    }

    public static function get(string $orcid): ?array
    {
        return self::all()[$orcid] ?? null;
    }

    /** Mencatat analisis yang belum tuntas setelah putaran pertama. */
    public static function start(string $orcid, int $offset, int $total, string $origin = 'profile'): void
    {
        self::mutate(static function (array $d) use ($orcid, $offset, $total, $origin) {
            $now = time();
            $e = $d[$orcid] ?? [];
            $d[$orcid] = [
                'orcid'        => $orcid,
                'status'       => 'running',
                'offset'       => max($offset, (int) ($e['offset'] ?? 0)),
                'total'        => $total,
                'mode'         => $e['mode'] ?? 'live',
                'origin'       => $e['origin'] ?? $origin,
                'lease_until'  => (int) ($e['lease_until'] ?? 0),
                'holder'       => $e['holder'] ?? null,
                'seen_at'      => $now,
                'failures'     => (int) ($e['failures'] ?? 0),
                'error'        => $e['error'] ?? null,
                'started_at'   => $e['started_at'] ?? date('c', $now),
                'updated_at'   => date('c', $now),
            ];
            return [$d, null];
        });
    }

    /** Denyut halaman profil yang terbuka. */
    public static function touch(string $orcid): ?array
    {
        return self::mutate(static function (array $d) use ($orcid) {
            if (!isset($d[$orcid])) {
                return [$d, null];
            }
            $d[$orcid]['seen_at'] = time();
            return [$d, $d[$orcid]];
        });
    }

    public static function setMode(string $orcid, string $mode): ?array
    {
        return self::mutate(static function (array $d) use ($orcid, $mode) {
            if (!isset($d[$orcid])) {
                return [$d, null];
            }
            $d[$orcid]['mode'] = $mode;
            $d[$orcid]['seen_at'] = time();
            return [$d, $d[$orcid]];
        });
    }

    /** Lease bebas (atau milik proses ini)? Bila ya, langsung diambil. */
    private static function claim(string $orcid): ?array
    {
        $me = self::holder();
        return self::mutate(static function (array $d) use ($orcid, $me) {
            $e = $d[$orcid] ?? null;
            if ($e === null || ($e['status'] ?? '') !== 'running') {
                return [$d, null];
            }
            if ((int) ($e['lease_until'] ?? 0) > time() && ($e['holder'] ?? null) !== $me) {
                return [$d, null]; // pihak lain sedang mengerjakan
            }
            $e['lease_until'] = time() + self::LEASE;
            $e['holder'] = $me;
            $d[$orcid] = $e;
            return [$d, $e];
        });
    }

    private static function release(string $orcid): void
    {
        $me = self::holder();
        self::mutate(static function (array $d) use ($orcid, $me) {
            if (isset($d[$orcid]) && ($d[$orcid]['holder'] ?? null) === $me) {
                $d[$orcid]['lease_until'] = 0;
                $d[$orcid]['holder'] = null;
            }
            return [$d, null];
        });
    }

    /** Ringkasan untuk frontend. */
    public static function status(string $orcid): array
    {
        $e = self::get($orcid);
        if ($e !== null && ($e['status'] ?? '') === 'running') {
            return [
                'state'    => 'running',
                'mode'     => $e['mode'] ?? 'live',
                'worker'   => (int) ($e['lease_until'] ?? 0) > time(),
                'analyzed' => (int) $e['offset'],
                'total'    => (int) $e['total'],
                'complete' => false,
                'error'    => $e['error'] ?? null,
            ];
        }
        $job = CrawlQueue::active($orcid);
        if ($job !== null) {
            return [
                'state'    => 'queued',
                'mode'     => 'queue',
                'worker'   => ($job['status'] ?? '') === 'running',
                'analyzed' => (int) ($job['progress']['offset'] ?? 0),
                'total'    => (int) ($job['progress']['total'] ?? 0),
                'complete' => false,
                'error'    => null,
            ];
        }
        $done = $e !== null && ($e['status'] ?? '') === 'done';
        return [
            'state'    => $done ? 'done' : 'none',
            'mode'     => null,
            'worker'   => false,
            'analyzed' => $done ? (int) $e['total'] : 0,
            'total'    => $done ? (int) $e['total'] : 0,
            'complete' => true,
            'error'    => null,
        ];
    }

    /**
     * Mengerjakan batch selama $budget detik bila lease bisa diambil.
     * @return bool true bila ada pekerjaan yang dilakukan proses ini
     */
    public static function step(string $orcid, float $budget): bool
    {
        $e = self::claim($orcid);
        if ($e === null) {
            return false;
        }
        $deadline = microtime(true) + $budget;
        try {
            SdgEngine::load();
            $offset = (int) $e['offset'];
            $total  = (int) $e['total'];
            while ($offset < $total && microtime(true) < $deadline) {
                $batch = SdgEngine::orcidBatch($orcid, $offset, self::BATCH_LIMIT);
                $saved = CrawlRunner::migrate($batch, "background:orcid_batch:{$orcid}:{$offset}");
                if (($saved['status'] ?? '') === 'failed') {
                    throw new \RuntimeException('Gagal menyimpan ke database: ' . ($saved['message'] ?? ''));
                }
                $next   = (int) ($batch['next_offset'] ?? ($offset + self::BATCH_LIMIT));
                $offset = !empty($batch['is_done']) ? $total : max($next, $offset + 1);
                $me = self::holder();
                $alive = self::mutate(static function (array $d) use ($orcid, $offset, $total, $me) {
                    if (!isset($d[$orcid]) || ($d[$orcid]['holder'] ?? null) !== $me) {
                        return [$d, false]; // diambil alih / dipindah ke antrean
                    }
                    $d[$orcid]['offset']      = min($offset, $total);
                    $d[$orcid]['failures']    = 0;
                    $d[$orcid]['error']       = null;
                    $d[$orcid]['lease_until'] = time() + self::LEASE;
                    $d[$orcid]['updated_at']  = date('c');
                    if ($offset >= $total) {
                        $d[$orcid]['status']      = 'done';
                        $d[$orcid]['lease_until'] = 0;
                        $d[$orcid]['holder']      = null;
                        $d[$orcid]['finished_at'] = date('c');
                    }
                    return [$d, true];
                });
                if (!$alive) {
                    return true;
                }
            }
        } catch (Throwable $ex) {
            $failures = self::mutate(static function (array $d) use ($orcid, $ex) {
                if (!isset($d[$orcid])) {
                    return [$d, 0];
                }
                $d[$orcid]['failures'] = (int) ($d[$orcid]['failures'] ?? 0) + 1;
                $d[$orcid]['error']    = mb_substr($ex->getMessage(), 0, 300);
                return [$d, $d[$orcid]['failures']];
            });
            error_log('[ProfileAnalysis] ' . $orcid . ': ' . $ex->getMessage());
            if ($failures >= self::MAX_FAILURES) {
                self::toQueue($orcid, 'profile_failed'); // antrean punya percobaan ulang sendiri
                return true;
            }
        }
        self::release($orcid);
        return true;
    }

    /**
     * Sisa analisis dititipkan ke antrean crawl dengan titik lanjutnya.
     * @return bool true bila dipindahkan
     */
    public static function toQueue(string $orcid, string $source): bool
    {
        $e = self::mutate(static function (array $d) use ($orcid) {
            $e = $d[$orcid] ?? null;
            if ($e === null || ($e['status'] ?? '') !== 'running') {
                return [$d, null];
            }
            unset($d[$orcid]);
            return [$d, $e];
        });
        if ($e === null) {
            return false;
        }
        try {
            CrawlQueue::enqueue('orcid', $orcid, 6, $source,
                ['offset' => (int) $e['offset'], 'total' => (int) $e['total']]);
        } catch (Throwable $ex) {
            error_log('[ProfileAnalysis] enqueue ' . $orcid . ': ' . $ex->getMessage());
        }
        return true;
    }

    /**
     * Pekerjaan pending di antrean dibawa kembali ke analisis langsung (pengunjung membuka
     * profilnya dan memilih melanjutkan sekarang).
     */
    public static function resumeFromQueue(string $orcid): bool
    {
        $job = CrawlQueue::take($orcid);
        if ($job === null) {
            return false;
        }
        $total = (int) ($job['progress']['total'] ?? 0);
        if ($total <= 0) {
            // belum pernah di-init oleh antrean: kembalikan, biar runner yang mengurus init
            $q = CrawlQueue::read();
            $q[] = $job;
            CrawlQueue::write($q);
            return false;
        }
        self::start($orcid, (int) ($job['progress']['offset'] ?? 0), $total, 'queue');
        return true;
    }

    /** Halaman tertutup dan tidak ada proses yang bekerja → titipkan ke antrean. Untuk cron aplikasi. */
    public static function sweep(): int
    {
        $moved = 0;
        $now = time();
        foreach (self::all() as $orcid => $e) {
            $status = $e['status'] ?? '';
            if ($status === 'done') {
                if ($now - strtotime((string) ($e['finished_at'] ?? 'now')) > self::KEEP_DONE) {
                    self::mutate(static function (array $d) use ($orcid) { unset($d[$orcid]); return [$d, null]; });
                }
                continue;
            }
            if ($status !== 'running') {
                continue;
            }
            $leased = (int) ($e['lease_until'] ?? 0) > $now;
            $seen   = $now - (int) ($e['seen_at'] ?? 0) < self::PAGE_TIMEOUT;
            if (!$leased && !$seen && self::toQueue((string) $orcid, 'profile_background')) {
                $moved++;
            }
        }
        return $moved;
    }

    /** Akhiri respons HTTP ke klien agar kerja berikutnya berjalan di latar. */
    public static function finishRequest(): bool
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close(); // jangan kunci sesi pengunjung selama bekerja
        }
        while (ob_get_level() > 0) {
            ob_end_flush(); // isi respons yang masih tertahan buffer ikut terkirim
        }
        if (function_exists('fastcgi_finish_request')) {
            return fastcgi_finish_request();
        }
        if (function_exists('litespeed_finish_request')) {
            litespeed_finish_request();
            return true;
        }
        return false;
    }

    /**
     * Setelah respons terkirim, server meneruskan analisis ORCID ini. Bila server tidak bisa
     * mengakhiri respons lebih dulu, tidak ada kerja tambahan (pengunjung tidak dibuat
     * menunggu); halaman profil dan cron aplikasi yang melanjutkan.
     */
    public static function continueAfterResponse(string $orcid, float $budget = 240.0): void
    {
        static $registered = [];
        if (isset($registered[$orcid])) {
            return;
        }
        $registered[$orcid] = true;
        register_shutdown_function(static function () use ($orcid, $budget) {
            if (!self::finishRequest()) {
                return;
            }
            ignore_user_abort(true);
            @set_time_limit((int) $budget + 30);
            try {
                self::step($orcid, $budget);
                $e = self::get($orcid);
                // Waktu proses habis: bila halaman sudah tidak terbuka, langsung titipkan ke antrean.
                if ($e !== null && ($e['status'] ?? '') === 'running'
                    && time() - (int) ($e['seen_at'] ?? 0) >= self::PAGE_TIMEOUT) {
                    self::toQueue($orcid, 'profile_background');
                }
            } catch (Throwable $ex) {
                error_log('[ProfileAnalysis] background ' . $orcid . ': ' . $ex->getMessage());
            }
        });
    }
}
