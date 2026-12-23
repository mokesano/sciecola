<?php
declare(strict_types=1);

/**
 * @file api/wrapper/user_preferences.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup api
 * @brief API untuk manajemen preferensi pengguna.
 * 
 * User Preferences API
 * GET  /api/user_preferences.php          preferensi akun yang sedang masuk
 * POST /api/user_preferences.php          simpan (PUT diblokir .htaccess)
 *
 * Berlaku sama untuk semua akun (src/Auth/Preferences.php): akun ber-ORCID disimpan di
 * user_preferences, akun yang belum menautkan ORCID di account_preferences. Dulu endpoint ini
 * mewajibkan ORCID, sehingga akun tanpa ORCID tidak bisa mengatur notifikasi maupun privasi.
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
header('Content-Type: application/json; charset=utf-8');

try {
    if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
    $configFile = ROOT_PATH . '/config/config.php';
    if (file_exists($configFile)) require_once $configFile;
    require_once ROOT_PATH . '/includes/autoload.php';

    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET') {
        echo json_encode(getUserPreferences(\Sciecola\Auth\UserAuth::requireUser()));
    } elseif ($method === 'PUT' || $method === 'POST') { // .htaccess memblokir PUT; frontend memakai POST
        echo json_encode(updateUserPreferences());
    } else {
        http_response_code(405);
        echo json_encode(['status' => 'error', 'message' => 'Method not allowed']);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}

function getUserPreferences(array $user): array {
    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        http_response_code(503);
        return ['status' => 'error', 'message' => 'Database not configured'];
    }

    try {
        $prefs = \Sciecola\Auth\Preferences::row($pdo, $user);
        $customPrefs = json_decode((string) ($prefs['custom_preferences'] ?? '{}'), true);

        return [
            'status' => 'success',
            'preferences' => [
                'orcid'    => ($user['orcid'] ?? '') !== '' ? strtoupper((string) $user['orcid']) : null,
                'language' => $prefs['language'],
                'timezone' => $prefs['timezone'],
                'theme'    => $prefs['theme'],
                'notification' => [
                    'email_digest'  => $prefs['notification_email_digest'],
                    'push_enabled'  => (bool)$prefs['notification_push_enabled'],
                    'email_enabled' => (bool)$prefs['notification_email_enabled'],
                    'in_app_enabled' => (bool)$prefs['notification_in_app_enabled']
                ],
                'notification_preferences' => [
                    'research_area' => (bool)$prefs['research_area_notifications'],
                    'collaboration' => (bool)$prefs['collaboration_notifications'],
                    'opportunity'   => (bool)$prefs['opportunity_notifications'],
                    'system'        => (bool)$prefs['system_notifications']
                ],
                'privacy' => [
                    'profile_visibility'  => $prefs['privacy_profile_visibility'],
                    'show_affiliations'   => (bool)$prefs['privacy_show_affiliations'],
                    'show_publications'   => (bool)$prefs['privacy_show_publications'],
                    'show_collaborations' => (bool)$prefs['privacy_show_collaborations']
                ],
                'newsletter_subscribed' => (bool)$prefs['newsletter_subscribed'],
                'custom_preferences'    => is_array($customPrefs) ? $customPrefs : []
            ],
            'timestamp' => date('c')
        ];
    } catch (Exception $e) {
        error_log($e->getMessage());
        http_response_code(500);
        return ['status' => 'error', 'message' => 'Failed to load preferences'];
    }
}

/**
 * Assembles UPDATE clause data for all preference groups.
 * Returns ['updates' => string[], 'params' => mixed[]].
 */
function collectPreferenceUpdates(array $input): array {
    $updates = [];
    $params  = [];

    $basicFields = ['language' => 10, 'timezone' => 50, 'theme' => 20];
    foreach ($basicFields as $field => $maxLen) {
        if (isset($input[$field]) && is_string($input[$field]) && preg_match('/^[A-Za-z0-9_\/+\-]{1,' . $maxLen . '}$/', $input[$field])) {
            $updates[] = "$field = ?";
            $params[]  = $input[$field];
        }
    }

    if (isset($input['newsletter_subscribed'])) {
        $updates[] = 'newsletter_subscribed = ?';
        $params[]  = $input['newsletter_subscribed'] ? 1 : 0;
    }

    // email_digest berupa teks, bukan boolean.
    $digest = $input['notification']['email_digest'] ?? null;
    if (in_array($digest, ['daily', 'weekly', 'monthly', 'never'], true)) {
        $updates[] = 'notification_email_digest = ?';
        $params[]  = $digest;
    }
    $notificationMapping = [
        'push_enabled' => 'notification_push_enabled',
        'email_enabled' => 'notification_email_enabled',
        'in_app_enabled' => 'notification_in_app_enabled'
    ];
    applyBooleanMapping($input['notification'] ?? [], $notificationMapping, $updates, $params);

    $topicMapping = [
        'research_area' => 'research_area_notifications',
        'collaboration' => 'collaboration_notifications',
        'opportunity' => 'opportunity_notifications',
        'system' => 'system_notifications'
    ];
    applyBooleanMapping($input['notification_preferences'] ?? [], $topicMapping, $updates, $params);

    $privacyMapping = [
        'show_affiliations' => 'privacy_show_affiliations',
        'show_publications' => 'privacy_show_publications',
        'show_collaborations' => 'privacy_show_collaborations'
    ];
    applyPrivacyMapping($input['privacy'] ?? [], $privacyMapping, $updates, $params);

    return ['updates' => $updates, 'params' => $params];
}

function applyBooleanMapping(array $groupInput, array $mapping, array &$updates, array &$params): void {
    foreach ($mapping as $inputKey => $dbCol) {
        if (isset($groupInput[$inputKey])) {
            $updates[] = "$dbCol = ?";
            $params[] = $groupInput[$inputKey] ? 1 : 0;
        }
    }
}

function applyPrivacyMapping(array $privacyInput, array $mapping, array &$updates, array &$params): void {
    if (in_array($privacyInput['profile_visibility'] ?? null, ['public', 'registered', 'private'], true)) {
        $updates[] = 'privacy_profile_visibility = ?';
        $params[] = $privacyInput['profile_visibility'];
    }

    foreach ($mapping as $inputKey => $dbCol) {
        if (isset($privacyInput[$inputKey])) {
            $updates[] = "$dbCol = ?";
            $params[] = $privacyInput[$inputKey] ? 1 : 0;
        }
    }
}

function updateUserPreferences(): array {
    $input = json_decode(file_get_contents('php://input'), true);
    $user  = \Sciecola\Auth\UserAuth::requireUser(); // pemilik diambil dari sesi, bukan dari permintaan

    $pdo = \Sciecola\Database\Db::pdo();
    if ($pdo === null) {
        return ['status' => 'error', 'message' => 'Database not configured'];
    }

    try {
        $collected = collectPreferenceUpdates(is_array($input) ? $input : []);
        if (empty($collected['updates'])) {
            return ['status' => 'error', 'message' => 'No preferences to update'];
        }
        \Sciecola\Auth\Preferences::update($pdo, $user, $collected['updates'], $collected['params']);

        return [
            'status'    => 'success',
            'message'   => 'Preferences updated successfully',
            'timestamp' => date('c')
        ];
    } catch (Exception $e) {
        error_log($e->getMessage());
        return ['status' => 'error', 'message' => 'Failed to update preferences'];
    }
}

function getSampleUserPreferences(): array {
    return [
        'status' => 'success',
        'preferences' => [
            'orcid'    => '0000-0001-1234-5678',
            'language' => 'en',
            'timezone' => 'UTC',
            'theme'    => 'light',
            'notification' => [
                'email_digest'   => 'daily',
                'push_enabled'   => true,
                'email_enabled'  => true,
                'in_app_enabled' => true
            ],
            'notification_preferences' => [
                'research_area' => true,
                'collaboration' => true,
                'opportunity'   => true,
                'system'        => true
            ],
            'privacy' => [
                'profile_visibility'  => 'public',
                'show_affiliations'   => true,
                'show_publications'   => true,
                'show_collaborations' => false
            ],
            'newsletter_subscribed' => true,
            'custom_preferences'    => []
        ],
        'timestamp' => date('c')
    ];
}
