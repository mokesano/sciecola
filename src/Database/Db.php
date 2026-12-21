<?php

declare(strict_types=1);

namespace Sciecola\Database;

use PDO;
use Throwable;

/**
 * @file src/Database/Db.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Koneksi PDO opsional: mengembalikan null bila database tidak terjangkau, sehingga
 *        halaman bisa memilih jalur lain tanpa error fatal. Koneksinya dibuat oleh Connection.
 */
final class Db
{
    private static ?PDO $pdo = null;
    private static bool $failed = false;
    private static ?string $error = null;

    public static function pdo(): ?PDO
    {
        if (self::$pdo !== null || self::$failed) {
            return self::$pdo;
        }
        try {
            self::$pdo = Connection::getInstance()->getPdo();
        } catch (Throwable $e) {
            self::$failed = true;
            self::$error  = $e->getMessage();
        }
        return self::$pdo;
    }

    public static function lastError(): ?string
    {
        return self::$error;
    }

    /** Untuk pengujian: memakai koneksi yang sudah ada. */
    public static function use(PDO $pdo): void
    {
        self::$pdo    = $pdo;
        self::$failed = false;
    }
}
