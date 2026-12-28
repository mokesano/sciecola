<?php

declare(strict_types=1);

namespace Sciecola\Citation;

use PDO;
use Throwable;

/**
 * @file src/Citation/CitationMeta.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Data bibliografi (penulis, jurnal, volume, nomor, halaman) untuk butir daftar referensi
 *        dan kutipan di halaman artikel (api/wrapper/article_profile.php …&citations=1).
 *
 * citation_links hanya menyimpan DOI, judul, dan tahun. Butir yang artikelnya ada di Sciecola
 * dilengkapi dari publications/journals/publication_authors; butir lain dari tabel cache
 * citation_meta, yang diisi dari Crossref (GET /works?filter=doi:…,doi:…, maks. 40 DOI sekali
 * panggil) hanya untuk DOI yang sedang ditampilkan dan belum pernah dicari. DOI yang tidak dikenal
 * Crossref dicatat status not_found (dicoba lagi setelah RETRY_DAYS hari).
 */
final class CitationMeta
{
    public const TABLE = 'citation_meta';
    private const BATCH = 40;
    private const RETRY_DAYS = 30;
    private const AUTHORS_MAX = 20;
    private static bool $ready = false;

    public static function ensure(PDO $pdo): void
    {
        if (self::$ready) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $small = $driver === 'mysql' ? 'SMALLINT UNSIGNED' : 'SMALLINT';
        $tail  = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        $pdo->exec('CREATE TABLE IF NOT EXISTS ' . self::TABLE . " (
            doi          VARCHAR(255) NOT NULL PRIMARY KEY,
            authors      TEXT         NULL,
            author_count INTEGER      NULL,
            title        VARCHAR(512) NULL,
            journal      VARCHAR(300) NULL,
            volume       VARCHAR(40)  NULL,
            issue        VARCHAR(40)  NULL,
            pages        VARCHAR(40)  NULL,
            year         {$small}     NULL,
            status       VARCHAR(12)  NOT NULL,
            fetched_at   TIMESTAMP    NULL
        ){$tail}");
        self::$ready = true;
    }

    /**
     * Lengkapi butir linksFor() dengan authors (list nama), authorCount, journal, volume, issue, pages.
     * @param list<array> $items
     * @return list<array>
     */
    public static function enrich(PDO $pdo, array $items, float $budget = 10.0): array
    {
        if ($items === []) {
            return $items;
        }
        $meta = [];
        try {
            $inSciecola = array_values(array_filter(array_map(static fn ($r) => !empty($r['inSciecola']) ? (string) $r['doi'] : null, $items)));
            $meta = self::fromPublications($pdo, $inSciecola);
            $rest = array_values(array_diff(array_column($items, 'doi'), array_keys($meta)));
            if ($rest !== []) {
                self::ensure($pdo);
                $cached = self::fromCache($pdo, $rest);
                $meta += $cached['ok'];
                $missing = array_values(array_diff($rest, array_keys($cached['ok']), $cached['skip']));
                if ($missing !== []) {
                    $meta += self::fromCrossref($pdo, $missing, microtime(true) + $budget);
                }
            }
        } catch (Throwable $e) {
            error_log('[CitationMeta] ' . $e->getMessage());
        }
        foreach ($items as &$r) {
            $m = $meta[(string) $r['doi']] ?? null;
            $r['authors']     = $m['authors'] ?? [];
            $r['authorCount'] = $m['author_count'] ?? count($r['authors']);
            $r['journal']     = $m['journal'] ?? null;
            $r['volume']      = $m['volume'] ?? null;
            $r['issue']       = $m['issue'] ?? null;
            $r['pages']       = $m['pages'] ?? null;
            $r['title']     ??= $m['title'] ?? null;
            $r['year']      ??= $m['year'] ?? null;
        }
        unset($r);
        return $items;
    }

    /** @return array<string,array> */
    private static function fromPublications(PDO $pdo, array $dois): array
    {
        if ($dois === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($dois), '?'));
        $st = $pdo->prepare("SELECT p.doi, p.title, p.publication_year, p.volume, p.issue, p.pages, j.title AS journal
                               FROM publications p LEFT JOIN journals j ON j.id = p.journal_id WHERE p.doi IN ($in)");
        $st->execute($dois);
        $out = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $p) {
            $out[(string) $p['doi']] = [
                'title' => $p['title'], 'year' => $p['publication_year'] !== null ? (int) $p['publication_year'] : null,
                'journal' => $p['journal'] ?: null, 'volume' => $p['volume'] ?: null, 'issue' => $p['issue'] ?: null, 'pages' => $p['pages'] ?: null,
                'authors' => [], 'author_count' => 0,
            ];
        }
        if ($out !== []) {
            $st = $pdo->prepare("SELECT doi, name FROM publication_authors WHERE doi IN ($in) ORDER BY doi, sequence");
            $st->execute($dois);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $a) {
                $d = (string) $a['doi'];
                if (!isset($out[$d])) {
                    continue;
                }
                $out[$d]['author_count']++;
                if (count($out[$d]['authors']) < self::AUTHORS_MAX) {
                    $out[$d]['authors'][] = (string) $a['name'];
                }
            }
        }
        return $out;
    }

    /** @return array{ok:array<string,array>,skip:list<string>} */
    private static function fromCache(PDO $pdo, array $dois): array
    {
        $ok = [];
        $skip = [];
        foreach (array_chunk($dois, 200) as $chunk) {
            $st = $pdo->prepare('SELECT * FROM ' . self::TABLE . ' WHERE doi IN (' . implode(',', array_fill(0, count($chunk), '?')) . ')');
            $st->execute($chunk);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $d = (string) $r['doi'];
                if ($r['status'] === 'ok') {
                    $ok[$d] = [
                        'authors' => json_decode((string) $r['authors'], true) ?: [], 'author_count' => (int) $r['author_count'],
                        'title' => $r['title'], 'journal' => $r['journal'], 'volume' => $r['volume'], 'issue' => $r['issue'],
                        'pages' => $r['pages'], 'year' => $r['year'] !== null ? (int) $r['year'] : null,
                    ];
                } elseif (strtotime((string) $r['fetched_at']) > time() - self::RETRY_DAYS * 86400) {
                    $skip[] = $d; // belum dikenal Crossref; jangan dicari lagi dulu
                }
            }
        }
        return ['ok' => $ok, 'skip' => $skip];
    }

    /** @return array<string,array> */
    private static function fromCrossref(PDO $pdo, array $dois, float $deadline): array
    {
        if (!function_exists('curl_init')) {
            return [];
        }
        $mailto = (string) (getenv('CROSSREF_MAILTO') ?: 'sciecola@sangia.org');
        $out = [];
        // koma memisahkan filter Crossref; DOI yang memuat koma tidak bisa ikut sekali panggil
        $dois = array_values(array_filter($dois, static fn ($d) => !str_contains((string) $d, ',')));
        foreach (array_chunk($dois, self::BATCH) as $chunk) {
            if (microtime(true) > $deadline) {
                break;
            }
            $url = 'https://api.crossref.org/works?rows=' . count($chunk)
                . '&select=DOI,title,author,container-title,volume,issue,page,issued'
                . '&filter=' . rawurlencode(implode(',', array_map(static fn ($d) => 'doi:' . $d, $chunk)))
                . '&mailto=' . rawurlencode($mailto);
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_CONNECTTIMEOUT => 4,
                CURLOPT_TIMEOUT => (int) max(3, min(10, ceil($deadline - microtime(true)))),
                CURLOPT_USERAGENT => 'SciecolaBot/1.0 (mailto:' . $mailto . ')', CURLOPT_HTTPHEADER => ['Accept: application/json'],
            ]);
            $body = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if ($code !== 200 || !is_string($body)) {
                continue; // coba lagi pada kunjungan berikutnya
            }
            $found = [];
            foreach ((array) (json_decode($body, true)['message']['items'] ?? []) as $w) {
                $d = strtolower(trim((string) ($w['DOI'] ?? '')));
                if ($d === '') {
                    continue;
                }
                $names = [];
                foreach ((array) ($w['author'] ?? []) as $a) {
                    $n = trim(trim((string) ($a['given'] ?? '')) . ' ' . trim((string) ($a['family'] ?? '')));
                    $n = $n !== '' ? $n : trim((string) ($a['name'] ?? ''));
                    if ($n !== '') {
                        $names[] = $n;
                    }
                }
                $y = $w['issued']['date-parts'][0][0] ?? null;
                $found[$d] = [
                    'authors' => array_slice($names, 0, self::AUTHORS_MAX), 'author_count' => count($names),
                    'title' => self::cut($w['title'][0] ?? null, 512), 'journal' => self::cut($w['container-title'][0] ?? null, 300),
                    'volume' => self::cut($w['volume'] ?? null, 40), 'issue' => self::cut($w['issue'] ?? null, 40),
                    'pages' => self::cut($w['page'] ?? null, 40), 'year' => is_numeric($y) ? (int) $y : null,
                ];
            }
            self::store($pdo, $chunk, $found);
            $out += $found;
        }
        return $out;
    }

    private static function store(PDO $pdo, array $chunk, array $found): void
    {
        $now = date('Y-m-d H:i:s');
        $del = $pdo->prepare('DELETE FROM ' . self::TABLE . ' WHERE doi = ?');
        $ins = $pdo->prepare('INSERT INTO ' . self::TABLE . ' (doi, authors, author_count, title, journal, volume, issue, pages, year, status, fetched_at)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($chunk as $d) {
            $m = $found[$d] ?? null;
            try {
                $del->execute([$d]);
                $ins->execute($m
                    ? [$d, json_encode($m['authors'], JSON_UNESCAPED_UNICODE), $m['author_count'], $m['title'], $m['journal'], $m['volume'], $m['issue'], $m['pages'], $m['year'], 'ok', $now]
                    : [$d, null, null, null, null, null, null, null, null, 'not_found', $now]);
            } catch (Throwable $e) {
                error_log('[CitationMeta] store ' . $d . ': ' . $e->getMessage());
            }
        }
    }

    private static function cut(mixed $v, int $n): ?string
    {
        $v = trim(html_entity_decode(strip_tags((string) ($v ?? '')), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        return $v !== '' ? mb_substr($v, 0, $n) : null;
    }
}
