<?php

declare(strict_types=1);

namespace Sciecola\Researcher;

use PDO;
use Throwable;

/**
 * @file src/Researcher/AccountProfile.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Profil publik akun terdaftar yang belum menautkan ORCID (/sangiaid/{sangiaid}).
 *
 * Tanpa ORCID, publikasi tidak bisa dihubungkan ke akun, jadi profil ini hanya memuat data
 * yang benar-benar tercatat untuk akun itu di Sciecola: nama, sejak kapan bergabung, dan
 * aktivitas komunitas (postingan feed publik, komentar, suka yang diterima, suara kurasi).
 * Email, waktu login, dan peran akun tidak pernah dikirim. Postingan "internal" hanya
 * dihitung/ditampilkan untuk pengunjung yang sudah masuk.
 */
final class AccountProfile
{
    /** @return array<string,mixed>|null null bila akun tidak ada / nonaktif / belum terverifikasi */
    public static function build(PDO $pdo, int $userId, string $sangiaId, ?array $viewer): ?array
    {
        $st = $pdo->prepare('SELECT id, name, created_at, orcid, is_active, email_verified FROM user_accounts WHERE id = ?');
        $st->execute([$userId]);
        $u = $st->fetch(PDO::FETCH_ASSOC);
        if (!$u || !(int) $u['is_active'] || !(int) $u['email_verified'] || trim((string) $u['name']) === '') {
            return null;
        }

        $loggedIn = $viewer !== null;
        $isOwner  = $loggedIn && (int) ($viewer['id'] ?? 0) === $userId;
        $vis      = $loggedIn ? "('public','internal')" : "('public')";

        $posts = 0; $likes = 0; $commentsOnPosts = 0; $comments = 0; $votes = 0;
        $recent = [];
        $months = [];
        $since = date('Y-m-01', strtotime('-11 months'));
        try {
            $st = $pdo->prepare("SELECT COUNT(*), COALESCE(SUM(likes_count), 0), COALESCE(SUM(comments_count), 0)
                                 FROM feed_posts WHERE author_id = ? AND is_deleted = 0 AND visibility IN $vis");
            $st->execute([$userId]);
            [$posts, $likes, $commentsOnPosts] = array_map('intval', $st->fetch(PDO::FETCH_NUM) ?: [0, 0, 0]);

            $st = $pdo->prepare("SELECT id, title, content, likes_count, comments_count, created_at
                                 FROM feed_posts WHERE author_id = ? AND is_deleted = 0 AND visibility IN $vis
                                 ORDER BY created_at DESC LIMIT 5");
            $st->execute([$userId]);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $p) {
                $text = trim(preg_replace('/\s+/', ' ', strip_tags((string) $p['content'])) ?? '');
                $recent[] = [
                    'id' => (int) $p['id'], 'title' => $p['title'] !== null && $p['title'] !== '' ? (string) $p['title'] : null,
                    'excerpt' => mb_strlen($text) > 220 ? mb_substr($text, 0, 217) . '…' : $text,
                    'likes' => (int) $p['likes_count'], 'comments' => (int) $p['comments_count'], 'date' => (string) $p['created_at'],
                ];
            }

            $st = $pdo->prepare("SELECT created_at FROM feed_posts WHERE author_id = ? AND is_deleted = 0 AND visibility IN $vis AND created_at >= ?");
            $st->execute([$userId, $since]);
            foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $d) {
                $k = substr((string) $d, 0, 7);
                $months[$k]['posts'] = ($months[$k]['posts'] ?? 0) + 1;
            }
        } catch (Throwable) {
        }
        try {
            $st = $pdo->prepare('SELECT created_at FROM feed_post_comments WHERE author_id = ? AND is_deleted = 0');
            $st->execute([$userId]);
            foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $d) {
                $comments++;
                if ((string) $d >= $since) {
                    $k = substr((string) $d, 0, 7);
                    $months[$k]['comments'] = ($months[$k]['comments'] ?? 0) + 1;
                }
            }
        } catch (Throwable) {
        }
        try {
            $st = $pdo->prepare('SELECT COUNT(*) FROM opportunity_curation_votes WHERE user_id = ?');
            $st->execute([$userId]);
            $votes = (int) $st->fetchColumn();
        } catch (Throwable) {
        }

        $activity = [];
        for ($i = 11; $i >= 0; $i--) {
            $k = date('Y-m', strtotime("first day of -$i months"));
            $activity[] = ['month' => $k, 'posts' => $months[$k]['posts'] ?? 0, 'comments' => $months[$k]['comments'] ?? 0];
        }

        return [
            'kind'        => 'account',
            'sangiaId'    => $sangiaId,
            'verified'    => false, // tanpa ORCID tertaut: tidak diberi lencana verifikasi
            'name'        => trim((string) $u['name']),
            'memberSince' => $u['created_at'] ? substr((string) $u['created_at'], 0, 10) : null,
            'isOwner'     => $isOwner,
            'community'   => [
                'posts'            => $posts,
                'comments'         => $comments,
                'likesReceived'    => $likes,
                'commentsReceived' => $commentsOnPosts,
                'curationVotes'    => $votes,
            ],
            'activity'    => $activity,
            'recentPosts' => $recent,
        ];
    }
}
