<?php
declare(strict_types=1);

/**
 * @file src/Support/SponsorApplications.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * Pengajuan sponsor dari halaman /become-sponsor (tabel sponsorship_applications):
 * pemberitahuan email ke tim dan daftar untuk Admin → Sistem → Pengajuan Sponsor.
 */

namespace Sciecola\Support;

use PDO;
use Sciecola\Database\Db;
use Sciecola\Mail\MailService;
use Throwable;

final class SponsorApplications
{
    public const STATUSES = ['pending', 'reviewing', 'approved', 'rejected'];
    public const TIERS    = ['platinum', 'gold', 'silver', 'bronze'];

    /** Batas pengajuan per email dalam satu jam. */
    public const RATE_LIMIT_PER_HOUR = 3;

    public static function pdo(): PDO
    {
        $pdo = Db::pdo();
        if (!$pdo) {
            throw new \RuntimeException('Database tidak dapat dihubungi');
        }
        return $pdo;
    }

    public static function tooManyFrom(string $email): bool
    {
        $st = self::pdo()->prepare('SELECT COUNT(*) FROM sponsorship_applications WHERE contact_email = ? AND submitted_at >= ?');
        $st->execute([$email, date('Y-m-d H:i:s', time() - 3600)]);
        return (int) $st->fetchColumn() >= self::RATE_LIMIT_PER_HOUR;
    }

    /** @param array<string,mixed> $a */
    public static function store(array $a): int
    {
        $pdo = self::pdo();
        $pdo->prepare('INSERT INTO sponsorship_applications
                (organization, contact_name, contact_email, contact_phone,
                 tier, website, description, motivation, status, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([
                $a['organization'], $a['contact_name'], $a['email'], $a['phone'] ?: null,
                $a['tier'], $a['website'] ?: null, $a['description'] ?: null, $a['message'],
                'pending', date('Y-m-d H:i:s'),
            ]);
        return (int) $pdo->lastInsertId();
    }

    /** Teruskan pengajuan ke email tim (penerima sama dengan pesan halaman Kontak). */
    public static function notify(int $id, array $a): bool
    {
        $to = ContactInbox::recipient();
        if ($to === '') {
            error_log('[SponsorApplications] tidak ada penerima email: isi Admin → Sistem → Kontak, atau ADMIN_EMAILS');
            return false;
        }
        $e = static fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
        $rows = [
            'Organisasi' => $a['organization'],
            'Jenis'      => $a['org_type'] ?: '—',
            'Negara'     => $a['country'] ?: '—',
            'Tier'       => ucfirst((string) $a['tier']),
            'Kontak'     => $a['contact_name'],
            'Email'      => $a['email'],
            'Telepon'    => $a['phone'] ?: '—',
            'Website'    => $a['website'] ?: '—',
        ];
        $table = '';
        foreach ($rows as $k => $v) {
            $table .= '<tr><td style="padding:4px 12px 4px 0;color:#64748b">' . $k . '</td><td style="padding:4px 0">' . $e($v) . '</td></tr>';
        }
        $body = '<div style="font-family:system-ui,sans-serif;font-size:14px;color:#0f172a">'
            . '<p style="margin:0 0 12px"><strong>Pengajuan sponsor baru</strong> (#' . $id . ')</p>'
            . '<table style="border-collapse:collapse;margin-bottom:12px">' . $table . '</table>'
            . '<div style="white-space:pre-wrap;padding:12px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">' . $e($a['message']) . '</div>'
            . '<p style="margin:12px 0 0;color:#64748b;font-size:12px">Kelola di Admin → Sistem → Pengajuan Sponsor. Balas email ini untuk menjawab pemohon.</p></div>';
        try {
            return MailService::getInstance()->send($to, '[Sciecola Sponsor] ' . mb_substr((string) $a['organization'], 0, 100), $body, ['reply_to' => $a['email']]);
        } catch (Throwable $ex) {
            error_log('[SponsorApplications] ' . $ex->getMessage());
            return false;
        }
    }

    /** @return array{items: list<array<string,mixed>>, counts: array<string,int>} */
    public static function list(?string $status, int $limit = 100, int $offset = 0): array
    {
        $pdo = self::pdo();
        $where = '';
        $args  = [];
        if ($status !== null && in_array($status, self::STATUSES, true)) {
            $where = 'WHERE status = ?';
            $args[] = $status;
        }
        $limit  = max(1, min(200, $limit));
        $offset = max(0, $offset);
        $st = $pdo->prepare("SELECT id, organization, contact_name, contact_email, contact_phone, tier, website,
                description, motivation, status, submitted_at
            FROM sponsorship_applications $where ORDER BY id DESC LIMIT $limit OFFSET $offset");
        $st->execute($args);
        $items = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($items as &$r) {
            $r['id'] = (int) $r['id'];
        }
        unset($r);
        $counts = array_fill_keys(self::STATUSES, 0);
        foreach ($pdo->query('SELECT status, COUNT(*) AS n FROM sponsorship_applications GROUP BY status') as $row) {
            $counts[(string) $row['status']] = (int) $row['n'];
        }
        return ['items' => $items, 'counts' => $counts];
    }

    public static function setStatus(int $id, string $status): bool
    {
        if (!in_array($status, self::STATUSES, true)) {
            return false;
        }
        $st = self::pdo()->prepare('UPDATE sponsorship_applications SET status = ? WHERE id = ?');
        $st->execute([$status, $id]);
        if ($st->rowCount() > 0) {
            return true;
        }
        $chk = self::pdo()->prepare('SELECT 1 FROM sponsorship_applications WHERE id = ?');
        $chk->execute([$id]);
        return (bool) $chk->fetchColumn();
    }
}
