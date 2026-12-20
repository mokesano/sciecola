<?php
declare(strict_types=1);

/**
 * @file src/Support/Newsletter.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * Daftar pelanggan newsletter (tabel newsletter_subscribers).
 * Sumber: popup newsletter (NewsletterModal.jsx) dan centang newsletter di halaman Kontak.
 * Setiap pelanggan punya token berhenti berlangganan:
 *   GET /api/newsletter.php?action=unsubscribe&token=…
 */

namespace Sciecola\Support;

use PDO;
use Sciecola\Database\Db;

final class Newsletter
{
    public const SOURCES = ['popup', 'contact', 'sponsor', 'footer', 'other'];

    /** Batas pendaftaran per alamat IP dalam satu jam. */
    public const RATE_LIMIT_PER_HOUR = 10;

    private static bool $schemaReady = false;

    /**
     * Daftarkan email. Mengembalikan 'subscribed' (baru / aktif kembali) atau 'already'.
     *
     * @throws \InvalidArgumentException email tidak valid
     * @throws \RuntimeException         database tidak tersedia
     */
    public static function subscribe(string $email, string $source, string $ip = ''): string
    {
        $email = mb_strtolower(trim($email));
        if ($email === '' || mb_strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new \InvalidArgumentException('email_invalid');
        }
        $source = in_array($source, self::SOURCES, true) ? $source : 'other';
        $pdo = self::pdo();

        $st = $pdo->prepare('SELECT id, status FROM newsletter_subscribers WHERE email = ?');
        $st->execute([$email]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            if ($row['status'] === 'subscribed') {
                return 'already';
            }
            $pdo->prepare('UPDATE newsletter_subscribers SET status = ?, source = ?, unsubscribed_at = NULL, updated_at = ? WHERE id = ?')
                ->execute(['subscribed', $source, date('Y-m-d H:i:s'), (int) $row['id']]);
            return 'subscribed';
        }
        $now = date('Y-m-d H:i:s');
        $pdo->prepare('INSERT INTO newsletter_subscribers (email, status, source, token, ip_address, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$email, 'subscribed', $source, bin2hex(random_bytes(24)), mb_substr($ip, 0, 45), $now, $now]);
        return 'subscribed';
    }

    /** Berhenti berlangganan lewat token. true bila token dikenal. */
    public static function unsubscribe(string $token): bool
    {
        if (!preg_match('/^[a-f0-9]{48}$/', $token)) {
            return false;
        }
        $pdo = self::pdo();
        $st = $pdo->prepare('UPDATE newsletter_subscribers SET status = ?, unsubscribed_at = ?, updated_at = ? WHERE token = ?');
        $now = date('Y-m-d H:i:s');
        $st->execute(['unsubscribed', $now, $now, $token]);
        if ($st->rowCount() > 0) {
            return true;
        }
        $chk = $pdo->prepare('SELECT 1 FROM newsletter_subscribers WHERE token = ?');
        $chk->execute([$token]);
        return (bool) $chk->fetchColumn();
    }

    /**
     * Daftar pelanggan untuk Admin. $status: subscribed | unsubscribed | null (semua);
     * $search mencocokkan sebagian alamat email.
     *
     * @return array{items: list<array<string,mixed>>, total: int, counts: array<string,int>}
     */
    public static function list(?string $status, string $search = '', int $limit = 50, int $offset = 0): array
    {
        $pdo = self::pdo();
        [$where, $args] = self::filter($status, $search);
        $limit  = max(1, min(500, $limit));
        $offset = max(0, $offset);

        $cnt = $pdo->prepare("SELECT COUNT(*) FROM newsletter_subscribers $where");
        $cnt->execute($args);
        $st = $pdo->prepare("SELECT id, email, status, source, created_at, unsubscribed_at
            FROM newsletter_subscribers $where ORDER BY id DESC LIMIT $limit OFFSET $offset");
        $st->execute($args);
        $items = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($items as &$r) {
            $r['id'] = (int) $r['id'];
        }
        unset($r);

        $counts = ['subscribed' => 0, 'unsubscribed' => 0];
        foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM newsletter_subscribers GROUP BY status') as $row) {
            $counts[(string) $row['status']] = (int) $row['n'];
        }
        return ['items' => $items, 'total' => (int) $cnt->fetchColumn(), 'counts' => $counts];
    }

    /**
     * CSV (UTF-8 dengan BOM agar Excel membaca karakter non-ASCII dengan benar).
     * Token berhenti berlangganan sengaja tidak ikut diekspor.
     */
    public static function csv(?string $status, string $search = ''): string
    {
        $pdo = self::pdo();
        [$where, $args] = self::filter($status, $search);
        $st = $pdo->prepare("SELECT email, status, source, created_at, unsubscribed_at
            FROM newsletter_subscribers $where ORDER BY id ASC");
        $st->execute($args);

        $out = fopen('php://temp', 'r+');
        fwrite($out, "\xEF\xBB\xBF");
        fputcsv($out, ['email', 'status', 'source', 'subscribed_at', 'unsubscribed_at'], ',', '"', '');
        while ($r = $st->fetch(PDO::FETCH_ASSOC)) {
            // Cegah formula injection saat dibuka di spreadsheet (=, +, -, @ di awal sel).
            $row = array_map(static function ($v) {
                $v = (string) ($v ?? '');
                return $v !== '' && strpbrk($v[0], "=+-@\t\r") !== false ? "'" . $v : $v;
            }, [$r['email'], $r['status'], $r['source'], $r['created_at'], $r['unsubscribed_at']]);
            fputcsv($out, $row, ',', '"', '');
        }
        rewind($out);
        $csv = (string) stream_get_contents($out);
        fclose($out);
        return $csv;
    }

    /** Ubah status satu pelanggan dari Admin. */
    public static function setStatus(int $id, string $status): bool
    {
        if (!in_array($status, ['subscribed', 'unsubscribed'], true)) {
            return false;
        }
        $now = date('Y-m-d H:i:s');
        $st = self::pdo()->prepare('UPDATE newsletter_subscribers SET status = ?, unsubscribed_at = ?, updated_at = ? WHERE id = ?');
        $st->execute([$status, $status === 'unsubscribed' ? $now : null, $now, $id]);
        return $st->rowCount() > 0;
    }

    /** @return array{0: string, 1: list<string>} */
    private static function filter(?string $status, string $search): array
    {
        $cond = [];
        $args = [];
        if (in_array($status, ['subscribed', 'unsubscribed'], true)) {
            $cond[] = 'status = ?';
            $args[] = $status;
        }
        $search = mb_strtolower(trim($search));
        if ($search !== '') {
            $cond[] = 'email LIKE ?';
            $args[] = '%' . addcslashes(mb_substr($search, 0, 100), '%_\\') . '%';
        }
        return [$cond ? 'WHERE ' . implode(' AND ', $cond) : '', $args];
    }

    public static function tooManyFrom(string $ip): bool
    {
        if ($ip === '') {
            return false;
        }
        $st = self::pdo()->prepare('SELECT COUNT(*) FROM newsletter_subscribers WHERE ip_address = ? AND created_at >= ?');
        $st->execute([$ip, date('Y-m-d H:i:s', time() - 3600)]);
        return (int) $st->fetchColumn() >= self::RATE_LIMIT_PER_HOUR;
    }

    private static function pdo(): PDO
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            throw new \RuntimeException('Database tidak dapat dihubungi');
        }
        self::ensureSchema($pdo);
        return $pdo;
    }

    private static function ensureSchema(PDO $pdo): void
    {
        if (self::$schemaReady) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'mysql') {
            $pdo->exec("CREATE TABLE IF NOT EXISTS newsletter_subscribers (
                id              INT PRIMARY KEY AUTO_INCREMENT,
                email           VARCHAR(190) NOT NULL,
                status          ENUM('subscribed','unsubscribed') NOT NULL DEFAULT 'subscribed',
                source          VARCHAR(20) NOT NULL DEFAULT 'other',
                token           CHAR(48) NOT NULL,
                ip_address      VARCHAR(45) NOT NULL DEFAULT '',
                created_at      DATETIME NOT NULL,
                updated_at      DATETIME NOT NULL,
                unsubscribed_at DATETIME NULL,
                UNIQUE KEY uq_email (email),
                UNIQUE KEY uq_token (token),
                KEY idx_ip_time (ip_address, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        } else {
            $ai = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'SERIAL PRIMARY KEY';
            $pdo->exec("CREATE TABLE IF NOT EXISTS newsletter_subscribers (
                id {$ai},
                email VARCHAR(190) NOT NULL UNIQUE,
                status VARCHAR(12) NOT NULL DEFAULT 'subscribed',
                source VARCHAR(20) NOT NULL DEFAULT 'other',
                token CHAR(48) NOT NULL UNIQUE,
                ip_address VARCHAR(45) NOT NULL DEFAULT '',
                created_at TIMESTAMP NOT NULL,
                updated_at TIMESTAMP NOT NULL,
                unsubscribed_at TIMESTAMP NULL
            )");
        }
        self::$schemaReady = true;
    }
}
