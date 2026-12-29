<?php

declare(strict_types=1);

namespace Sciecola\Team;

use PDO;
use RuntimeException;
use Throwable;

/**
 * @file src/Team/TeamPositions.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Jabatan tim (mis. Founder and Executive Director, Editor-in-Chief) — data master admin.
 *
 * Tabel team_positions dibuat otomatis (TeamGroups::ensureSchema). Saat pertama dibuat, diisi dari
 * jabatan yang sudah tersimpan di team_members.position agar data lama tetap valid; setelah itu
 * hanya admin yang menambah/mengganti/menghapus. team_members.position tetap menyimpan teks
 * jabatan (nama dari master); ganti nama jabatan ikut memperbarui anggota yang memakainya.
 */
final class TeamPositions
{
    public static function ensureTable(PDO $pdo, string $driver): bool
    {
        try {
            $pk = match ($driver) {
                'mysql'  => 'INT UNSIGNED AUTO_INCREMENT PRIMARY KEY',
                'pgsql'  => 'SERIAL PRIMARY KEY',
                default  => 'INTEGER PRIMARY KEY AUTOINCREMENT',
            };
            $tail = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
            $pdo->exec("CREATE TABLE IF NOT EXISTS team_positions (
                id            {$pk},
                name          VARCHAR(150) NOT NULL UNIQUE,
                display_order INTEGER      NOT NULL DEFAULT 0,
                created_at    TIMESTAMP    NULL
            ){$tail}");
            if ((int) $pdo->query('SELECT COUNT(*) FROM team_positions')->fetchColumn() === 0) {
                $rows = $pdo->query("SELECT DISTINCT TRIM(position) AS p FROM team_members WHERE position IS NOT NULL AND TRIM(position) <> ''")->fetchAll(PDO::FETCH_COLUMN);
                $seen = [];
                $ins = $pdo->prepare('INSERT INTO team_positions (name, created_at) VALUES (?, CURRENT_TIMESTAMP)');
                foreach ($rows as $p) {
                    $k = mb_strtolower((string) $p);
                    if ($p !== '' && !isset($seen[$k]) && mb_strlen((string) $p) <= 150) {
                        $seen[$k] = true;
                        $ins->execute([(string) $p]);
                    }
                }
            }
            return true;
        } catch (Throwable $e) {
            error_log('[TeamPositions] ensureTable: ' . $e->getMessage());
            return false;
        }
    }

    /** @return list<array{id:int,name:string,members:int}> */
    public static function all(PDO $pdo): array
    {
        TeamGroups::ensureSchema($pdo);
        $rows = $pdo->query(
            'SELECT tp.id, tp.name, COUNT(tm.id) AS members
             FROM team_positions tp
             LEFT JOIN team_members tm ON LOWER(tm.position) = LOWER(tp.name)
             GROUP BY tp.id, tp.name, tp.display_order
             ORDER BY tp.display_order ASC, tp.name ASC'
        )->fetchAll(PDO::FETCH_ASSOC);
        return array_map(static fn ($r) => ['id' => (int) $r['id'], 'name' => (string) $r['name'], 'members' => (int) $r['members']], $rows);
    }

    /** Nama jabatan sesuai master (ejaan tersimpan), atau null bila tidak ada di master. */
    public static function canonical(PDO $pdo, string $name): ?string
    {
        TeamGroups::ensureSchema($pdo);
        $st = $pdo->prepare('SELECT name FROM team_positions WHERE LOWER(name) = LOWER(?) LIMIT 1');
        $st->execute([trim($name)]);
        $v = $st->fetchColumn();
        return $v !== false ? (string) $v : null;
    }

    /** Buat (id null) atau ganti nama — anggota yang memakai nama lama ikut diperbarui. */
    public static function save(PDO $pdo, ?int $id, string $name): int
    {
        TeamGroups::ensureSchema($pdo);
        $name = trim(preg_replace('/\s+/u', ' ', $name) ?? '');
        if ($name === '') {
            throw new RuntimeException('required');
        }
        if (mb_strlen($name) > 150) {
            throw new RuntimeException('too_long');
        }
        $st = $pdo->prepare('SELECT id FROM team_positions WHERE LOWER(name) = LOWER(?)' . ($id ? ' AND id <> ?' : '') . ' LIMIT 1');
        $st->execute($id ? [$name, $id] : [$name]);
        if ($st->fetchColumn() !== false) {
            throw new RuntimeException('duplicate');
        }
        if ($id) {
            $old = $pdo->prepare('SELECT name FROM team_positions WHERE id = ?');
            $old->execute([$id]);
            $oldName = $old->fetchColumn();
            if ($oldName === false) {
                throw new RuntimeException('not_found');
            }
            $pdo->beginTransaction();
            try {
                $pdo->prepare('UPDATE team_positions SET name = ? WHERE id = ?')->execute([$name, $id]);
                $pdo->prepare('UPDATE team_members SET position = ? WHERE LOWER(position) = LOWER(?)')->execute([$name, (string) $oldName]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            return $id;
        }
        $pdo->prepare('INSERT INTO team_positions (name, created_at) VALUES (?, CURRENT_TIMESTAMP)')->execute([$name]);
        return (int) $pdo->lastInsertId();
    }

    /** Hapus jabatan yang tidak dipakai anggota mana pun. */
    public static function delete(PDO $pdo, int $id): void
    {
        $st = $pdo->prepare('SELECT name FROM team_positions WHERE id = ?');
        $st->execute([$id]);
        $name = $st->fetchColumn();
        if ($name === false) {
            throw new RuntimeException('not_found');
        }
        $u = $pdo->prepare('SELECT COUNT(*) FROM team_members WHERE LOWER(position) = LOWER(?)');
        $u->execute([(string) $name]);
        if ((int) $u->fetchColumn() > 0) {
            throw new RuntimeException('in_use');
        }
        $pdo->prepare('DELETE FROM team_positions WHERE id = ?')->execute([$id]);
    }
}
