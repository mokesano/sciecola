<?php
declare(strict_types=1);
/**
 * @file includes/sciecolaUI.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 * 
 * @ingroup includes
 * @brief Frontend Shell for Khayrakha React App.
 *
 * Routes all non-API page requests to the React app entry point.
 * React handles routing via BrowserRouter (clean URLs such as /sinta/5972816);
 * public/.htaccess sends every page path here through index.php.
 * All API calls go through /api/* endpoints handled by bootstrap.php
 *
 * @version 1.0.0 - React + PHP Backend
 */

// HTML ini tidak boleh disimpan lama oleh browser: ia yang menunjuk ke versi JS/CSS terbaru.
header('Cache-Control: no-cache, must-revalidate');

// Nama file build tetap (sciecola-app.js), jadi tambahkan versi dari waktu build agar browser
// mengambil berkas baru setelah setiap build (.htaccess menyimpan JS/CSS selama 1 bulan).
$sciecolaAsset = static function (string $file): string {
    $mtime = @filemtime(ROOT_PATH . '/public/app/' . $file);
    return '/app/' . $file . ($mtime ? '?v=' . $mtime : '');
};

// Alamat kanonis = halaman yang sedang dibuka (tanpa query), bukan selalu beranda.
$sciecolaPath = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
if ($sciecolaPath === '/index.php') {
    $sciecolaPath = '/';
}
$sciecolaCanonical = htmlspecialchars('https://sciecola.sangia.org' . $sciecolaPath, ENT_QUOTES, 'UTF-8');

// Judul & deskripsi per halaman (beranda: judul situs; lainnya: "{halaman} - Sciecola",
// detail: "{nama} - {halaman} - Sciecola"). Dibaca mesin pencari & pratinjau tautan;
// setelah aplikasi dimuat, browser menyesuaikannya dengan bahasa pengguna (PageTitle.jsx).
try {
    $sciecolaMeta = \Sciecola\Support\PageMeta::for($sciecolaPath);
} catch (Throwable $e) {
    error_log('[sciecolaUI] ' . $e->getMessage());
    $sciecolaMeta = ['title' => 'SCIECOLA - Research Classification & Analysis',
                     'description' => 'Sciecola RCA uses a hybrid method combining keyword matching, semantic similarity, research depth, and causal analysis to assess research.'];
}
$sciecolaTitle = htmlspecialchars($sciecolaMeta['title'], ENT_QUOTES, 'UTF-8');
$sciecolaDesc  = htmlspecialchars($sciecolaMeta['description'], ENT_QUOTES, 'UTF-8');
?><!DOCTYPE html>
<html lang="id">
  <head>
    <title><?= $sciecolaTitle ?></title>
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="<?= $sciecolaDesc ?>">
    <meta name="keywords" content="Research, SDGs, sustainable development, research analysis, ORCID, DOI, classification" />
    <meta name="robots" content="INDEX,FOLLOW,NOARCHIVE,NOCACHE" />
    <meta name="access" content="Yes" />
    <meta name="applicable-device" content="pc,mobile" />
    <meta name="google-site-verification" content="9mVvrkXamiUxutovEQqEk2eiRcjLUWHLHcwssZo3GYs" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />

    <meta property="og:title" content="<?= $sciecolaTitle ?>" />
    <meta property="og:description" content="<?= $sciecolaDesc ?>" />
    <meta property="og:image" content="https://sciecola.sangia.org/assets/cover/sciecola-cover.jpg" />
    <meta property="og:image:alt" content="Sciecola - Research Classification &amp; Analysis" />
    <meta property="og:url" content="<?= $sciecolaCanonical ?>" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="id" />
    <meta property="fb:app_id" content="1575594642876231" />
    <meta property="publisher" content="//www.facebook.com/111429340332887" />
    <meta name="robots" content="max-image-preview:large" />
    
    <meta name="twitter:site" content="@Sciecola" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="<?= $sciecolaTitle ?>" />
    <meta name="twitter:description" content="<?= $sciecolaDesc ?>" />
    <meta name="twitter:image" content="https://sciecola.sangia.org/assets/cover/sciecola-cover.jpg" />
    <meta name="twitter:image:alt" content="Sciecola - Research Classification &amp; Analysis" />

    <meta name="website_owner" content="www.sangia.org" />
    <meta name="owner" content="PT. Sangia Research Media and Publishing" />
    <meta name="design" content="Rochmady and Sangia Publishing House AI Team" />
    <meta name="publisher" content="Sangia Publishing House" />

    <link rel="canonical" href="<?= $sciecolaCanonical ?>" />
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css" rel="stylesheet" />
    <!-- Tailwind sudah dikompilasi ke sciecola-app.css saat build (tanpa CDN). -->

    <script type="module" crossorigin src="<?= htmlspecialchars($sciecolaAsset('sciecola-app.js'), ENT_QUOTES, 'UTF-8') ?>"></script>
    <link rel="stylesheet" crossorigin href="<?= htmlspecialchars($sciecolaAsset('sciecola-app.css'), ENT_QUOTES, 'UTF-8') ?>">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>