<?php

declare(strict_types=1);

namespace Sciecola\Team;

use PDO;
use RuntimeException;
use Throwable;

/**
 * @file src/Team/TeamGroups.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Kelompok tim (/about/teams: satu baris per kelompok) — data master yang dikelola admin.
 *
 * Kelompok dibuat, diganti nama, diurutkan, dan dihapus oleh admin di /admin/teams
 * ("Kelompok & Jabatan"); tidak diisi dari data pengguna. Disimpan di team_departments
 * (team_members.department_id); urutan baris publik = team_departments.display_order.
 * Jabatan (posisi) dikelola terpisah di TeamPositions.
 *
 * ensureSchema() menambah kolom/tabel yang dibutuhkan saat pertama dipakai (cPanel tanpa
 * Terminal), pola yang sama dengan CitationSchema.
 */
final class TeamGroups
{
    private const VERSION = 'v1';

    /** Hanya untuk tabel kosong (instalasi baru): titik awal yang bisa diubah/dihapus admin. */
    private const STARTER = ['Founders', 'Leadership', 'Management Team', 'Editorial Board', 'Advisory Board'];

    private static bool $ready = false;

    public static function ensureSchema(PDO $pdo): void
    {
        if (self::$ready) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $marker = (defined('ROOT_PATH') ? ROOT_PATH : dirname(__DIR__, 2)) . '/cache/background/.team_schema_' . self::VERSION;
        if ($driver === 'mysql' && is_file($marker)) {
            self::$ready = true;
            return;
        }
        $ok = self::addColumn($pdo, $driver, 'team_departments', 'display_order', 'INTEGER NOT NULL DEFAULT 0');
        $ok = TeamPositions::ensureTable($pdo, $driver) && $ok;

        try {
            if ((int) $pdo->query('SELECT COUNT(*) FROM team_departments')->fetchColumn() === 0) {
                $ins = $pdo->prepare('INSERT INTO team_departments (name, display_order) VALUES (?, ?)');
                foreach (self::STARTER as $i => $name) {
                    $ins->execute([$name, $i + 1]);
                }
            }
        } catch (Throwable $e) {
            error_log('[TeamGroups] starter: ' . $e->getMessage());
        }

        if ($driver === 'mysql' && $ok) {
            @mkdir(dirname($marker), 0750, true);
            @file_put_contents($marker, date('c'));
        }
        self::$ready = true;
    }

    /** @return list<array{id:int,name:string,description:?string,display_order:int,members:int}> */
    public static function all(PDO $pdo): array
    {
        self::ensureSchema($pdo);
        $rows = $pdo->query(
            'SELECT td.id, td.name, td.description, td.display_order, COUNT(tm.id) AS members
             FROM team_departments td
             LEFT JOIN team_members tm ON tm.department_id = td.id
             GROUP BY td.id, td.name, td.description, td.display_order
             ORDER BY td.display_order ASC, td.id ASC'
        )->fetchAll(PDO::FETCH_ASSOC);
        return array_map(static fn ($r) => [
            'id' => (int) $r['id'], 'name' => (string) $r['name'],
            'description' => $r['description'] !== null ? (string) $r['description'] : null,
            'display_order' => (int) $r['display_order'], 'members' => (int) $r['members'],
        ], $rows);
    }

    /** @return array<int,int> id kelompok → posisi urut (0, 1, …) */
    public static function orderMap(PDO $pdo): array
    {
        $map = [];
        foreach (self::all($pdo) as $i => $g) {
            $map[$g['id']] = $i;
        }
        return $map;
    }

    public static function exists(PDO $pdo, int $id): bool
    {
        if ($id <= 0) {
            return false;
        }
        $st = $pdo->prepare('SELECT 1 FROM team_departments WHERE id = ?');
        $st->execute([$id]);
        return (bool) $st->fetchColumn();
    }

    /** Buat (id null) atau ganti nama. @throws RuntimeException 'required'|'too_long'|'duplicate'|'not_found' */
    public static function save(PDO $pdo, ?int $id, string $name, ?string $description = null): int
    {
        self::ensureSchema($pdo);
        $name = trim(preg_replace('/\s+/u', ' ', $name) ?? '');
        if ($name === '') {
            throw new RuntimeException('required');
        }
        if (mb_strlen($name) > 100) {
            throw new RuntimeException('too_long');
        }
        $st = $pdo->prepare('SELECT id FROM team_departments WHERE LOWER(name) = LOWER(?)' . ($id ? ' AND id <> ?' : '') . ' LIMIT 1');
        $st->execute($id ? [$name, $id] : [$name]);
        if ($st->fetchColumn() !== false) {
            throw new RuntimeException('duplicate');
        }
        $description = $description !== null && trim($description) !== '' ? trim($description) : null;
        if ($id) {
            if (!self::exists($pdo, $id)) {
                throw new RuntimeException('not_found');
            }
            $pdo->prepare('UPDATE team_departments SET name = ?, description = ? WHERE id = ?')->execute([$name, $description, $id]);
            return $id;
        }
        $next = (int) $pdo->query('SELECT COALESCE(MAX(display_order), 0) + 1 FROM team_departments')->fetchColumn();
        $pdo->prepare('INSERT INTO team_departments (name, description, display_order) VALUES (?, ?, ?)')->execute([$name, $description, $next]);
        return (int) $pdo->lastInsertId();
    }

    /** Hapus kelompok yang tidak punya anggota. @throws RuntimeException 'in_use'|'not_found' */
    public static function delete(PDO $pdo, int $id): void
    {
        if (!self::exists($pdo, $id)) {
            throw new RuntimeException('not_found');
        }
        $st = $pdo->prepare('SELECT COUNT(*) FROM team_members WHERE department_id = ?');
        $st->execute([$id]);
        if ((int) $st->fetchColumn() > 0) {
            throw new RuntimeException('in_use');
        }
        $pdo->prepare('DELETE FROM team_departments WHERE id = ?')->execute([$id]);
    }

    /** @param list<int> $ids urutan baru (atas → bawah) */
    public static function reorder(PDO $pdo, array $ids): void
    {
        self::ensureSchema($pdo);
        $pdo->beginTransaction();
        try {
            $st = $pdo->prepare('UPDATE team_departments SET display_order = ? WHERE id = ?');
            foreach (array_values($ids) as $i => $id) {
                $st->execute([$i + 1, (int) $id]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function addColumn(PDO $pdo, string $driver, string $table, string $column, string $definition): bool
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
        } catch (Throwable $e) {
            error_log('[TeamGroups] ' . $table . '.' . $column . ': ' . $e->getMessage());
            return false;
        }
    }
}
