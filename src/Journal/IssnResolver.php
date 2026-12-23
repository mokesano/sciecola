<?php

declare(strict_types=1);

namespace Sciecola\Journal;

use PDO;
use Throwable;

/**
 * @file src/Journal/IssnResolver.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Melengkapi journals.issn / journals.e_issn dari Crossref.
 *
 * CacheMigrator membuat baris journals hanya dari judul + penerbit (cache SDG tidak membawa
 * ISSN), sehingga halaman /journals dulu memakai id cadangan "j{id}". Kelas ini mengambil
 * ISSN cetak/elektronik lewat DOI salah satu artikel jurnal tersebut
 * (GET api.crossref.org/works/{doi}, field "issn-type", atau "ISSN" bila tidak ada).
 *
 *  - Jurnal yang ISSN-nya ternyata sudah dimiliki baris lain (judul ditulis berbeda) tidak
 *    diberi ISSN ganda (issn UNIQUE): artikelnya dipindahkan ke baris yang sudah ber-ISSN.
 *    Baris lamanya dibiarkan (tanpa artikel, sehingga tidak tampil di /journals).
 *  - Hasil tiap jurnal dicatat di journal_issn_lookups; jurnal "not_found" baru dicoba lagi
 *    setelah RETRY_DAYS hari, jurnal "error" (jaringan/Crossref) dicoba lagi di jalan berikutnya.
 *
 * Dipanggil dari api/wrapper/cache_migration.php (Admin → Cache & DB, dan otomatis setelah
 * tiap batch migrasi) serta tools/cache-migrator.php (CLI / Cron Job cPanel).
 */
final class IssnResolver
{
    public const LOG_TABLE  = 'journal_issn_lookups';
    private const RETRY_DAYS = 30;
    private const DOIS_PER_JOURNAL = 3;

    public function __construct(private PDO $pdo)
    {
    }

    /**
     * Bentuk baku "XXXX-XXXX" (huruf X kapital) bila digit pemeriksa ISSN benar; selain itu null.
     */
    public static function normalize(?string $value): ?string
    {
        $raw = strtoupper(preg_replace('/[^0-9Xx]/', '', (string) $value) ?? '');
        if (!preg_match('/^\d{7}[\dX]$/', $raw)) {
            return null;
        }
        $sum = 0;
        for ($i = 0; $i < 7; $i++) {
            $sum += (int) $raw[$i] * (8 - $i);
        }
        $check = (11 - $sum % 11) % 11;
        $expected = $check === 10 ? 'X' : (string) $check;
        if ($raw[7] !== $expected) {
            return null;
        }
        return substr($raw, 0, 4) . '-' . substr($raw, 4);
    }

    /**
     * ISSN wadah (jurnal) sebuah DOI menurut Crossref.
     *
     * @return array{print: ?string, electronic: ?string}|null  null = permintaan gagal (coba lagi nanti)
     */
    public static function fromCrossref(string $doi): ?array
    {
        if (!function_exists('curl_init')) {
            return null;
        }
        $mailto = (string) (getenv('CROSSREF_MAILTO') ?: 'sciecola@sangia.org');
        $ch = curl_init('https://api.crossref.org/works/' . rawurlencode($doi));
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT        => 8,
            CURLOPT_USERAGENT      => 'SciecolaBot/1.0 (mailto:' . $mailto . ')',
            CURLOPT_HTTPHEADER     => ['Accept: application/json'],
        ]);
        $body = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($code === 404) {
            return ['print' => null, 'electronic' => null]; // DOI tidak dikenal Crossref
        }
        if ($code !== 200 || !is_string($body)) {
            return null;
        }
        $msg = json_decode($body, true)['message'] ?? null;
        if (!is_array($msg)) {
            return null;
        }

        $print = null;
        $electronic = null;
        foreach ((array) ($msg['issn-type'] ?? []) as $it) {
            $v = self::normalize($it['value'] ?? null);
            if ($v === null) {
                continue;
            }
            if (($it['type'] ?? '') === 'electronic') {
                $electronic ??= $v;
            } else {
                $print ??= $v;
            }
        }
        if ($print === null && $electronic === null) {
            $list = array_values(array_filter(array_map([self::class, 'normalize'], (array) ($msg['ISSN'] ?? []))));
            $print = $list[0] ?? null;
            $electronic = $list[1] ?? null;
        }
        if ($print !== null && $print === $electronic) {
            $electronic = null;
        }
        return ['print' => $print, 'electronic' => $electronic];
    }

    public function ensureTable(): void
    {
        $this->pdo->exec(
            'CREATE TABLE IF NOT EXISTS ' . self::LOG_TABLE . ' (
                journal_id INT NOT NULL PRIMARY KEY,
                status     VARCHAR(16) NOT NULL,
                attempts   INT NOT NULL DEFAULT 0,
                checked_at VARCHAR(19) NOT NULL
            )'
        );
    }

    /** Jumlah jurnal (yang punya artikel) tanpa ISSN yang masih perlu dicari. */
    public function pendingCount(): int
    {
        [$sql, $params] = $this->candidateSql();
        $st = $this->pdo->prepare('SELECT COUNT(*) FROM (' . $sql . ') x');
        $st->execute($params);
        return (int) $st->fetchColumn();
    }

    /**
     * Cari ISSN untuk paling banyak $limit jurnal dalam $budget detik.
     *
     * @return array{checked:int, found:int, merged:int, not_found:int, errors:int, remaining:int}
     */
    public function fill(int $limit = 10, float $budget = 20.0): array
    {
        $this->ensureTable();
        $start = microtime(true);
        $out = ['checked' => 0, 'found' => 0, 'merged' => 0, 'not_found' => 0, 'errors' => 0, 'remaining' => 0];

        [$sql, $params] = $this->candidateSql();
        $st = $this->pdo->prepare($sql . ' ORDER BY j.id LIMIT ' . max(1, $limit));
        $st->execute($params);
        $journals = $st->fetchAll(PDO::FETCH_ASSOC);

        $doiSt = $this->pdo->prepare(
            'SELECT doi FROM publications WHERE journal_id = ? ORDER BY citation_count DESC, doi LIMIT ' . self::DOIS_PER_JOURNAL
        );

        foreach ($journals as $j) {
            if (microtime(true) - $start > $budget) {
                break;
            }
            $jid = (int) $j['id'];
            $doiSt->execute([$jid]);
            $dois = $doiSt->fetchAll(PDO::FETCH_COLUMN);

            $result = null;
            $failed = false;
            foreach ($dois as $doi) {
                $r = self::fromCrossref((string) $doi);
                if ($r === null) {
                    $failed = true;
                    break;
                }
                if ($r['print'] !== null || $r['electronic'] !== null) {
                    $result = $r;
                    break;
                }
                usleep(100000); // sopan terhadap Crossref
            }
            $out['checked']++;

            if ($result !== null) {
                try {
                    $merged = $this->apply($jid, $result['print'], $result['electronic']);
                    $out[$merged ? 'merged' : 'found']++;
                    $this->log($jid, $merged ? 'merged' : 'found');
                } catch (Throwable $e) {
                    error_log('[IssnResolver] jurnal ' . $jid . ': ' . $e->getMessage());
                    $out['errors']++;
                    $this->log($jid, 'error');
                }
            } elseif ($failed) {
                $out['errors']++;
                $this->log($jid, 'error');
            } else {
                $out['not_found']++;
                $this->log($jid, 'not_found');
            }
        }

        $out['remaining'] = $this->pendingCount();
        return $out;
    }

    /**
     * Simpan ISSN ke jurnal, atau pindahkan artikelnya ke jurnal yang sudah memegang ISSN itu.
     * @return bool true bila digabung ke jurnal lain
     */
    private function apply(int $jid, ?string $print, ?string $electronic): bool
    {
        $values = array_values(array_filter([$print, $electronic]));
        $place = implode(',', array_fill(0, count($values), '?'));
        $st = $this->pdo->prepare(
            "SELECT id, issn, e_issn FROM journals WHERE id <> ? AND (issn IN ($place) OR e_issn IN ($place)) ORDER BY id LIMIT 1"
        );
        $st->execute(array_merge([$jid], $values, $values));
        $owner = $st->fetch(PDO::FETCH_ASSOC);

        $this->pdo->beginTransaction();
        try {
            if ($owner) {
                $oid = (int) $owner['id'];
                $this->pdo->prepare('UPDATE publications SET journal_id = ? WHERE journal_id = ?')->execute([$oid, $jid]);
                // Lengkapi ISSN pemilik yang masih kosong (tanpa menimpa yang sudah ada).
                if (empty($owner['issn']) && $print !== null && $print !== $owner['e_issn']) {
                    $this->pdo->prepare('UPDATE journals SET issn = ? WHERE id = ?')->execute([$print, $oid]);
                }
                if (empty($owner['e_issn']) && $electronic !== null && $electronic !== $owner['issn']) {
                    $this->pdo->prepare('UPDATE journals SET e_issn = ? WHERE id = ?')->execute([$electronic, $oid]);
                }
            } else {
                $this->pdo->prepare('UPDATE journals SET issn = ?, e_issn = ? WHERE id = ?')->execute([$print, $electronic, $jid]);
            }
            $this->pdo->commit();
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
        return (bool) $owner;
    }

    private function log(int $jid, string $status): void
    {
        $now = date('Y-m-d H:i:s');
        $up = $this->pdo->prepare('UPDATE ' . self::LOG_TABLE . ' SET status = ?, attempts = attempts + 1, checked_at = ? WHERE journal_id = ?');
        $up->execute([$status, $now, $jid]);
        if ($up->rowCount() === 0) {
            $this->pdo->prepare('INSERT INTO ' . self::LOG_TABLE . ' (journal_id, status, attempts, checked_at) VALUES (?, ?, 1, ?)')
                ->execute([$jid, $status, $now]);
        }
    }

    /** @return array{0: string, 1: array<int, string>} */
    private function candidateSql(): array
    {
        $this->ensureTable();
        $sql = "SELECT j.id FROM journals j
                WHERE (j.issn IS NULL OR j.issn = '') AND (j.e_issn IS NULL OR j.e_issn = '')
                  AND EXISTS (SELECT 1 FROM publications p WHERE p.journal_id = j.id)
                  AND NOT EXISTS (
                      SELECT 1 FROM " . self::LOG_TABLE . " l
                      WHERE l.journal_id = j.id AND l.status <> 'error' AND l.checked_at > ?
                  )";
        return [$sql, [date('Y-m-d H:i:s', time() - self::RETRY_DAYS * 86400)]];
    }
}
