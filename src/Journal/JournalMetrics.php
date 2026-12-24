<?php

declare(strict_types=1);

namespace Sciecola\Journal;

use PDO;
use Sciecola\Citation\CitationSchema;
use Sciecola\Integration\SangiaApiClient;
use Throwable;

/**
 * @file src/Journal/JournalMetrics.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Metrik jurnal dari sangia-apis disimpan ke tabel journals.
 *
 *   - Scopus (GET /api/v1/journal/metrics): cite_score, sjr_score, snip_score, quartile
 *   - SINTA  (GET /api/v1/sinta/score):     sinta_score, sinta_grade, sinta_journal_id
 *
 * step() dijalankan cron aplikasi untuk jurnal ber-ISSN yang punya artikel; storeScopus()
 * juga dipanggil halaman artikel/jurnal saat metriknya diambil langsung, sehingga hasilnya
 * tidak hilang. Tanpa cache berkas.
 *
 * Status per jurnal (metrics_status / sinta_status): ok | not_found. Bila layanan tidak
 * tersedia (kunci Scopus belum diatur, SINTA/sangia-apis tidak terjangkau) jurnal tidak
 * ditandai dan dicoba lagi nanti.
 */
final class JournalMetrics
{
    private const REFRESH_DAYS   = 30;
    private const NOT_FOUND_DAYS = 60;
    private const PER_STEP       = 8;

    public function __construct(private PDO $pdo)
    {
        CitationSchema::ensure($pdo);
    }

    /** @return array{ran:bool, scopus?:array, sinta?:array, error?:string} */
    public function step(float $budget = 25.0): array
    {
        if (!SangiaApiClient::configured()) {
            return ['ran' => false, 'error' => 'sangia-apis belum dikonfigurasi'];
        }
        $deadline = microtime(true) + $budget;
        $out = ['ran' => false, 'scopus' => ['ok' => 0, 'not_found' => 0, 'unavailable' => 0], 'sinta' => ['ok' => 0, 'not_found' => 0, 'unavailable' => 0]];

        foreach (['metrics' => 'scopus', 'sinta' => 'sinta'] as $prefix => $kind) {
            foreach ($this->candidates($prefix) as $j) {
                if (microtime(true) > $deadline) {
                    break 2;
                }
                $out['ran'] = true;
                $issn = (string) ($j['issn'] ?: $j['e_issn']);
                $r = $kind === 'scopus'
                    ? SangiaApiClient::send('GET', '/api/v1/journal/metrics', null, ['issn' => $issn], 30)
                    : SangiaApiClient::send('GET', '/api/v1/sinta/score', null, ['issn' => $issn], 45);
                $ok = $r['code'] === 200 && ($r['data']['status'] ?? '') === 'success';
                if (!$ok && $j['e_issn'] && $j['issn'] && $r['code'] === 404) {
                    // coba ISSN elektronik
                    $r = $kind === 'scopus'
                        ? SangiaApiClient::send('GET', '/api/v1/journal/metrics', null, ['issn' => $j['e_issn']], 30)
                        : SangiaApiClient::send('GET', '/api/v1/sinta/score', null, ['issn' => $j['e_issn']], 45);
                    $ok = $r['code'] === 200 && ($r['data']['status'] ?? '') === 'success';
                }
                if ($ok) {
                    $kind === 'scopus' ? $this->storeScopus((int) $j['id'], $r['data']) : $this->storeSinta((int) $j['id'], $r['data']);
                    $out[$kind]['ok']++;
                } elseif ($r['code'] === 404) {
                    $this->mark((int) $j['id'], $prefix, 'not_found');
                    $out[$kind]['not_found']++;
                } else {
                    // 503 (kunci Scopus belum diatur), 502, jaringan: berhenti untuk jenis ini
                    $out[$kind]['unavailable']++;
                    $out[$kind]['error'] = 'HTTP ' . $r['code'] . ' ' . mb_substr((string) ($r['data']['message'] ?? ''), 0, 160);
                    continue 2;
                }
            }
        }
        return $out;
    }

    /** @return list<array{id:int,issn:?string,e_issn:?string}> */
    private function candidates(string $prefix): array
    {
        $col = $prefix . '_checked_at';
        $status = $prefix . '_status';
        $st = $this->pdo->prepare(
            "SELECT j.id, j.issn, j.e_issn FROM journals j
             WHERE (j.issn IS NOT NULL OR j.e_issn IS NOT NULL)
               AND EXISTS (SELECT 1 FROM publications p WHERE p.journal_id = j.id)
               AND (j.{$col} IS NULL
                    OR (j.{$status} = 'ok' AND j.{$col} < ?)
                    OR (j.{$status} <> 'ok' AND j.{$col} < ?))
             ORDER BY CASE WHEN j.{$col} IS NULL THEN 0 ELSE 1 END, j.{$col}, j.id
             LIMIT " . self::PER_STEP
        );
        $st->execute([
            date('Y-m-d H:i:s', time() - self::REFRESH_DAYS * 86400),
            date('Y-m-d H:i:s', time() - self::NOT_FOUND_DAYS * 86400),
        ]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    private function mark(int $id, string $prefix, string $status): void
    {
        $this->pdo->prepare("UPDATE journals SET {$prefix}_checked_at = ?, {$prefix}_status = ? WHERE id = ?")
            ->execute([date('Y-m-d H:i:s'), $status, $id]);
    }

    /** Simpan respons /api/v1/journal/metrics untuk jurnal $id. */
    public function storeScopus(int $id, array $res): void
    {
        $m = (array) ($res['metrics'] ?? []);
        $q = null;
        if (preg_match('/^Q([1-4])$/i', (string) ($m['quartile'] ?? ''), $mm)) {
            $q = (int) $mm[1];
        }
        $num = static fn ($v) => is_numeric($v) ? (float) $v : null;
        $this->pdo->prepare(
            "UPDATE journals SET cite_score = COALESCE(?, cite_score), sjr_score = COALESCE(?, sjr_score),
                    snip_score = COALESCE(?, snip_score), quartile = COALESCE(?, quartile),
                    publisher = COALESCE(publisher, ?), metrics_checked_at = ?, metrics_status = 'ok'
             WHERE id = ?"
        )->execute([
            $num($m['citescore'] ?? null), $num($m['sjr'] ?? null), $num($m['snip'] ?? null), $q,
            ($res['journal']['publisher'] ?? null) ?: null, date('Y-m-d H:i:s'), $id,
        ]);
    }

    /** Simpan respons /api/v1/sinta/score untuk jurnal $id. */
    public function storeSinta(int $id, array $res): void
    {
        $grade = strtoupper(trim((string) ($res['grade'] ?? '')));
        $this->pdo->prepare(
            "UPDATE journals SET sinta_score = COALESCE(?, sinta_score), sinta_grade = COALESCE(?, sinta_grade),
                    sinta_journal_id = COALESCE(?, sinta_journal_id), sinta_checked_at = ?, sinta_status = 'ok'
             WHERE id = ?"
        )->execute([
            is_numeric($res['impact'] ?? null) ? (float) $res['impact'] : null,
            preg_match('/^S[1-6]$/', $grade) ? $grade : null,
            preg_match('/^\d{1,20}$/', (string) ($res['sinta_id'] ?? '')) ? (string) $res['sinta_id'] : null,
            date('Y-m-d H:i:s'), $id,
        ]);
    }

    /**
     * Simpan metrik Scopus yang diambil langsung (halaman artikel/jurnal) ke jurnal ber-ISSN itu.
     * Diam bila database atau jurnalnya tidak ada.
     */
    public static function rememberScopus(string $issn, array $res): void
    {
        try {
            $pdo = \Sciecola\Database\Db::pdo();
            if ($pdo === null || ($res['status'] ?? 'success') !== 'success') {
                return;
            }
            $st = $pdo->prepare('SELECT id FROM journals WHERE issn = ? OR e_issn = ?');
            $st->execute([$issn, $issn]);
            foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) {
                (new self($pdo))->storeScopus((int) $id, $res);
            }
        } catch (Throwable $e) {
            error_log('[JournalMetrics] remember ' . $issn . ': ' . $e->getMessage());
        }
    }
}
