<?php
declare(strict_types=1);

/**
 * @file api/Database.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief Database class for SDG Classification Analysis API.
 * 
 * PDO wrapper supporting MariaDB and PostgreSQL.
 * Replaces the old gzip file-based cache with persistent DB storage.
 *
 * Usage:
 *   $db = Database::getInstance();
 *   $db->query('SELECT * FROM sdg_cache WHERE cache_key = ?', [$key]);
 */

class Database {
    /**
     * Dipertahankan untuk kompatibilitas: koneksi kini dibuat oleh Sciecola\Database\Connection,
     * yang menyediakan metode yang sama (query, fetchOne, fetchAll, insert, upsert, getPdo).
     */
    public static function getInstance(): \Sciecola\Database\Connection {
        return \Sciecola\Database\Connection::getInstance();
    }
}
