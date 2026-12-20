<?php
declare(strict_types=1);

/**
 * @file src/Support/ContactInbox.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * Pesan dari formulir halaman Kontak (/contact): disimpan di tabel contact_messages,
 * lalu diteruskan lewat email ke tim. Pesan tetap tersimpan walau email gagal terkirim,
 * dan bisa dibaca admin di Admin → Sistem → Pesan Kontak.
 */

namespace Sciecola\Support;

use PDO;
use Sciecola\Database\Db;
use Sciecola\Mail\MailService;
use Throwable;

final class ContactInbox
{
    public const INQUIRY_TYPES = ['general', 'technical', 'data', 'api', 'partnership', 'demo', 'research', 'media', 'other'];
    public const STATUSES      = ['new', 'read', 'replied', 'spam'];
    public const MAX_MESSAGE   = 2000;

    /** Batas kiriman per alamat IP dalam satu jam. */
    public const RATE_LIMIT_PER_HOUR = 5;

    private static bool $schemaReady = false;

    /**
     * Validasi isi formulir. Mengembalikan [data bersih, galat per kolom].
     *
     * @return array{0: array<string,mixed>, 1: array<string,string>}
     */
    public static function validate(array $in): array
    {
        $s = static fn ($k, int $max) => mb_substr(trim(strip_tags((string) ($in[$k] ?? ''))), 0, $max);
        $data = [
            'name'         => $s('name', 120),
            'email'        => mb_strtolower($s('email', 190)),
            'organization' => $s('organization', 200),
            'inquiry_type' => in_array($in['inquiryType'] ?? '', self::INQUIRY_TYPES, true) ? (string) $in['inquiryType'] : 'general',
            'subject'      => $s('subject', 200),
            'message'      => trim(strip_tags((string) ($in['message'] ?? ''))),
            'newsletter'   => !empty($in['newsletter']),
        ];
        $err = [];
        if ($data['name'] === '')                                  $err['name'] = 'name_required';
        if ($data['email'] === '')                                 $err['email'] = 'email_required';
        elseif (!filter_var($data['email'], FILTER_VALIDATE_EMAIL)) $err['email'] = 'email_invalid';
        if ($data['subject'] === '')                               $err['subject'] = 'subject_required';
        $len = mb_strlen($data['message']);
        if ($len === 0)                                            $err['message'] = 'message_required';
        elseif ($len < 10)                                         $err['message'] = 'message_too_short';
        elseif ($len > self::MAX_MESSAGE)                          $err['message'] = 'message_too_long';
        if (empty($in['privacy']))                                 $err['privacy'] = 'privacy_required';
        return [$data, $err];
    }

    public static function tooManyFrom(string $ip): bool
    {
        $pdo = Db::pdo();
        if (!$pdo || $ip === '') {
            return false;
        }
        self::ensureSchema($pdo);
        $st = $pdo->prepare('SELECT COUNT(*) FROM contact_messages WHERE ip_address = ? AND created_at >= ?');
        $st->execute([$ip, date('Y-m-d H:i:s', time() - 3600)]);
        return (int) $st->fetchColumn() >= self::RATE_LIMIT_PER_HOUR;
    }

    /** Simpan pesan; mengembalikan ID baris. */
    public static function store(array $data, string $ip, string $userAgent): int
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            throw new \RuntimeException('Database tidak dapat dihubungi');
        }
        self::ensureSchema($pdo);
        $pdo->prepare('INSERT INTO contact_messages
                (name, email, organization, inquiry_type, subject, message, newsletter, status, ip_address, user_agent, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([
                $data['name'], $data['email'], $data['organization'], $data['inquiry_type'], $data['subject'],
                $data['message'], $data['newsletter'] ? 1 : 0, 'new', mb_substr($ip, 0, 45),
                mb_substr($userAgent, 0, 255), date('Y-m-d H:i:s'),
            ]);
        return (int) $pdo->lastInsertId();
    }

    /** Teruskan ke email tim. Balasan (Reply) langsung menuju pengirim. */
    public static function notify(int $id, array $data): bool
    {
        $to = self::recipient();
        if ($to === '') {
            error_log('[ContactInbox] tidak ada penerima: isi Admin → Sistem → Kontak, atau ADMIN_EMAILS di .env');
            return false;
        }
        $e = static fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
        $rows = [
            'Nama'        => $data['name'],
            'Email'       => $data['email'],
            'Organisasi'  => $data['organization'] ?: '—',
            'Jenis'       => $data['inquiry_type'],
            'Newsletter'  => $data['newsletter'] ? 'ya' : 'tidak',
        ];
        $table = '';
        foreach ($rows as $k => $v) {
            $table .= '<tr><td style="padding:4px 12px 4px 0;color:#64748b">' . $k . '</td><td style="padding:4px 0">' . $e($v) . '</td></tr>';
        }
        $body = '<div style="font-family:system-ui,sans-serif;font-size:14px;color:#0f172a">'
            . '<p style="margin:0 0 12px"><strong>Pesan baru dari halaman Kontak Sciecola</strong> (#' . $id . ')</p>'
            . '<table style="border-collapse:collapse;margin-bottom:12px">' . $table . '</table>'
            . '<p style="margin:0 0 4px;color:#64748b">Subjek</p><p style="margin:0 0 12px"><strong>' . $e($data['subject']) . '</strong></p>'
            . '<div style="white-space:pre-wrap;padding:12px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">' . $e($data['message']) . '</div>'
            . '<p style="margin:12px 0 0;color:#64748b;font-size:12px">Balas email ini untuk menjawab langsung ke pengirim.</p></div>';
        try {
            return MailService::getInstance()->send(
                $to,
                '[Sciecola Kontak] ' . mb_substr($data['subject'], 0, 120),
                $body,
                ['reply_to' => $data['email']]
            );
        } catch (Throwable $ex) {
            error_log('[ContactInbox] ' . $ex->getMessage());
            return false;
        }
    }

    public static function recipient(): string
    {
        $c = AppSettings::group('contact');
        foreach ([(string) ($c['notifyEmail'] ?? ''), ...array_map('trim', explode(',', (string) (getenv('ADMIN_EMAILS') ?: ''))), (string) ($c['email'] ?? '')] as $cand) {
            if ($cand !== '' && filter_var($cand, FILTER_VALIDATE_EMAIL)) {
                return $cand;
            }
        }
        return '';
    }

    /** @return array{items: list<array<string,mixed>>, counts: array<string,int>} */
    public static function list(?string $status, int $limit = 100, int $offset = 0): array
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            return ['items' => [], 'counts' => []];
        }
        self::ensureSchema($pdo);
        $where = '';
        $args  = [];
        if ($status !== null && in_array($status, self::STATUSES, true)) {
            $where = 'WHERE status = ?';
            $args[] = $status;
        }
        $limit  = max(1, min(200, $limit));
        $offset = max(0, $offset);
        $st = $pdo->prepare("SELECT id, name, email, organization, inquiry_type, subject, message, newsletter, status, mailed, created_at
            FROM contact_messages $where ORDER BY id DESC LIMIT $limit OFFSET $offset");
        $st->execute($args);
        $items = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($items as &$r) {
            $r['id'] = (int) $r['id'];
            $r['newsletter'] = (bool) $r['newsletter'];
            $r['mailed'] = (bool) $r['mailed'];
        }
        unset($r);
        $counts = [];
        foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM contact_messages GROUP BY status') as $row) {
            $counts[(string) $row['status']] = (int) $row['n'];
        }
        return ['items' => $items, 'counts' => $counts];
    }

    public static function markMailed(int $id, bool $ok): void
    {
        $pdo = Db::pdo();
        if ($pdo) {
            $pdo->prepare('UPDATE contact_messages SET mailed = ? WHERE id = ?')->execute([$ok ? 1 : 0, $id]);
        }
    }

    public static function setStatus(int $id, string $status): bool
    {
        if (!in_array($status, self::STATUSES, true)) {
            return false;
        }
        $pdo = Db::pdo();
        if (!$pdo) {
            return false;
        }
        self::ensureSchema($pdo);
        $st = $pdo->prepare('UPDATE contact_messages SET status = ? WHERE id = ?');
        $st->execute([$status, $id]);
        return $st->rowCount() > 0;
    }

    private static function ensureSchema(PDO $pdo): void
    {
        if (self::$schemaReady) {
            return;
        }
        $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'mysql') {
            $pdo->exec("CREATE TABLE IF NOT EXISTS contact_messages (
                id            INT PRIMARY KEY AUTO_INCREMENT,
                name          VARCHAR(120) NOT NULL,
                email         VARCHAR(190) NOT NULL,
                organization  VARCHAR(200) NOT NULL DEFAULT '',
                inquiry_type  VARCHAR(20) NOT NULL DEFAULT 'general',
                subject       VARCHAR(200) NOT NULL,
                message       TEXT NOT NULL,
                newsletter    TINYINT(1) NOT NULL DEFAULT 0,
                status        ENUM('new','read','replied','spam') NOT NULL DEFAULT 'new',
                mailed        TINYINT(1) NOT NULL DEFAULT 0,
                ip_address    VARCHAR(45) NOT NULL DEFAULT '',
                user_agent    VARCHAR(255) NOT NULL DEFAULT '',
                created_at    DATETIME NOT NULL,
                KEY idx_status (status),
                KEY idx_ip_time (ip_address, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        } else {
            $ai = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'SERIAL PRIMARY KEY';
            $pdo->exec("CREATE TABLE IF NOT EXISTS contact_messages (
                id {$ai},
                name VARCHAR(120) NOT NULL,
                email VARCHAR(190) NOT NULL,
                organization VARCHAR(200) NOT NULL DEFAULT '',
                inquiry_type VARCHAR(20) NOT NULL DEFAULT 'general',
                subject VARCHAR(200) NOT NULL,
                message TEXT NOT NULL,
                newsletter SMALLINT NOT NULL DEFAULT 0,
                status VARCHAR(10) NOT NULL DEFAULT 'new',
                mailed SMALLINT NOT NULL DEFAULT 0,
                ip_address VARCHAR(45) NOT NULL DEFAULT '',
                user_agent VARCHAR(255) NOT NULL DEFAULT '',
                created_at TIMESTAMP NOT NULL
            )");
        }
        self::$schemaReady = true;
    }
}
