<?php

declare(strict_types=1);

namespace Sciecola\Database;

use PDO;
use PDOStatement;

/**
 * @file src/Database/Connection.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup src
 * @brief Implementation for database connection using PDO.
 * 
 * PDO singleton supporting MariaDB/MySQL and PostgreSQL (SQLite for local tests).
 * Satu-satunya tempat koneksi PDO dibuat; Db::pdo() dan api/Database.php memakainya.
 */

class Connection
{
    /**
     * Driver yang didukung beserta port bawaannya. Nilai di luar daftar ini menimbulkan galat.
     * sqlite (berkas lokal, tanpa port) dipertahankan dari Db.php untuk pengujian lokal.
     */
    private const PORTS = ['mysql' => '3306', 'pgsql' => '5432', 'sqlite' => ''];

    private static ?self $instance = null;
    private PDO $pdo;
    private string $driver;

    /**
     * Semua nilai berasal dari .env lewat konstanta di config/config.php. DB_PORT boleh kosong:
     * port bawaan driver yang dipakai. DB_CHARSET berlaku untuk MySQL/MariaDB (DSN charset).
     */
    private function __construct()
    {
        $driver = defined('DB_DRIVER') ? DB_DRIVER : (getenv('DB_DRIVER') ?: 'mysql');
        if (!isset(self::PORTS[$driver])) {
            throw new \RuntimeException("DB_DRIVER tidak didukung: {$driver} (gunakan mysql, pgsql, atau sqlite)");
        }
        $host    = defined('DB_HOST')     ? DB_HOST     : (getenv('DB_HOST')     ?: 'localhost');
        $port    = (defined('DB_PORT')    ? DB_PORT     :  getenv('DB_PORT'))    ?: self::PORTS[$driver];
        $dbName  = defined('DB_DATABASE') ? DB_DATABASE : (getenv('DB_DATABASE') ?: 'sangia_ecosystem');
        $charset = defined('DB_CHARSET')  ? DB_CHARSET  : (getenv('DB_CHARSET')  ?: 'utf8mb4');
        $user    = defined('DB_USERNAME') ? DB_USERNAME : (getenv('DB_USERNAME') ?: '');
        $pass    = defined('DB_PASSWORD') ? DB_PASSWORD : (getenv('DB_PASSWORD') ?: '');

        $dsn = match ($driver) {
            'pgsql'  => "pgsql:host={$host};port={$port};dbname={$dbName}",
            'sqlite' => "sqlite:{$dbName}",
            default  => "mysql:host={$host};port={$port};dbname={$dbName};charset={$charset}",
        };

        $this->pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
        $this->driver = $driver;
    }

    public static function getInstance(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }

        return self::$instance;
    }

    public function query(string $sql, array $params = []): PDOStatement
    {
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);

        return $stmt;
    }

    public function fetchOne(string $sql, array $params = []): ?array
    {
        $row = $this->query($sql, $params)->fetch(PDO::FETCH_ASSOC);

        return $row ?: null;
    }

    public function fetchAll(string $sql, array $params = []): array
    {
        return $this->query($sql, $params)->fetchAll(PDO::FETCH_ASSOC);
    }

    public function insert(string $table, array $data): int
    {
        $cols   = implode(', ', array_keys($data));
        $places = implode(', ', array_fill(0, count($data), '?'));
        $this->query("INSERT INTO {$table} ({$cols}) VALUES ({$places})", array_values($data));

        return (int) $this->pdo->lastInsertId();
    }

    public function upsert(string $table, array $data, array $conflictCols): void
    {
        $cols = array_keys($data);

        if ($this->driver === 'pgsql' || $this->driver === 'sqlite') {
            $conflict = implode(', ', $conflictCols);
            $updates  = implode(', ', array_map(
                fn (string $c): string => "{$c} = EXCLUDED.{$c}",
                array_diff($cols, $conflictCols)
            ));
            $sql = sprintf(
                'INSERT INTO %s (%s) VALUES (%s) ON CONFLICT (%s) DO UPDATE SET %s',
                $table,
                implode(', ', $cols),
                implode(', ', array_fill(0, count($data), '?')),
                $conflict,
                $updates
            );
        } else {
            $updates = implode(', ', array_map(
                fn (string $c): string => "{$c} = VALUES({$c})",
                array_diff($cols, $conflictCols)
            ));
            $sql = sprintf(
                'INSERT INTO %s (%s) VALUES (%s) ON DUPLICATE KEY UPDATE %s',
                $table,
                implode(', ', $cols),
                implode(', ', array_fill(0, count($data), '?')),
                $updates
            );
        }

        $this->query($sql, array_values($data));
    }

    public function getPdo(): PDO
    {
        return $this->pdo;
    }

    /** Apakah koneksi masih hidup (MySQL menutup koneksi yang menganggur melewati wait_timeout). */
    public function ping(): bool
    {
        try {
            $this->pdo->query('SELECT 1');
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Membuka ulang koneksi bila sudah terputus ("MySQL server has gone away").
     * Dipakai proses panjang (antrean crawl) yang menunggu panggilan HTTP lama di antara query.
     */
    public static function reconnect(): self
    {
        if (self::$instance !== null && self::$instance->ping()) {
            return self::$instance;
        }
        self::$instance = new self();
        return self::$instance;
    }
}
