<?php

declare(strict_types=1);

namespace Sciecola\Team;

use PDO;
use Throwable;

/**
 * @file src/Team/TeamSlug.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Slug anggota tim (/about/teams/:slug) — dibuat sistem dari nama peneliti, boleh diedit admin.
 *
 * - make():       slug unik dari teks (nama atau isian admin): huruf kecil ASCII, tanda hubung.
 * - ensureAll():  mengisi slug yang masih kosong (data lama / disimpan tanpa slug).
 * - resolve():    slug di URL → id anggota; juga menerima bentuk lama "tm-{id}" dan id angka,
 *                 sehingga tautan lama tidak berakhir di halaman Not Found.
 */
final class TeamSlug
{
    private const MAX = 90;

    private static bool $ensured = false;

    public static function slugify(string $text): string
    {
        $t = trim($text);
        if (function_exists('iconv')) {
            $a = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $t);
            if (is_string($a) && $a !== '') {
                $t = $a;
            }
        }
        $t = strtolower($t);
        $t = (string) preg_replace('/[^a-z0-9]+/', '-', $t);
        $t = trim($t, '-');
        return substr($t, 0, self::MAX);
    }

    /** Slug unik dari $text; $exceptId = anggota yang sedang diedit (slugnya sendiri tidak dihitung bentrok). */
    public static function make(PDO $pdo, string $text, ?int $exceptId = null, ?int $fallbackId = null): string
    {
        $base = self::slugify($text);
        if ($base === '') {
            $base = $fallbackId ? 'tm-' . $fallbackId : 'member';
        }
        $slug = $base;
        for ($n = 2; self::taken($pdo, $slug, $exceptId); $n++) {
            $suffix = '-' . $n;
            $slug = substr($base, 0, self::MAX - strlen($suffix)) . $suffix;
        }
        return $slug;
    }

    private static function taken(PDO $pdo, string $slug, ?int $exceptId): bool
    {
        $st = $pdo->prepare('SELECT id FROM team_members WHERE slug = ?' . ($exceptId ? ' AND id <> ?' : '') . ' LIMIT 1');
        $st->execute($exceptId ? [$slug, $exceptId] : [$slug]);
        return $st->fetchColumn() !== false;
    }

    /** Isi slug kosong dari nama peneliti. Hanya menulis bila ada yang kosong; sekali per request. */
    public static function ensureAll(PDO $pdo): void
    {
        if (self::$ensured) {
            return;
        }
        self::$ensured = true;
        try {
            $rows = $pdo->query(
                "SELECT tm.id, r.name FROM team_members tm
                 LEFT JOIN researchers r ON r.orcid = tm.orcid
                 WHERE tm.slug IS NULL OR tm.slug = ''
                 ORDER BY tm.id ASC"
            )->fetchAll(PDO::FETCH_ASSOC);
            $up = $pdo->prepare('UPDATE team_members SET slug = ? WHERE id = ?');
            foreach ($rows as $r) {
                $id = (int) $r['id'];
                $up->execute([self::make($pdo, (string) ($r['name'] ?? ''), $id, $id), $id]);
            }
        } catch (Throwable $e) {
            error_log('[TeamSlug] ensureAll: ' . $e->getMessage());
        }
    }

    /** Slug/ID di URL → id anggota (0 bila tidak ada). */
    public static function resolve(PDO $pdo, string $slug): int
    {
        $slug = trim($slug);
        if ($slug === '') {
            return 0;
        }
        $st = $pdo->prepare('SELECT id FROM team_members WHERE slug = ? LIMIT 1');
        $st->execute([$slug]);
        $id = $st->fetchColumn();
        if ($id !== false) {
            return (int) $id;
        }
        if (preg_match('/^(?:tm-)?(\d+)$/i', $slug, $m)) {
            $st = $pdo->prepare('SELECT id FROM team_members WHERE id = ? LIMIT 1');
            $st->execute([(int) $m[1]]);
            $id = $st->fetchColumn();
            return $id !== false ? (int) $id : 0;
        }
        return 0;
    }
}
