<?php

declare(strict_types=1);

namespace Sciecola\Citation;

use PDO;
use Throwable;

/**
 * @file src/Citation/CitationStore.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Menormalkan hasil perayapan kutipan dari sangia-apis lalu menyimpannya ke database.
 *        Tidak ada cache berkas: data hanya ada di memori selama dinormalkan.
 *
 *   saveBatchItem()  — satu item POST /api/v1/citation/batch (perayap latar, CitationEnricher)
 *   saveCitingPage() — halaman lanjutan GET /api/v1/citation/citing (pengutip tanpa batas)
 *   saveFull()       — respons GET /api/v1/citation/doi?limit=0 (halaman artikel, semua sumber)
 * publications.citing_cursor menyimpan halaman pengutip OpenAlex berikutnya; NULL = lengkap.
 * Tidak ada batas jumlah pengutip atau referensi yang disimpan.
 *
 * publications.citation_count memakai jumlah terbaik dari sumber; nilai tersimpan tidak
 * diturunkan bila satu sumber sedang tidak terjangkau. citation_sources menyimpan jumlah per
 * sumber ({"openalex":14,"crossref":12,…}). Pasangan kutipan masuk ke citation_links.
 */
final class CitationStore
{
    private const MAX_DOI = 255;

    public function __construct(private PDO $pdo)
    {
        CitationSchema::ensure($pdo);
    }

    public static function doi(?string $raw): string
    {
        $d = strtolower(trim((string) $raw));
        $d = (string) preg_replace('#^(https?://(dx\.)?doi\.org/|doi:\s*)#', '', $d);
        return (str_starts_with($d, '10.') && strlen($d) <= self::MAX_DOI) ? $d : '';
    }

    /** @return int jumlah tautan kutipan yang ditulis */
    public function saveBatchItem(array $item): int
    {
        $doi = self::doi($item['doi'] ?? '');
        if ($doi === '') {
            return 0;
        }
        if (empty($item['found'])) {
            $this->markPublication($doi, 'not_found');
            return 0;
        }
        $counts = array_diff_key((array) ($item['citation_counts'] ?? []), ['best' => 1]);
        $this->updatePublication($doi, $counts, (array) ($item['counts_by_year'] ?? []),
            isset($item['references_count']) ? (int) $item['references_count'] : null, false);

        $links = [];
        foreach ((array) ($item['references'] ?? []) as $r) {
            $links[] = ['citing' => $doi, 'cited' => $r['doi'] ?? '', 'cited_title' => $r['title'] ?? null, 'cited_year' => $r['year'] ?? null, 'sources' => (array) ($r['sources'] ?? [])];
        }
        foreach ((array) ($item['citing'] ?? []) as $c) {
            $links[] = ['citing' => $c['doi'] ?? '', 'cited' => $doi, 'citing_title' => $c['title'] ?? null, 'citing_year' => $c['year'] ?? null, 'sources' => (array) ($c['sources'] ?? [])];
        }
        $n = $this->upsertLinks($links);
        if (array_key_exists('citing_next_cursor', $item)) {
            $this->setCursor($doi, $item['citing_next_cursor'] ?? null, $item['openalex_id'] ?? null);
        }
        return $n;
    }

    /** Simpan satu respons /api/v1/citation/citing. @return int tautan yang ditulis */
    public function saveCitingPage(string $doi, array $res): int
    {
        $doi = self::doi($doi);
        if ($doi === '' || ($res['status'] ?? '') !== 'success') {
            return 0;
        }
        $links = [];
        foreach ((array) ($res['items'] ?? []) as $c) {
            $links[] = ['citing' => $c['doi'] ?? '', 'cited' => $doi, 'citing_title' => $c['title'] ?? null, 'citing_year' => $c['year'] ?? null, 'sources' => (array) ($c['sources'] ?? ['openalex'])];
        }
        $n = $this->upsertLinks($links);
        $this->setCursor($doi, $res['next_cursor'] ?? null, $res['openalex_id'] ?? null);
        return $n;
    }

    /** Halaman pengutip OpenAlex berikutnya (null = lengkap). */
    public function setCursor(string $doi, ?string $cursor, ?string $openalexId = null): void
    {
        $cursor = is_string($cursor) && $cursor !== '' && strlen($cursor) <= 512 ? $cursor : null;
        $oa = is_string($openalexId) && preg_match('/^W\d{1,18}$/', $openalexId) ? $openalexId : null;
        $this->pdo->prepare('UPDATE publications SET citing_cursor = ?, citing_openalex_id = COALESCE(?, citing_openalex_id) WHERE doi = ?')
            ->execute([$cursor, $oa, $doi]);
    }

    /** Simpan respons /api/v1/citation/doi (semua sumber). @return int tautan yang ditulis */
    public function saveFull(string $doi, array $res): int
    {
        $doi = self::doi($doi);
        if ($doi === '' || ($res['status'] ?? '') !== 'success') {
            return 0;
        }
        $counts = array_diff_key((array) ($res['citation_counts'] ?? []), ['best' => 1]);
        $this->updatePublication($doi, $counts, (array) ($res['counts_by_year'] ?? []),
            isset($res['references_count']) ? (int) $res['references_count'] : null, true);

        $links = [];
        foreach ((array) ($res['consolidated'] ?? []) as $c) {
            $links[] = ['citing' => $c['doi'] ?? $c['citing_doi'] ?? '', 'cited' => $doi, 'citing_title' => $c['title'] ?? null, 'citing_year' => $c['year'] ?? null, 'sources' => (array) ($c['sources'] ?? [])];
        }
        foreach ((array) ($res['references'] ?? []) as $r) {
            $links[] = ['citing' => $doi, 'cited' => $r['doi'] ?? '', 'cited_title' => $r['title'] ?? null, 'cited_year' => $r['year'] ?? null, 'sources' => (array) ($r['sources'] ?? [])];
        }
        $n = $this->upsertLinks($links);
        if (array_key_exists('complete', $res) && $res['complete'] !== null) {
            // mode semua: sisa pengutip OpenAlex (bila ada) dilanjutkan cron aplikasi
            $this->setCursor($doi, $res['complete'] ? null : ($res['openalex_next_cursor'] ?? null), $res['openalex_id'] ?? null);
        }
        return $n;
    }

    /** Tandai DOI tanpa data (tidak dikenal sumber / tidak sah) agar tidak dicoba terus-menerus. */
    public function markPublication(string $doi, string $status): void
    {
        $this->pdo->prepare('UPDATE publications SET citations_crawled_at = ?, citation_crawl_status = ? WHERE doi = ?')
            ->execute([date('Y-m-d H:i:s'), $status, $doi]);
    }

    private function updatePublication(string $doi, array $counts, array $byYear, ?int $refCount, bool $full): void
    {
        $st = $this->pdo->prepare('SELECT citation_count, citation_sources FROM publications WHERE doi = ?');
        $st->execute([$doi]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return; // hanya artikel yang ada di Sciecola yang diperbarui
        }
        $sources = json_decode((string) ($row['citation_sources'] ?? ''), true);
        $sources = is_array($sources) ? $sources : [];
        foreach ($counts as $src => $n) {
            if (is_numeric($n)) {
                $sources[(string) $src] = (int) $n; // jumlah per sumber diganti nilai terbaru
            }
        }
        $best = $sources === [] ? 0 : max(array_map('intval', $sources));
        $count = max((int) $row['citation_count'], $best);

        $byYear = array_filter($byYear, static fn ($v, $k) => is_numeric($v) && preg_match('/^\d{4}$/', (string) $k), ARRAY_FILTER_USE_BOTH);
        ksort($byYear);
        $now = date('Y-m-d H:i:s');

        $sql = 'UPDATE publications SET citation_count = ?, citation_sources = ?, citations_by_year = ?, references_count = ?,
                citations_crawled_at = ?, citation_crawl_status = ?' . ($full ? ', citations_full_at = ?' : '') . ' WHERE doi = ?';
        $params = [
            $count,
            $sources === [] ? null : json_encode($sources),
            $byYear === [] ? null : json_encode(array_map('intval', $byYear)),
            $refCount,
            $now,
            'ok',
        ];
        if ($full) {
            $params[] = $now;
        }
        $params[] = $doi;
        $this->pdo->prepare($sql)->execute($params);
    }

    /**
     * @param list<array{citing:string,cited:string,citing_title?:?string,citing_year?:mixed,cited_title?:?string,cited_year?:mixed,sources:list<string>}> $links
     */
    private function upsertLinks(array $links): int
    {
        // normalkan & gabungkan entri ganda dalam satu batch
        $rows = [];
        foreach ($links as $l) {
            $a = self::doi($l['citing'] ?? '');
            $b = self::doi($l['cited'] ?? '');
            if ($a === '' || $b === '' || $a === $b) {
                continue;
            }
            $k = $a . "\n" . $b;
            $rows[$k] ??= ['citing' => $a, 'cited' => $b, 'citing_title' => null, 'citing_year' => null, 'cited_title' => null, 'cited_year' => null, 'sources' => []];
            foreach (['citing_title', 'cited_title'] as $f) {
                $v = trim((string) ($l[$f] ?? ''));
                if ($v !== '' && $rows[$k][$f] === null) {
                    $rows[$k][$f] = mb_substr($v, 0, 512);
                }
            }
            foreach (['citing_year', 'cited_year'] as $f) {
                $y = (int) ($l[$f] ?? 0);
                if ($y >= 1500 && $y <= 2100 && $rows[$k][$f] === null) {
                    $rows[$k][$f] = $y;
                }
            }
            foreach ($l['sources'] as $s) {
                $s = preg_replace('/[^a-z_]/', '', strtolower((string) $s));
                if ($s !== '') $rows[$k]['sources'][$s] = true;
            }
        }
        if ($rows === []) {
            return 0;
        }

        // sumber yang sudah tercatat digabung, tidak ditimpa
        $existing = [];
        foreach (array_chunk(array_values($rows), 200) as $chunk) {
            $cond = implode(' OR ', array_fill(0, count($chunk), '(citing_doi = ? AND cited_doi = ?)'));
            $params = [];
            foreach ($chunk as $r) {
                $params[] = $r['citing'];
                $params[] = $r['cited'];
            }
            $st = $this->pdo->prepare('SELECT citing_doi, cited_doi, sources FROM ' . CitationSchema::LINKS . ' WHERE ' . $cond);
            $st->execute($params);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $e) {
                $existing[$e['citing_doi'] . "\n" . $e['cited_doi']] = array_filter(explode(',', (string) $e['sources']));
            }
        }

        $now = date('Y-m-d H:i:s');
        $ins = $this->pdo->prepare('INSERT INTO ' . CitationSchema::LINKS . '
            (citing_doi, cited_doi, citing_title, citing_year, cited_title, cited_year, sources, first_seen_at, last_seen_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $upd = $this->pdo->prepare('UPDATE ' . CitationSchema::LINKS . ' SET
            citing_title = COALESCE(citing_title, ?), citing_year = COALESCE(citing_year, ?),
            cited_title = COALESCE(cited_title, ?), cited_year = COALESCE(cited_year, ?),
            sources = ?, last_seen_at = ? WHERE citing_doi = ? AND cited_doi = ?');

        $n = 0;
        $this->pdo->beginTransaction();
        try {
            foreach ($rows as $k => $r) {
                $src = array_keys($r['sources']);
                if (isset($existing[$k])) {
                    $src = array_values(array_unique(array_merge($existing[$k], $src)));
                    sort($src);
                    $upd->execute([$r['citing_title'], $r['citing_year'], $r['cited_title'], $r['cited_year'],
                        mb_substr(implode(',', $src), 0, 120), $now, $r['citing'], $r['cited']]);
                } else {
                    sort($src);
                    $ins->execute([$r['citing'], $r['cited'], $r['citing_title'], $r['citing_year'], $r['cited_title'], $r['cited_year'],
                        mb_substr(implode(',', $src), 0, 120), $now, $now]);
                }
                $n++;
            }
            $this->pdo->commit();
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
        return $n;
    }

    /**
     * Daftar pengutip & referensi tersimpan untuk satu artikel (halaman artikel), per halaman.
     * $kind = 'cited_by' | 'references' | null (keduanya).
     * @return array{cited_by:list<array>, references:list<array>, cited_by_total:int, references_total:int}
     */
    public function linksFor(string $doi, int $limit = 100, int $offset = 0, ?string $kind = null): array
    {
        $doi = self::doi($doi);
        $out = ['cited_by' => [], 'references' => [], 'cited_by_total' => 0, 'references_total' => 0];
        if ($doi === '') {
            return $out;
        }
        $limit = max(1, min(500, $limit));
        $offset = max(0, $offset);
        $q = function (string $mine, string $other, string $title, string $year) use ($doi, $limit, $offset): array {
            $st = $this->pdo->prepare("SELECT COUNT(*) FROM " . CitationSchema::LINKS . " WHERE {$mine} = ?");
            $st->execute([$doi]);
            $total = (int) $st->fetchColumn();
            $st = $this->pdo->prepare(
                "SELECT l.{$other} AS doi, COALESCE(p.title, l.{$title}) AS title, COALESCE(p.publication_year, l.{$year}) AS year,
                        l.sources, CASE WHEN p.doi IS NULL THEN 0 ELSE 1 END AS in_sciecola, p.citation_count
                 FROM " . CitationSchema::LINKS . " l LEFT JOIN publications p ON p.doi = l.{$other}
                 WHERE l.{$mine} = ?
                 ORDER BY CASE WHEN COALESCE(p.publication_year, l.{$year}) IS NULL THEN 1 ELSE 0 END,
                          COALESCE(p.publication_year, l.{$year}) DESC, l.{$other}
                 LIMIT {$limit} OFFSET {$offset}"
            );
            $st->execute([$doi]);
            $rows = array_map(static fn ($r) => [
                'doi'        => $r['doi'],
                'title'      => $r['title'] !== null && $r['title'] !== '' ? $r['title'] : null,
                'year'       => $r['year'] !== null ? (int) $r['year'] : null,
                'sources'    => array_values(array_filter(explode(',', (string) $r['sources']))),
                'inSciecola' => (bool) $r['in_sciecola'],
                'citations'  => $r['citation_count'] !== null ? (int) $r['citation_count'] : null,
            ], $st->fetchAll(PDO::FETCH_ASSOC));
            return [$rows, $total];
        };
        try {
            if ($kind !== 'references') {
                [$out['cited_by'], $out['cited_by_total']] = $q('cited_doi', 'citing_doi', 'citing_title', 'citing_year');
            }
            if ($kind !== 'cited_by') {
                [$out['references'], $out['references_total']] = $q('citing_doi', 'cited_doi', 'cited_title', 'cited_year');
            }
        } catch (Throwable $e) {
            error_log('[CitationStore] linksFor ' . $doi . ': ' . $e->getMessage());
        }
        return $out;
    }
}
