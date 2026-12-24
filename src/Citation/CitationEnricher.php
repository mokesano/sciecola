<?php

declare(strict_types=1);

namespace Sciecola\Citation;

use PDO;
use Sciecola\Integration\SangiaApiClient;
use Throwable;

/**
 * @file src/Citation/CitationEnricher.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Perayap latar kutipan: setiap artikel di database diperiksa lewat
 *        POST /api/v1/citation/batch (sangia-apis: OpenAlex + Crossref), BATCH DOI sekali panggil.
 *        Dijalankan cron aplikasi (src/Sdg/AppCron.php).
 *
 * Urutan: artikel yang belum pernah diperiksa (terbaru dulu), lalu yang hasilnya sudah lebih
 * lama dari REFRESH_DAYS (tidak dikenal sumber: NOT_FOUND_DAYS). Bila sangia-apis tidak
 * terjangkau, tidak ada artikel yang ditandai — dicoba lagi pada putaran berikutnya.
 *
 * Tanpa batas pengutip: batch memberi halaman pertama (200) + citing_cursor; stepCiting()
 * (tugas cron "citing") melanjutkan lewat GET /api/v1/citation/citing sampai lengkap.
 *
 * Bila sangia-apis menjawab 429 (jatah harian/batas laju OpenAlex habis), tugas "citations" dan
 * "citing" dijeda sampai retry_after (bawaan PAUSE_DEFAULT detik); penanda jeda disimpan di
 * cache/background/openalex_pause.json, sehingga cron tidak mengulang permintaan yang pasti ditolak.
 */
final class CitationEnricher
{
    public const BATCH          = 25;
    private const REFRESH_DAYS   = 30;
    private const NOT_FOUND_DAYS = 90;
    /** Halaman OpenAlex (200 karya) per panggilan /citation/citing. */
    private const CITING_PAGES   = 5;
    /** Lama jeda bila OpenAlex menjawab 429 tanpa Retry-After (detik). */
    private const PAUSE_DEFAULT  = 3600;
    private const PAUSE_MAX      = 86400;

    public function __construct(private PDO $pdo)
    {
        CitationSchema::ensure($pdo);
    }

    /** @return list<string> */
    public function candidates(int $limit = self::BATCH): array
    {
        $limit = max(1, $limit);
        $st = $this->pdo->query(
            "SELECT doi FROM publications WHERE citations_crawled_at IS NULL ORDER BY created_at DESC, doi LIMIT {$limit}"
        );
        $dois = $st->fetchAll(PDO::FETCH_COLUMN);
        if (count($dois) < $limit) {
            $st = $this->pdo->prepare(
                "SELECT doi FROM publications
                 WHERE (citation_crawl_status = 'ok' AND citations_crawled_at < ?)
                    OR (citation_crawl_status <> 'ok' AND citations_crawled_at < ?)
                 ORDER BY citations_crawled_at, doi LIMIT " . ($limit - count($dois))
            );
            $st->execute([
                date('Y-m-d H:i:s', time() - self::REFRESH_DAYS * 86400),
                date('Y-m-d H:i:s', time() - self::NOT_FOUND_DAYS * 86400),
            ]);
            $dois = array_merge($dois, $st->fetchAll(PDO::FETCH_COLUMN));
        }
        return array_values(array_unique(array_map('strval', $dois)));
    }

    private static function pauseFile(): string
    {
        return (defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2)) . '/cache/background/openalex_pause.json';
    }

    /** Batas waktu jeda (unix) bila OpenAlex sedang menolak karena jatah; null bila tidak dijeda. */
    public static function pausedUntil(): ?int
    {
        $raw = @file_get_contents(self::pauseFile());
        $j = $raw ? json_decode($raw, true) : null;
        $until = is_array($j) ? (int) ($j['until'] ?? 0) : 0;
        return $until > time() ? $until : null;
    }

    private static function pause(array $data): int
    {
        $secs = (int) ($data['retry_after'] ?? 0);
        $secs = $secs > 0 ? min(self::PAUSE_MAX, $secs) : self::PAUSE_DEFAULT;
        $until = time() + $secs;
        $dir = dirname(self::pauseFile());
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @file_put_contents(self::pauseFile(), json_encode([
            'until' => $until, 'at' => date('c'), 'message' => mb_substr((string) ($data['message'] ?? ''), 0, 200),
        ]), LOCK_EX);
        return $until;
    }

    private static function pausedResult(int $until): array
    {
        return ['ran' => false, 'skipped' => 'OpenAlex menolak sementara (HTTP 429, jatah harian/batas laju habis); dilanjutkan setelah ' . date('Y-m-d H:i', $until)];
    }

    /** Ringkasan untuk Admin / log cron. */
    public function stats(): array
    {
        $row = $this->pdo->query(
            "SELECT COUNT(*) AS total,
                    SUM(CASE WHEN citations_crawled_at IS NULL THEN 1 ELSE 0 END) AS pending,
                    SUM(CASE WHEN citation_crawl_status = 'ok' THEN 1 ELSE 0 END) AS ok,
                    SUM(CASE WHEN citation_crawl_status = 'not_found' THEN 1 ELSE 0 END) AS not_found
             FROM publications"
        )->fetch(PDO::FETCH_ASSOC) ?: [];
        $links = (int) $this->pdo->query('SELECT COUNT(*) FROM ' . CitationSchema::LINKS)->fetchColumn();
        $citing = (int) $this->pdo->query('SELECT COUNT(*) FROM publications WHERE citing_cursor IS NOT NULL')->fetchColumn();
        return array_map('intval', $row) + ['links' => $links, 'citing_pending' => $citing];
    }

    /**
     * Satu panggilan batch.
     * @return array{ran:bool, checked?:int, found?:int, not_found?:int, links?:int, ms?:int, error?:string}
     */
    public function step(): array
    {
        if (!SangiaApiClient::configured()) {
            return ['ran' => false, 'error' => 'sangia-apis belum dikonfigurasi (SANGIA_API_BASE/SANGIA_API_KEY)'];
        }
        if (($until = self::pausedUntil()) !== null) {
            return self::pausedResult($until);
        }
        $dois = [];
        $valid = [];
        foreach ($this->candidates() as $d) {
            $c = CitationStore::doi($d);
            if ($c === '') {
                $dois[] = $d; // tidak bisa dikirim: tandai saja
                continue;
            }
            $valid[$c] = $d;
        }
        $store = new CitationStore($this->pdo);
        foreach ($dois as $d) {
            $store->markPublication($d, 'invalid');
        }
        if ($valid === []) {
            return ['ran' => false];
        }

        $t0 = microtime(true);
        $res = SangiaApiClient::citationBatch(array_keys($valid));
        $data = $res['data'];
        if ($res['code'] !== 200 || ($data['status'] ?? '') !== 'success') {
            if ($res['code'] === 429) {
                $until = self::pause((array) $data);
                return ['ran' => true, 'checked' => 0, 'error' => 'citation/batch HTTP 429: ' . mb_substr((string) ($data['message'] ?? ''), 0, 160) . ' — dijeda sampai ' . date('Y-m-d H:i', $until)];
            }
            return ['ran' => true, 'checked' => 0, 'error' => 'citation/batch HTTP ' . $res['code'] . ': ' . mb_substr((string) ($data['message'] ?? ''), 0, 200)];
        }

        $out = ['ran' => true, 'checked' => 0, 'found' => 0, 'not_found' => 0, 'links' => 0];
        $seen = [];
        foreach ((array) ($data['items'] ?? []) as $item) {
            $d = CitationStore::doi($item['doi'] ?? '');
            if ($d === '' || !isset($valid[$d])) {
                continue;
            }
            $seen[$d] = true;
            try {
                // DOI di database bisa beda huruf besar/kecil dengan bentuk baku
                $item['doi'] = $valid[$d];
                $out['links'] += $store->saveBatchItem($item);
                $out[!empty($item['found']) ? 'found' : 'not_found']++;
            } catch (Throwable $e) {
                error_log('[CitationEnricher] ' . $d . ': ' . $e->getMessage());
            }
            $out['checked']++;
        }
        foreach ($valid as $d => $orig) {
            if (!isset($seen[$d])) {
                $store->markPublication($orig, 'invalid'); // ditolak API sebagai bukan DOI
            }
        }
        $out['ms'] = (int) round((microtime(true) - $t0) * 1000);
        return $out;
    }

    /**
     * Lanjutkan pengutip artikel yang masih punya halaman berikutnya (citing_cursor), mulai dari
     * yang paling banyak dikutip, sampai $budget detik.
     * @return array{ran:bool, articles?:int, links?:int, completed?:int, error?:string}
     */
    public function stepCiting(float $budget = 40.0): array
    {
        if (!SangiaApiClient::configured()) {
            return ['ran' => false, 'error' => 'sangia-apis belum dikonfigurasi'];
        }
        if (($until = self::pausedUntil()) !== null) {
            return self::pausedResult($until);
        }
        $rows = $this->pdo->query(
            'SELECT doi, citing_cursor, citing_openalex_id FROM publications WHERE citing_cursor IS NOT NULL
             ORDER BY citation_count DESC, doi LIMIT 10'
        )->fetchAll(PDO::FETCH_ASSOC);
        if ($rows === []) {
            return ['ran' => false];
        }
        $deadline = microtime(true) + $budget;
        $store = new CitationStore($this->pdo);
        $out = ['ran' => true, 'articles' => 0, 'links' => 0, 'completed' => 0];
        foreach ($rows as $r) {
            if (microtime(true) > $deadline) {
                break;
            }
            $res = SangiaApiClient::citing((string) $r['doi'], (string) $r['citing_cursor'], $r['citing_openalex_id'] ?: null, self::CITING_PAGES);
            $out['articles']++;
            if ($res['code'] === 200 && ($res['data']['status'] ?? '') === 'success') {
                $out['links'] += $store->saveCitingPage((string) $r['doi'], $res['data']);
                if (!empty($res['data']['complete'])) {
                    $out['completed']++;
                }
            } elseif ($res['code'] === 404 || $res['code'] === 400) {
                $store->setCursor((string) $r['doi'], null); // tidak bisa dilanjutkan
            } elseif ($res['code'] === 429) {
                $until = self::pause((array) $res['data']);
                $out['error'] = 'citation/citing HTTP 429: ' . mb_substr((string) ($res['data']['message'] ?? ''), 0, 160) . ' — dijeda sampai ' . date('Y-m-d H:i', $until);
                break; // kursor tetap: dilanjutkan setelah jeda
            } else {
                $msg = (string) ($res['data']['message'] ?? '');
                $out['error'] = 'citation/citing HTTP ' . $res['code'] . ($msg !== '' ? ': ' . mb_substr($msg, 0, 200) : '');
                break; // layanan sedang gagal: coba lagi di putaran berikutnya
            }
        }
        return $out;
    }
}
