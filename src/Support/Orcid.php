<?php

declare(strict_types=1);

namespace Sciecola\Support;

/**
 * @file src/Support/Orcid.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Validasi ORCID iD: pola XXXX-XXXX-XXXX-XXXX dan digit pemeriksa ISO 7064 MOD 11-2.
 *        ORCID yang lolos pola tetapi digit terakhirnya salah (salah ketik) ditolak sejak
 *        awal, sehingga tidak ada analisis, antrean, atau data yang dibuat untuknya.
 *        Pasangan di frontend: frontend-src/src/utils/orcid.js.
 */
final class Orcid
{
    public const PATTERN = '/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/';

    /** Bentuk baku (huruf X kapital, tanpa awalan https://orcid.org/), atau null bila tidak valid. */
    public static function normalize(string $value): ?string
    {
        $v = strtoupper(trim($value));
        $v = (string) preg_replace('#^(HTTPS?://)?(WWW\.)?ORCID\.ORG/#', '', $v);
        $v = rtrim($v, '/');
        return self::valid($v) ? $v : null;
    }

    public static function valid(string $value): bool
    {
        $v = strtoupper(trim($value));
        if (!preg_match(self::PATTERN, $v)) {
            return false;
        }
        $digits = str_replace('-', '', $v);
        $total = 0;
        for ($i = 0; $i < 15; $i++) {
            $total = ($total + (int) $digits[$i]) * 2;
        }
        $check = (12 - ($total % 11)) % 11;
        return $digits[15] === ($check === 10 ? 'X' : (string) $check);
    }

    /** Pola benar tetapi digit pemeriksa salah — untuk pesan yang lebih jelas. */
    public static function badChecksum(string $value): bool
    {
        $v = strtoupper(trim($value));
        return (bool) preg_match(self::PATTERN, $v) && !self::valid($v);
    }
}
