<?php

declare(strict_types=1);

namespace Sciecola\Citation;

use PDO;

/**
 * @file src/Citation/CitationSchema.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Tabel & kolom untuk data kutipan, referensi, metrik jurnal, dan profil Scopus/SINTA
 *        yang diisi perayap latar (src/Sdg/AppCron.php). Dibuat otomatis bila belum ada
 *        (cPanel tanpa Terminal), dengan sintaks yang diterima MySQL/MariaDB, PostgreSQL, SQLite.
 *        Instalasi baru: db/schema.sql, db/schema.pgsql.sql, tools/sciecola_schema_cpanel.sql.
 *
 *   citation_links               satu baris per pasangan "citing_doi mengutip cited_doi":
 *                                referensi artikel Sciecola (artikel → yang dikutipnya) dan
 *                                kutipan masuk (pengutip → artikel Sciecola)
 *   publications.+               citations_crawled_at, citation_crawl_status, references_count,
 *                                citations_by_year (JSON {tahun: jumlah}), citations_full_at,
 *                                citing_cursor (halaman pengutip OpenAlex berikutnya; NULL = lengkap),
 *                                citing_openalex_id
 *   journals.+                   metrics_checked_at, metrics_status, sinta_checked_at,
 *                                sinta_status, sinta_journal_id, quartile_year,
 *                                scopus_subjects (JSON kuartil Scopus per subjek: name, code,
 *                                quartile, percentile, rank, year)
 *   researcher_external_profiles hasil lookup Scopus/SINTA lewat sangia-apis (dulu berkas
 *                                cache/external_profiles/*.json)
 */
final class CitationSchema
{
    public const LINKS    = 'citation_links';
    public const PROFILES = 'researcher_external_profiles';
    private const VERSION = 'v3';

    private static bool $ready = false;

    public static function ensure(PDO $pdo): void
    {
        if (self::$ready) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $marker = (defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2)) . '/cache/background/.citation_schema_' . self::VERSION;
        if ($driver === 'mysql' && is_file($marker)) {
            self::$ready = true;
            return;
        }
        $small = $driver === 'mysql' ? 'SMALLINT UNSIGNED' : 'SMALLINT';
        $text  = $driver === 'mysql' ? 'LONGTEXT' : 'TEXT';
        $tail  = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';

        $pdo->exec('CREATE TABLE IF NOT EXISTS ' . self::LINKS . " (
            citing_doi    VARCHAR(255) NOT NULL,
            cited_doi     VARCHAR(255) NOT NULL,
            citing_title  VARCHAR(512) NULL,
            citing_year   {$small} NULL,
            cited_title   VARCHAR(512) NULL,
            cited_year    {$small} NULL,
            sources       VARCHAR(120) NOT NULL DEFAULT '',
            first_seen_at TIMESTAMP    NULL,
            last_seen_at  TIMESTAMP    NULL,
            PRIMARY KEY (citing_doi, cited_doi)
        ){$tail}");
        self::index($pdo, $driver, 'idx_citation_links_cited', self::LINKS, 'cited_doi');

        $pdo->exec('CREATE TABLE IF NOT EXISTS ' . self::PROFILES . " (
            source      VARCHAR(20)  NOT NULL,
            external_id VARCHAR(100) NOT NULL,
            orcid       VARCHAR(20)  NULL,
            ok          {$small}     NOT NULL DEFAULT 0,
            data_json   {$text}      NULL,
            error       VARCHAR(300) NULL,
            fetched_at  TIMESTAMP    NULL,
            PRIMARY KEY (source, external_id)
        ){$tail}");
        self::index($pdo, $driver, 'idx_rep_orcid', self::PROFILES, 'orcid');

        foreach ([
            ['publications', 'citations_crawled_at', 'TIMESTAMP NULL'],
            ['publications', 'citation_crawl_status', 'VARCHAR(16) NULL'],
            ['publications', 'references_count', 'INTEGER NULL'],
            ['publications', 'citations_by_year', 'TEXT NULL'],
            ['publications', 'citations_full_at', 'TIMESTAMP NULL'],
            ['publications', 'citing_cursor', 'VARCHAR(512) NULL'],
            ['publications', 'citing_openalex_id', 'VARCHAR(20) NULL'],
            ['journals', 'metrics_checked_at', 'TIMESTAMP NULL'],
            ['journals', 'metrics_status', 'VARCHAR(16) NULL'],
            ['journals', 'sinta_checked_at', 'TIMESTAMP NULL'],
            ['journals', 'sinta_status', 'VARCHAR(16) NULL'],
            ['journals', 'sinta_journal_id', 'VARCHAR(20) NULL'],
            ['journals', 'quartile_year', 'INTEGER NULL'],
            ['journals', 'scopus_subjects', 'TEXT NULL'],
        ] as [$table, $column, $def]) {
            $ok = self::addColumn($pdo, $driver, $table, $column, $def) && ($ok ?? true);
        }
        self::index($pdo, $driver, 'idx_pub_citations_crawled', 'publications', 'citations_crawled_at');

        // Sekali saja: metrik Scopus yang tersimpan sebelum kuartil per subjek dibaca dengan benar
        // (kuartil selalu kosong) dijadwalkan diambil ulang oleh cron aplikasi (JournalMetrics).
        $reset = dirname($marker) . '/.journal_quartile_reset_v1';
        if (($ok ?? true) && !is_file($reset)) {
            try {
                $pdo->exec("UPDATE journals SET metrics_checked_at = NULL WHERE metrics_status = 'ok' AND scopus_subjects IS NULL");
                @mkdir(dirname($reset), 0750, true);
                @file_put_contents($reset, date('c'));
            } catch (\Throwable $e) {
                error_log('[CitationSchema] reset kuartil: ' . $e->getMessage());
            }
        }

        if ($driver === 'mysql' && ($ok ?? true)) { // penanda hanya bila semua kolom berhasil
            @mkdir(dirname($marker), 0750, true);
            @file_put_contents($marker, date('c'));
        }
        self::$ready = true;
    }

    /** Untuk pengujian. */
    public static function forget(): void
    {
        self::$ready = false;
    }

    private static function index(PDO $pdo, string $driver, string $name, string $table, string $cols): void
    {
        try {
            $pdo->exec($driver !== 'mysql' ? "CREATE INDEX IF NOT EXISTS {$name} ON {$table} ({$cols})" : "CREATE INDEX {$name} ON {$table} ({$cols})");
        } catch (\Throwable) {
            // sudah ada
        }
    }

    private static function addColumn(PDO $pdo, string $driver, string $table, string $column, string $definition): bool
    {
        try {
            if ($driver === 'sqlite') {
                $cols = array_column($pdo->query("PRAGMA table_info({$table})")->fetchAll(PDO::FETCH_ASSOC), 'name');
                $exists = in_array($column, $cols, true);
            } else {
                // information_schema, bukan SHOW COLUMNS … LIKE ? (placeholder ditolak MariaDB)
                $schema = $driver === 'pgsql' ? 'current_schema()' : 'DATABASE()';
                $stmt = $pdo->prepare("SELECT 1 FROM information_schema.columns WHERE table_schema = {$schema} AND table_name = ? AND column_name = ?");
                $stmt->execute([$table, $column]);
                $exists = (bool) $stmt->fetch();
            }
            if (!$exists) {
                $pdo->exec("ALTER TABLE {$table} ADD COLUMN {$column} {$definition}");
            }
            return true;
        } catch (\Throwable $e) {
            error_log('[CitationSchema] ' . $table . '.' . $column . ': ' . $e->getMessage());
            return false;
        }
    }
}
