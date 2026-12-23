<?php

declare(strict_types=1);

namespace Sciecola\Auth;

use PDO;
use Throwable;

/**
 * @file src/Auth/Preferences.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Satu pintu untuk preferensi akun (bahasa, notifikasi, privasi), sama untuk semua akun.
 *
 * user_preferences dikunci ORCID (dengan foreign key ke researchers), sehingga akun yang belum
 * menautkan ORCID dulu tidak bisa menyimpan pengaturan apa pun. Sekarang:
 *   - akun ber-ORCID     → user_preferences   (kunci orcid)       — tidak berubah
 *   - akun tanpa ORCID   → account_preferences (kunci user_id)    — kolom identik, dibuat otomatis
 * Saat akun tanpa ORCID kemudian menautkan ORCID dan belum punya baris user_preferences,
 * pengaturannya disalin ke sana sehingga tidak perlu diatur ulang.
 */
final class Preferences
{
    public const ACCOUNT_TABLE = 'account_preferences';

    /** Kolom preferensi (sama di kedua tabel) → nilai bawaan. */
    public const COLUMNS = [
        'language' => 'en', 'timezone' => 'UTC', 'theme' => 'light',
        'notification_email_digest' => 'daily',
        'notification_push_enabled' => 1, 'notification_email_enabled' => 1, 'notification_in_app_enabled' => 1,
        'privacy_profile_visibility' => 'public',
        'privacy_show_affiliations' => 1, 'privacy_show_publications' => 1, 'privacy_show_collaborations' => 0,
        'newsletter_subscribed' => 1,
        'research_area_notifications' => 1, 'collaboration_notifications' => 1,
        'opportunity_notifications' => 1, 'system_notifications' => 1,
        'custom_preferences' => null,
    ];

    private static bool $ensured = false;

    public static function ensureAccountTable(PDO $pdo): void
    {
        if (self::$ensured) {
            return;
        }
        self::$ensured = true;
        try {
            if ($pdo->query('SELECT user_id FROM ' . self::ACCOUNT_TABLE . ' WHERE 1 = 0') !== false) {
                return;
            }
        } catch (Throwable) {
        }
        // Sintaks umum: diterima MySQL/MariaDB, PostgreSQL, dan SQLite.
        $pdo->exec('CREATE TABLE ' . self::ACCOUNT_TABLE . " (
            user_id INTEGER NOT NULL PRIMARY KEY,
            language VARCHAR(10) DEFAULT 'en',
            timezone VARCHAR(50) DEFAULT 'UTC',
            theme VARCHAR(20) DEFAULT 'light',
            notification_email_digest VARCHAR(20) DEFAULT 'daily',
            notification_push_enabled SMALLINT DEFAULT 1,
            notification_email_enabled SMALLINT DEFAULT 1,
            notification_in_app_enabled SMALLINT DEFAULT 1,
            privacy_profile_visibility VARCHAR(20) DEFAULT 'public',
            privacy_show_affiliations SMALLINT DEFAULT 1,
            privacy_show_publications SMALLINT DEFAULT 1,
            privacy_show_collaborations SMALLINT DEFAULT 0,
            newsletter_subscribed SMALLINT DEFAULT 1,
            research_area_notifications SMALLINT DEFAULT 1,
            collaboration_notifications SMALLINT DEFAULT 1,
            opportunity_notifications SMALLINT DEFAULT 1,
            system_notifications SMALLINT DEFAULT 1,
            custom_preferences TEXT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NULL
        )");
    }

    /**
     * Tabel & kunci preferensi untuk sebuah akun.
     *
     * @param array<string,mixed> $user baris akun (UserAuth::current())
     * @return array{table:string,key:string,value:string|int}
     */
    public static function subject(array $user): array
    {
        $orcid = strtoupper(trim((string) ($user['orcid'] ?? '')));
        return $orcid !== ''
            ? ['table' => 'user_preferences', 'key' => 'orcid', 'value' => $orcid]
            : ['table' => self::ACCOUNT_TABLE, 'key' => 'user_id', 'value' => (int) $user['id']];
    }

    /**
     * Baris preferensi akun; dibuat (dengan nilai bawaan atau salinan dari account_preferences) bila belum ada.
     *
     * @return array<string,mixed>
     */
    public static function row(PDO $pdo, array $user): array
    {
        $s = self::subject($user);
        if ($s['table'] === self::ACCOUNT_TABLE) {
            self::ensureAccountTable($pdo);
        }
        $row = self::fetch($pdo, $s);
        if ($row) {
            return $row;
        }

        $values = [];
        if ($s['table'] === 'user_preferences') {
            // Akun yang baru menautkan ORCID: bawa pengaturan yang disimpan sebelumnya.
            try {
                $st = $pdo->prepare('SELECT * FROM ' . self::ACCOUNT_TABLE . ' WHERE user_id = ?');
                $st->execute([(int) $user['id']]);
                if ($prev = $st->fetch(PDO::FETCH_ASSOC)) {
                    $values = array_intersect_key($prev, self::COLUMNS);
                }
            } catch (Throwable) {
            }
        }
        $cols = [$s['key'], ...array_keys($values)];
        $st = $pdo->prepare('INSERT INTO ' . $s['table'] . ' (' . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')');
        try {
            $st->execute([$s['value'], ...array_values($values)]);
        } catch (Throwable) {
            // dibuat bersamaan oleh permintaan lain
        }
        return self::fetch($pdo, $s) ?? array_merge(self::COLUMNS, [$s['key'] => $s['value']]);
    }

    /**
     * @param list<string> $set   potongan "kolom = ?" yang sudah divalidasi
     * @param list<mixed>  $params
     */
    public static function update(PDO $pdo, array $user, array $set, array $params): void
    {
        $s = self::subject($user);
        self::row($pdo, $user); // pastikan barisnya ada
        if ($s['table'] === self::ACCOUNT_TABLE) {
            $set[] = 'updated_at = CURRENT_TIMESTAMP';
        }
        $st = $pdo->prepare('UPDATE ' . $s['table'] . ' SET ' . implode(', ', $set) . ' WHERE ' . $s['key'] . ' = ?');
        $st->execute([...$params, $s['value']]);
    }

    /** @return array<string,mixed>|null */
    private static function fetch(PDO $pdo, array $s): ?array
    {
        $st = $pdo->prepare('SELECT * FROM ' . $s['table'] . ' WHERE ' . $s['key'] . ' = ?');
        $st->execute([$s['value']]);
        return $st->fetch(PDO::FETCH_ASSOC) ?: null;
    }
}
