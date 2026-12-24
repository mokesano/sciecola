<?php
declare(strict_types=1);

/**
 * @file api/wrapper/app_cron.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup api
 * @brief Pemicu cron aplikasi (src/Sdg/AppCron.php). Dipanggil frontend tanpa menunggu hasil
 *        (App.jsx, sekali per menit selama tab terlihat). Respons dikirim lebih dulu bila
 *        server mendukung, lalu putaran dikerjakan; putaran dibatasi sekali per menit untuk
 *        semua pengunjung, jadi panggilan lain langsung selesai.
 *
 * GET|POST /api/app_cron.php
 */

error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
if (!defined('ROOT_PATH')) define('ROOT_PATH', dirname(__DIR__, 2));
$configFile = ROOT_PATH . '/config/config.php';
if (file_exists($configFile)) require_once $configFile;
require_once ROOT_PATH . '/includes/autoload.php';

use Sciecola\Sdg\AppCron;
use Sciecola\Sdg\ProfileAnalysis;

while (ob_get_level()) ob_end_clean();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$last = AppCron::state();
$due  = time() - (int) ($last['last_run'] ?? 0) >= AppCron::INTERVAL;
echo json_encode(['status' => 'success', 'due' => $due, 'last_run_at' => $last['last_run_at'] ?? null]);
flush();

if (!$due) {
    exit;
}
ProfileAnalysis::finishRequest(); // tanpa dukungan server: putaran tetap jalan, pemanggil tidak menunggu hasil
ignore_user_abort(true);
@set_time_limit(300);
AppCron::tick();
