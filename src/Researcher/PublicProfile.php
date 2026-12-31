<?php
declare(strict_types=1);

/**
 * @file src/Researcher/PublicProfile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * Profil publik yang diatur peneliti sendiri di /dashboard/manage-profile (tabel
 * researcher_public_profiles, dibuat otomatis). Nilai yang diisi menimpa data ORCID/artikel
 * saat profil disusun (ResearcherProfileService::build → apply()); kolom kosong = pakai data
 * bawaan. Foto profil disimpan sebagai data URL gambar kecil (≤ 400 KB, sudah diperkecil di
 * browser) sehingga tidak perlu folder unggahan di server.
 *
 * Tidak ada cache berkas: aksi lama my_profile.php?action=update dulu menulis
 * cache/user_overlays/{ORCID}.json yang tidak pernah dibaca. migrateLegacyOverlays()
 * memindahkan isi berkas-berkas itu ke tabel ini lalu menghapusnya (beserta foldernya).
 */

namespace Sciecola\Researcher;

use PDO;
use RuntimeException;
use Throwable;

final class PublicProfile
{
    public const TABLE = 'researcher_public_profiles';

    /** kolom teks => panjang maksimal */
    public const TEXT_FIELDS = [
        'display_name' => 120,
        'bio'          => 500,
        'website'      => 255,
        'company'      => 150,
        'position'     => 120,
        'department'   => 150,
        'location'     => 120,
    ];
    public const MAX_SOCIAL = 4;
    public const STATUSES = ['open', 'limited', 'busy'];
    public const MAX_AVATAR_BYTES = 400 * 1024;

    private static bool $schemaReady = false;

    public static function ensureSchema(PDO $pdo): void
    {
        if (self::$schemaReady) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'mysql') {
            $pdo->exec('CREATE TABLE IF NOT EXISTS ' . self::TABLE . " (
                orcid                VARCHAR(19)  NOT NULL PRIMARY KEY,
                display_name         VARCHAR(120) NULL,
                public_email         VARCHAR(255) NULL,
                bio                  TEXT         NULL,
                website              VARCHAR(255) NULL,
                social_links         TEXT         NULL COMMENT 'JSON: daftar URL (maks. 4)',
                company              VARCHAR(150) NULL,
                position             VARCHAR(120) NULL,
                department           VARCHAR(150) NULL,
                location             VARCHAR(120) NULL,
                collaboration_status VARCHAR(10)  NULL,
                avatar_data          MEDIUMTEXT   NULL COMMENT 'data URL gambar (png/jpeg/webp)',
                updated_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        } else {
            $pdo->exec('CREATE TABLE IF NOT EXISTS ' . self::TABLE . ' (
                orcid VARCHAR(19) NOT NULL PRIMARY KEY,
                display_name VARCHAR(120) NULL,
                public_email VARCHAR(255) NULL,
                bio TEXT NULL,
                website VARCHAR(255) NULL,
                social_links TEXT NULL,
                company VARCHAR(150) NULL,
                position VARCHAR(120) NULL,
                department VARCHAR(150) NULL,
                location VARCHAR(120) NULL,
                collaboration_status VARCHAR(10) NULL,
                avatar_data TEXT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )');
        }
        self::$schemaReady = true;
    }

    /** @return array<string,mixed> isian tersimpan (kosong bila belum pernah diisi) */
    public static function get(PDO $pdo, string $orcid): array
    {
        self::ensureSchema($pdo);
        $st = $pdo->prepare('SELECT * FROM ' . self::TABLE . ' WHERE orcid = ?');
        $st->execute([strtoupper($orcid)]);
        $r = $st->fetch(PDO::FETCH_ASSOC) ?: [];
        $social = json_decode((string) ($r['social_links'] ?? ''), true);
        return [
            'displayName'         => (string) ($r['display_name'] ?? ''),
            'publicEmail'         => (string) ($r['public_email'] ?? ''),
            'bio'                 => (string) ($r['bio'] ?? ''),
            'website'             => (string) ($r['website'] ?? ''),
            'socialLinks'         => is_array($social) ? array_values(array_filter($social, 'is_string')) : [],
            'company'             => (string) ($r['company'] ?? ''),
            'position'            => (string) ($r['position'] ?? ''),
            'department'          => (string) ($r['department'] ?? ''),
            'location'            => (string) ($r['location'] ?? ''),
            'collaborationStatus' => (string) ($r['collaboration_status'] ?? ''),
            'avatar'              => ($r['avatar_data'] ?? '') !== '' ? (string) $r['avatar_data'] : null,
            'updatedAt'           => $r['updated_at'] ?? null,
        ];
    }

    /**
     * Simpan isian formulir Profil publik. Galat validasi → RuntimeException kode 400 (pesan
     * untuk pengguna). $accountEmail = email akun yang login: email publik hanya boleh email ini.
     *
     * @param array<string,mixed> $in
     * @return array<string,mixed>
     */
    public static function save(PDO $pdo, string $orcid, array $in, string $accountEmail): array
    {
        self::ensureSchema($pdo);
        $row = [];
        foreach (self::TEXT_FIELDS as $field => $max) {
            $key = lcfirst(str_replace('_', '', ucwords($field, '_')));
            $v = trim(str_replace("\r\n", "\n", (string) ($in[$key] ?? '')));
            if ($field !== 'bio') $v = preg_replace('/\s+/u', ' ', $v) ?? '';
            if (mb_strlen($v) > $max) {
                throw new RuntimeException("Isian {$key} melebihi {$max} karakter.", 400);
            }
            $row[$field] = $v === '' ? null : $v;
        }
        if ($row['website'] !== null) $row['website'] = self::url($row['website'], 'website');

        $email = trim((string) ($in['publicEmail'] ?? ''));
        if ($email !== '' && strcasecmp($email, $accountEmail) !== 0) {
            throw new RuntimeException('Email publik harus email akun Anda.', 400);
        }
        $row['public_email'] = $email === '' ? null : $accountEmail;

        $social = [];
        foreach (array_slice((array) ($in['socialLinks'] ?? []), 0, self::MAX_SOCIAL) as $u) {
            $u = trim((string) $u);
            if ($u !== '') $social[] = self::url($u, 'akun sosial');
        }
        $row['social_links'] = $social ? json_encode($social, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) : null;

        $status = (string) ($in['collaborationStatus'] ?? '');
        $row['collaboration_status'] = in_array($status, self::STATUSES, true) ? $status : null;

        self::upsert($pdo, strtoupper($orcid), $row);
        return self::get($pdo, $orcid);
    }

    /**
     * Ubah sebagian kolom (kunci yang tidak dikirim tetap seperti tersimpan), lalu simpan dengan
     * validasi yang sama seperti formulir Kelola Profil.
     *
     * @param array<string,mixed> $fields kunci formulir (displayName, bio, position, …)
     * @return array<string,mixed>
     */
    public static function update(PDO $pdo, string $orcid, array $fields, string $accountEmail): array
    {
        $cur = self::get($pdo, $orcid);
        unset($cur['avatar'], $cur['updatedAt']);
        foreach ($cur as $k => $v) {
            if (array_key_exists($k, $fields)) $cur[$k] = $fields[$k];
        }
        return self::save($pdo, $orcid, $cur, $accountEmail);
    }

    /**
     * Pindahkan berkas overlay lama (cache/user_overlays/{ORCID}.json, dari aksi update lama
     * my_profile.php) ke database, lalu hapus berkasnya. Isian yang sudah ada di database tidak
     * ditimpa. Berkas hanya dihapus setelah datanya tersimpan (atau bila tidak bisa dipakai sama
     * sekali); folder dihapus bila sudah kosong. Mengembalikan jumlah berkas yang dihapus.
     */
    public static function migrateLegacyOverlays(PDO $pdo, string $dir): int
    {
        if (!is_dir($dir)) return 0;
        $removed = 0;
        foreach (glob(rtrim($dir, '/\\') . '/*.json') ?: [] as $file) {
            $orcid = strtoupper(basename($file, '.json'));
            $data  = json_decode((string) @file_get_contents($file), true);
            if (!preg_match('/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/', $orcid) || !is_array($data)) {
                if (@unlink($file)) $removed++; // berkas rusak / bukan milik ORCID: tidak ada yang bisa dipindahkan
                continue;
            }
            try {
                self::importLegacy($pdo, $orcid, $data);
                if (@unlink($file)) $removed++;
            } catch (Throwable $e) {
                error_log('[PublicProfile] migrasi overlay ' . $orcid . ': ' . $e->getMessage()); // berkas disimpan, dicoba lagi nanti
            }
        }
        if ((glob(rtrim($dir, '/\\') . '/*') ?: []) === []) @rmdir($dir);
        return $removed;
    }

    /** @param array<string,mixed> $o isi berkas overlay lama */
    private static function importLegacy(PDO $pdo, string $orcid, array $o): void
    {
        $cur = self::get($pdo, $orcid);
        $fill = [
            'bio'        => is_string($o['bio'] ?? null) ? $o['bio'] : '',
            'position'   => is_string($o['title'] ?? null) ? $o['title'] : '',
            'department' => is_string($o['department'] ?? null) ? $o['department'] : '',
        ];
        $form = $cur;
        unset($form['avatar'], $form['updatedAt']);
        foreach ($fill as $k => $v) {
            $v = mb_substr(trim($v), 0, self::TEXT_FIELDS[$k === 'position' ? 'position' : $k]);
            if ($form[$k] === '' && $v !== '') $form[$k] = $v;
        }
        if ($form['socialLinks'] === [] && is_array($o['socialLinks'] ?? null)) {
            foreach ($o['socialLinks'] as $u) {
                if (!is_string($u) || trim($u) === '') continue;
                try { $form['socialLinks'][] = self::url(trim($u), 'akun sosial'); } catch (RuntimeException $e) { /* tautan tidak valid dilewati */ }
            }
            $form['socialLinks'] = array_slice($form['socialLinks'], 0, self::MAX_SOCIAL);
        }
        if (array_slice($form, 0) !== array_diff_key($cur, ['avatar' => 1, 'updatedAt' => 1])) {
            self::save($pdo, $orcid, $form, $form['publicEmail']); // email publik tidak berubah
        }
        $avatar = $o['avatar'] ?? null;
        if ($cur['avatar'] === null && is_string($avatar) && str_starts_with($avatar, 'data:image/')) {
            try { self::setAvatar($pdo, $orcid, $avatar); } catch (RuntimeException $e) { /* bukan gambar valid: dilewati */ }
        }
    }

    /** Ganti foto profil (data URL dari browser) atau hapus ($dataUrl = null). */
    public static function setAvatar(PDO $pdo, string $orcid, ?string $dataUrl): ?string
    {
        self::ensureSchema($pdo);
        if ($dataUrl !== null) {
            if (!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
                throw new RuntimeException('Format foto harus PNG, JPEG, atau WebP.', 400);
            }
            $bin = base64_decode($m[2], true);
            if ($bin === false || strlen($bin) > self::MAX_AVATAR_BYTES) {
                throw new RuntimeException('Ukuran foto maksimal 400 KB.', 400);
            }
            $info = @getimagesizefromstring($bin);
            if (!$info || $info[0] < 32 || $info[1] < 32 || $info[0] > 2048 || $info[1] > 2048) {
                throw new RuntimeException('Berkas bukan gambar yang valid.', 400);
            }
        }
        self::upsert($pdo, strtoupper($orcid), ['avatar_data' => $dataUrl]);
        return $dataUrl;
    }

    /**
     * Terapkan isian pemilik ke profil hasil ResearcherProfileService (kolom kosong diabaikan).
     *
     * @param array<string,mixed> $profile
     * @return array<string,mixed>
     */
    public static function apply(?PDO $pdo, string $orcid, array $profile): array
    {
        if ($pdo === null) return $profile;
        try {
            $p = self::get($pdo, $orcid);
        } catch (Throwable $e) {
            error_log('[PublicProfile] ' . $e->getMessage());
            return $profile;
        }
        $map = ['displayName' => 'name', 'bio' => 'bio', 'position' => 'title', 'department' => 'department',
                'company' => 'univ', 'location' => 'location', 'publicEmail' => 'email'];
        $applied = []; // kunci profil yang berasal dari Kelola Profil (mis. untuk label sumber bio)
        foreach ($map as $from => $to) {
            if ($p[$from] !== '') { $profile[$to] = $p[$from]; $applied[] = $to; }
        }
        if ($p['avatar'] !== null) { $profile['avatar'] = $p['avatar']; $applied[] = 'avatar'; }
        if ($p['collaborationStatus'] !== '') $profile['collaborationStatus'] = $p['collaborationStatus'];
        $links = is_array($profile['socialLinks'] ?? null) ? $profile['socialLinks'] : [];
        if ($p['website'] !== '') $links['website'] = $p['website'];
        foreach ($p['socialLinks'] as $u) {
            $host = strtolower((string) parse_url($u, PHP_URL_HOST));
            $key = match (true) {
                str_contains($host, 'linkedin.')      => 'linkedin',
                str_contains($host, 'researchgate.')  => 'researchgate',
                str_contains($host, 'scholar.google') => 'googleScholar',
                $host === 'x.com' || str_ends_with($host, '.x.com') || str_contains($host, 'twitter.') => 'twitter',
                default => null,
            };
            if ($key !== null && empty($links[$key])) $links[$key] = $u;
        }
        $links['accounts'] = $p['socialLinks'];
        $profile['socialLinks'] = $links;
        $profile['publicProfileUpdatedAt'] = $p['updatedAt'];
        $profile['publicProfileFields'] = $applied;
        return $profile;
    }

    private static function url(string $u, string $label): string
    {
        if (!preg_match('#^https?://#i', $u)) $u = 'https://' . $u;
        $host = parse_url($u, PHP_URL_HOST);
        if (!filter_var($u, FILTER_VALIDATE_URL) || !$host || !str_contains((string) $host, '.') || strlen($u) > 255) {
            throw new RuntimeException("Alamat {$label} tidak valid: {$u}", 400);
        }
        return $u;
    }

    /** @param array<string,mixed> $row */
    private static function upsert(PDO $pdo, string $orcid, array $row): void
    {
        $st = $pdo->prepare('SELECT 1 FROM ' . self::TABLE . ' WHERE orcid = ?');
        $st->execute([$orcid]);
        $cols = array_keys($row);
        if ($st->fetchColumn()) {
            $set = implode(', ', array_map(static fn ($c) => "{$c} = ?", $cols)) . ', updated_at = CURRENT_TIMESTAMP';
            $pdo->prepare('UPDATE ' . self::TABLE . " SET {$set} WHERE orcid = ?")->execute([...array_values($row), $orcid]);
        } else {
            $pdo->prepare('INSERT INTO ' . self::TABLE . ' (orcid, ' . implode(', ', $cols) . ') VALUES (?' . str_repeat(', ?', count($cols)) . ')')
                ->execute([$orcid, ...array_values($row)]);
        }
    }
}
