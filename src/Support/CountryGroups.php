<?php

declare(strict_types=1);

namespace Sciecola\Support;

/**
 * @file src/Support/CountryGroups.php
 *
 * Copyright (c) 2017-2026 Sangia Publishing House
 * Copyright (c) 2017-2026 Rochmady
 * Distributed under the MIT License.
 *
 * @ingroup src
 * @brief Kode negara (ISO 3166-1 alpha-2) dan kelompok negara untuk filter peringkat.
 *
 * Data negara di Sciecola bercampur: kode ISO dari afiliasi ORCID ("ID") dan nama negara
 * dari data lama ("Indonesia", "United States of America", "Korea Selatan"). iso() menormalkan
 * keduanya ke kode ISO; nama Inggris/Indonesia dibuat dari data CLDR (Unicode).
 *
 * Kelompok (keanggotaan diperiksa Desember 2026):
 *   G7 (7), G20 (19 negara anggota; Uni Eropa & Uni Afrika adalah anggota blok, bukan negara),
 *   OECD (38), Uni Eropa (27), BRICS (11 — termasuk Indonesia sejak Januari 2025 dan Arab Saudi
 *   sebagaimana daftar resmi keketuaan BRICS 2026), ASEAN (11 — termasuk Timor-Leste sejak
 *   26 Oktober 2025), APEC (21 ekonomi, termasuk Hong Kong & Taiwan),
 *   serta lima benua: Asia, Eropa, Afrika, Amerika (Utara, Tengah, Karibia & Selatan), Oseania
 *   (pembagian mengikuti UN M49; Turki & Siprus = Asia, Rusia = Eropa; Antarktika tidak dihitung).
 * Ubah daftar di bawah bila keanggotaan berubah.
 */
final class CountryGroups
{
    /** ISO2 → benua: AF, AN, AS, EU, NA, OC, SA */
    private const CONTINENT = [
        'AC' => 'AF', 'AD' => 'EU', 'AE' => 'AS', 'AF' => 'AS', 'AG' => 'NA', 'AI' => 'NA', 'AL' => 'EU', 'AM' => 'AS', 'AO' => 'AF', 'AQ' => 'AN',
        'AR' => 'SA', 'AS' => 'OC', 'AT' => 'EU', 'AU' => 'OC', 'AW' => 'NA', 'AX' => 'EU', 'AZ' => 'AS', 'BA' => 'EU', 'BB' => 'NA', 'BD' => 'AS',
        'BE' => 'EU', 'BF' => 'AF', 'BG' => 'EU', 'BH' => 'AS', 'BI' => 'AF', 'BJ' => 'AF', 'BL' => 'NA', 'BM' => 'NA', 'BN' => 'AS', 'BO' => 'SA',
        'BQ' => 'NA', 'BR' => 'SA', 'BS' => 'NA', 'BT' => 'AS', 'BV' => 'AN', 'BW' => 'AF', 'BY' => 'EU', 'BZ' => 'NA', 'CA' => 'NA', 'CC' => 'OC',
        'CD' => 'AF', 'CF' => 'AF', 'CG' => 'AF', 'CH' => 'EU', 'CI' => 'AF', 'CK' => 'OC', 'CL' => 'SA', 'CM' => 'AF', 'CN' => 'AS', 'CO' => 'SA',
        'CP' => 'OC', 'CQ' => 'EU', 'CR' => 'NA', 'CU' => 'NA', 'CV' => 'AF', 'CW' => 'NA', 'CX' => 'OC', 'CY' => 'AS', 'CZ' => 'EU', 'DE' => 'EU',
        'DG' => 'AS', 'DJ' => 'AF', 'DK' => 'EU', 'DM' => 'NA', 'DO' => 'NA', 'DZ' => 'AF', 'EA' => 'AF', 'EC' => 'SA', 'EE' => 'EU', 'EG' => 'AF',
        'EH' => 'AF', 'ER' => 'AF', 'ES' => 'EU', 'ET' => 'AF', 'FI' => 'EU', 'FJ' => 'OC', 'FK' => 'SA', 'FM' => 'OC', 'FO' => 'EU', 'FR' => 'EU',
        'GA' => 'AF', 'GB' => 'EU', 'GD' => 'NA', 'GE' => 'AS', 'GF' => 'SA', 'GG' => 'EU', 'GH' => 'AF', 'GI' => 'EU', 'GL' => 'NA', 'GM' => 'AF',
        'GN' => 'AF', 'GP' => 'NA', 'GQ' => 'AF', 'GR' => 'EU', 'GS' => 'SA', 'GT' => 'NA', 'GU' => 'OC', 'GW' => 'AF', 'GY' => 'SA', 'HK' => 'AS',
        'HM' => 'AN', 'HN' => 'NA', 'HR' => 'EU', 'HT' => 'NA', 'HU' => 'EU', 'IC' => 'AF', 'ID' => 'AS', 'IE' => 'EU', 'IL' => 'AS', 'IM' => 'EU',
        'IN' => 'AS', 'IO' => 'AS', 'IQ' => 'AS', 'IR' => 'AS', 'IS' => 'EU', 'IT' => 'EU', 'JE' => 'EU', 'JM' => 'NA', 'JO' => 'AS', 'JP' => 'AS',
        'KE' => 'AF', 'KG' => 'AS', 'KH' => 'AS', 'KI' => 'OC', 'KM' => 'AF', 'KN' => 'NA', 'KP' => 'AS', 'KR' => 'AS', 'KW' => 'AS', 'KY' => 'NA',
        'KZ' => 'AS', 'LA' => 'AS', 'LB' => 'AS', 'LC' => 'NA', 'LI' => 'EU', 'LK' => 'AS', 'LR' => 'AF', 'LS' => 'AF', 'LT' => 'EU', 'LU' => 'EU',
        'LV' => 'EU', 'LY' => 'AF', 'MA' => 'AF', 'MC' => 'EU', 'MD' => 'EU', 'ME' => 'EU', 'MF' => 'NA', 'MG' => 'AF', 'MH' => 'OC', 'MK' => 'EU',
        'ML' => 'AF', 'MM' => 'AS', 'MN' => 'AS', 'MO' => 'AS', 'MP' => 'OC', 'MQ' => 'NA', 'MR' => 'AF', 'MS' => 'NA', 'MT' => 'EU', 'MU' => 'AF',
        'MV' => 'AS', 'MW' => 'AF', 'MX' => 'NA', 'MY' => 'AS', 'MZ' => 'AF', 'NA' => 'AF', 'NC' => 'OC', 'NE' => 'AF', 'NF' => 'OC', 'NG' => 'AF',
        'NI' => 'NA', 'NL' => 'EU', 'NO' => 'EU', 'NP' => 'AS', 'NR' => 'OC', 'NU' => 'OC', 'NZ' => 'OC', 'OM' => 'AS', 'PA' => 'NA', 'PE' => 'SA',
        'PF' => 'OC', 'PG' => 'OC', 'PH' => 'AS', 'PK' => 'AS', 'PL' => 'EU', 'PM' => 'NA', 'PN' => 'OC', 'PR' => 'NA', 'PS' => 'AS', 'PT' => 'EU',
        'PW' => 'OC', 'PY' => 'SA', 'QA' => 'AS', 'RE' => 'AF', 'RO' => 'EU', 'RS' => 'EU', 'RU' => 'EU', 'RW' => 'AF', 'SA' => 'AS', 'SB' => 'OC',
        'SC' => 'AF', 'SD' => 'AF', 'SE' => 'EU', 'SG' => 'AS', 'SH' => 'AF', 'SI' => 'EU', 'SJ' => 'EU', 'SK' => 'EU', 'SL' => 'AF', 'SM' => 'EU',
        'SN' => 'AF', 'SO' => 'AF', 'SR' => 'SA', 'SS' => 'AF', 'ST' => 'AF', 'SV' => 'NA', 'SX' => 'NA', 'SY' => 'AS', 'SZ' => 'AF', 'TA' => 'AF',
        'TC' => 'NA', 'TD' => 'AF', 'TF' => 'AN', 'TG' => 'AF', 'TH' => 'AS', 'TJ' => 'AS', 'TK' => 'OC', 'TL' => 'AS', 'TM' => 'AS', 'TN' => 'AF',
        'TO' => 'OC', 'TR' => 'AS', 'TT' => 'NA', 'TV' => 'OC', 'TW' => 'AS', 'TZ' => 'AF', 'UA' => 'EU', 'UG' => 'AF', 'UM' => 'OC', 'US' => 'NA',
        'UY' => 'SA', 'UZ' => 'AS', 'VA' => 'EU', 'VC' => 'NA', 'VE' => 'SA', 'VG' => 'NA', 'VI' => 'NA', 'VN' => 'AS', 'VU' => 'OC', 'WF' => 'OC',
        'WS' => 'OC', 'YE' => 'AS', 'YT' => 'AF', 'ZA' => 'AF', 'ZM' => 'AF', 'ZW' => 'AF',
    ];

    /** @var array<string, list<string>> anggota tiap blok (ISO2) */
    private const BLOCS = [
        'g7' => ['US', 'GB', 'FR', 'DE', 'IT', 'JP', 'CA'],
        'g20' => ['AR', 'AU', 'BR', 'CA', 'CN', 'FR', 'DE', 'IN', 'ID', 'IT', 'JP', 'KR', 'MX', 'RU', 'SA', 'ZA', 'TR', 'GB', 'US'],
        'oecd' => ['AU', 'AT', 'BE', 'CA', 'CL', 'CO', 'CR', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IL', 'IT', 'JP', 'KR', 'LV', 'LT', 'LU', 'MX', 'NL', 'NZ', 'NO', 'PL', 'PT', 'SK', 'SI', 'ES', 'SE', 'CH', 'TR', 'GB', 'US'],
        'eu' => ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'],
        'brics' => ['BR', 'RU', 'IN', 'CN', 'ZA', 'EG', 'ET', 'IR', 'AE', 'SA', 'ID'],
        'asean' => ['BN', 'KH', 'ID', 'LA', 'MY', 'MM', 'PH', 'SG', 'TH', 'VN', 'TL'],
        'apec' => ['AU', 'BN', 'CA', 'CL', 'CN', 'HK', 'ID', 'JP', 'KR', 'MY', 'MX', 'NZ', 'PG', 'PE', 'PH', 'RU', 'SG', 'TW', 'TH', 'US', 'VN'],
    ];

    /** id kelompok benua (lima benua) → kode benua di CONTINENT */
    private const CONTINENTS = [
        'asia' => ['AS'], 'europe' => ['EU'], 'africa' => ['AF'],
        'america' => ['NA', 'SA'], 'oceania' => ['OC'],
    ];

    /** nama negara (dinormalkan: huruf kecil, tanpa aksen/tanda baca) → ISO2 */
    private const ALIASES = [
        'afganistan' => 'AF', 'afghanistan' => 'AF', 'afrika selatan' => 'ZA', 'aland islands' => 'AX', 'albania' => 'AL', 'algeria' => 'DZ',
        'aljazair' => 'DZ', 'america' => 'US', 'american samoa' => 'AS', 'amerika serikat' => 'US', 'andorra' => 'AD', 'angola' => 'AO',
        'anguilla' => 'AI', 'antarctica' => 'AQ', 'antarktika' => 'AQ', 'antigua and barbuda' => 'AG', 'antigua dan barbuda' => 'AG', 'arab saudi' => 'SA',
        'argentina' => 'AR', 'armenia' => 'AM', 'aruba' => 'AW', 'ascension island' => 'AC', 'australia' => 'AU', 'austria' => 'AT',
        'azerbaijan' => 'AZ', 'bahama' => 'BS', 'bahamas' => 'BS', 'bahrain' => 'BH', 'bangladesh' => 'BD', 'barbados' => 'BB',
        'belanda' => 'NL', 'belanda karibia' => 'BQ', 'belarus' => 'BY', 'belgia' => 'BE', 'belgium' => 'BE', 'belize' => 'BZ',
        'benin' => 'BJ', 'bermuda' => 'BM', 'bhutan' => 'BT', 'bolivia' => 'BO', 'bolivia plurinational state of' => 'BO', 'bosnia and herzegovina' => 'BA',
        'bosnia dan herzegovina' => 'BA', 'botswana' => 'BW', 'bouvet island' => 'BV', 'brasil' => 'BR', 'brazil' => 'BR', 'britain' => 'GB',
        'british indian ocean territory' => 'IO', 'british virgin islands' => 'VG', 'brunei' => 'BN', 'brunei darussalam' => 'BN', 'bulgaria' => 'BG', 'burkina faso' => 'BF',
        'burma' => 'MM', 'burundi' => 'BI', 'cambodia' => 'KH', 'cameroon' => 'CM', 'canada' => 'CA', 'canary islands' => 'IC',
        'cape verde' => 'CV', 'caribbean netherlands' => 'BQ', 'cayman islands' => 'KY', 'ceko' => 'CZ', 'central african republic' => 'CF', 'ceuta and melilla' => 'EA',
        'ceuta dan melilla' => 'EA', 'chad' => 'TD', 'chile' => 'CL', 'china' => 'CN', 'china mainland' => 'CN', 'christmas island' => 'CX',
        'cile' => 'CL', 'cina' => 'CN', 'clipperton island' => 'CP', 'cocos keeling islands' => 'CC', 'colombia' => 'CO', 'comoros' => 'KM',
        'congo brazzaville' => 'CG', 'congo kinshasa' => 'CD', 'congo the democratic republic of the' => 'CD', 'cook islands' => 'CK', 'costa rica' => 'CR', 'cote d ivoire' => 'CI',
        'croatia' => 'HR', 'cuba' => 'CU', 'curacao' => 'CW', 'cyprus' => 'CY', 'czech republic' => 'CZ', 'czechia' => 'CZ',
        'democratic republic of the congo' => 'CD', 'denmark' => 'DK', 'deutschland' => 'DE', 'diego garcia' => 'DG', 'djibouti' => 'DJ', 'dominica' => 'DM',
        'dominican republic' => 'DO', 'dominika' => 'DM', 'dr congo' => 'CD', 'east timor' => 'TL', 'ecuador' => 'EC', 'egypt' => 'EG',
        'ekuador' => 'EC', 'el salvador' => 'SV', 'emirat arab' => 'AE', 'england' => 'GB', 'equatorial guinea' => 'GQ', 'eritrea' => 'ER',
        'espana' => 'ES', 'estonia' => 'EE', 'eswatini' => 'SZ', 'ethiopia' => 'ET', 'etiopia' => 'ET', 'falkland islands' => 'FK',
        'faroe islands' => 'FO', 'fiji' => 'FJ', 'filipina' => 'PH', 'finland' => 'FI', 'finlandia' => 'FI', 'france' => 'FR',
        'french guiana' => 'GF', 'french polynesia' => 'PF', 'french southern territories' => 'TF', 'gabon' => 'GA', 'gambia' => 'GM', 'georgia' => 'GE',
        'georgia selatan and kep sandwich selatan' => 'GS', 'germany' => 'DE', 'ghana' => 'GH', 'gibraltar' => 'GI', 'great britain' => 'GB', 'greece' => 'GR',
        'greenland' => 'GL', 'grenada' => 'GD', 'guadeloupe' => 'GP', 'guam' => 'GU', 'guatemala' => 'GT', 'guernsey' => 'GG',
        'guinea' => 'GN', 'guinea bissau' => 'GW', 'guinea ekuatorial' => 'GQ', 'guyana' => 'GY', 'guyana prancis' => 'GF', 'haiti' => 'HT',
        'heard and mcdonald islands' => 'HM', 'holland' => 'NL', 'honduras' => 'HN', 'hong kong dak tiongkok' => 'HK', 'hong kong sar' => 'HK', 'hong kong sar china' => 'HK',
        'hungaria' => 'HU', 'hungary' => 'HU', 'iceland' => 'IS', 'india' => 'IN', 'indonesia' => 'ID', 'inggris' => 'GB',
        'inggris raya' => 'GB', 'irak' => 'IQ', 'iran' => 'IR', 'iran islamic republic of' => 'IR', 'iraq' => 'IQ', 'ireland' => 'IE',
        'irlandia' => 'IE', 'islandia' => 'IS', 'isle of man' => 'IM', 'israel' => 'IL', 'italia' => 'IT', 'italy' => 'IT',
        'ivory coast' => 'CI', 'jamaica' => 'JM', 'jamaika' => 'JM', 'japan' => 'JP', 'jepang' => 'JP', 'jerman' => 'DE',
        'jersey' => 'JE', 'jibuti' => 'DJ', 'jordan' => 'JO', 'kaledonia baru' => 'NC', 'kamboja' => 'KH', 'kamerun' => 'CM',
        'kanada' => 'CA', 'kazakhstan' => 'KZ', 'kenya' => 'KE', 'kepulauan aland' => 'AX', 'kepulauan canaria' => 'IC', 'kepulauan cayman' => 'KY',
        'kepulauan cocos keeling' => 'CC', 'kepulauan cook' => 'CK', 'kepulauan falkland' => 'FK', 'kepulauan faroe' => 'FO', 'kepulauan mariana utara' => 'MP', 'kepulauan marshall' => 'MH',
        'kepulauan norfolk' => 'NF', 'kepulauan pitcairn' => 'PN', 'kepulauan solomon' => 'SB', 'kepulauan svalbard dan jan mayen' => 'SJ', 'kepulauan terluar as' => 'UM', 'kepulauan turks dan caicos' => 'TC',
        'kepulauan virgin amerika serikat' => 'VI', 'kepulauan virgin britania raya' => 'VG', 'kepulauan wallis dan futuna' => 'WF', 'kirgizstan' => 'KG', 'kiribati' => 'KI', 'kolombia' => 'CO',
        'komoro' => 'KM', 'kongo brazzaville' => 'CG', 'kongo kinshasa' => 'CD', 'korea' => 'KR', 'korea republic of' => 'KR', 'korea selatan' => 'KR',
        'korea utara' => 'KP', 'kosta rika' => 'CR', 'kroasia' => 'HR', 'ksa' => 'SA', 'kuba' => 'CU', 'kuwait' => 'KW',
        'kyrgyzstan' => 'KG', 'lao pdr' => 'LA', 'lao people s democratic republic' => 'LA', 'laos' => 'LA', 'latvia' => 'LV', 'lebanon' => 'LB',
        'lesotho' => 'LS', 'liberia' => 'LR', 'libya' => 'LY', 'liechtenstein' => 'LI', 'lithuania' => 'LT', 'lituania' => 'LT',
        'luksemburg' => 'LU', 'luxembourg' => 'LU', 'macao sar china' => 'MO', 'macedonia' => 'MK', 'madagascar' => 'MG', 'madagaskar' => 'MG',
        'makau dak tiongkok' => 'MO', 'makedonia utara' => 'MK', 'maladewa' => 'MV', 'malawi' => 'MW', 'malaysia' => 'MY', 'maldives' => 'MV',
        'mali' => 'ML', 'malta' => 'MT', 'maroko' => 'MA', 'marshall islands' => 'MH', 'martinik' => 'MQ', 'martinique' => 'MQ',
        'mauritania' => 'MR', 'mauritius' => 'MU', 'mayotte' => 'YT', 'meksiko' => 'MX', 'mesir' => 'EG', 'mexico' => 'MX',
        'micronesia' => 'FM', 'mikronesia' => 'FM', 'moldova' => 'MD', 'moldova republic of' => 'MD', 'monaco' => 'MC', 'monako' => 'MC',
        'mongolia' => 'MN', 'montenegro' => 'ME', 'montserrat' => 'MS', 'morocco' => 'MA', 'mozambik' => 'MZ', 'mozambique' => 'MZ',
        'myanmar burma' => 'MM', 'namibia' => 'NA', 'nauru' => 'NR', 'nepal' => 'NP', 'netherlands' => 'NL', 'new caledonia' => 'NC',
        'new zealand' => 'NZ', 'nicaragua' => 'NI', 'niger' => 'NE', 'nigeria' => 'NG', 'nikaragua' => 'NI', 'nippon' => 'JP',
        'niue' => 'NU', 'norfolk island' => 'NF', 'north korea' => 'KP', 'north macedonia' => 'MK', 'northern mariana islands' => 'MP', 'norway' => 'NO',
        'norwegia' => 'NO', 'oman' => 'OM', 'pakistan' => 'PK', 'palau' => 'PW', 'palestine' => 'PS', 'palestine state of' => 'PS',
        'palestinian territories' => 'PS', 'panama' => 'PA', 'papua new guinea' => 'PG', 'papua nugini' => 'PG', 'paraguay' => 'PY', 'perancis' => 'FR',
        'peru' => 'PE', 'philippines' => 'PH', 'pitcairn islands' => 'PN', 'poland' => 'PL', 'polandia' => 'PL', 'polinesia prancis' => 'PF',
        'portugal' => 'PT', 'prancis' => 'FR', 'prc' => 'CN', 'puerto rico' => 'PR', 'puerto riko' => 'PR', 'pulau ascension' => 'AC',
        'pulau bouvet' => 'BV', 'pulau clipperton' => 'CP', 'pulau heard dan kepulauan mcdonald' => 'HM', 'pulau man' => 'IM', 'pulau natal' => 'CX', 'qatar' => 'QA',
        'republic of korea' => 'KR', 'republic of the congo' => 'CG', 'republik afrika tengah' => 'CF', 'republik dominika' => 'DO', 'reunion' => 'RE', 'romania' => 'RO',
        'rumania' => 'RO', 'rusia' => 'RU', 'russia' => 'RU', 'russian federation' => 'RU', 'rwanda' => 'RW', 'sahara barat' => 'EH',
        'saint barthelemy' => 'BL', 'saint helena' => 'SH', 'saint kitts dan nevis' => 'KN', 'saint lucia' => 'LC', 'saint martin' => 'MF', 'saint pierre dan miquelon' => 'PM',
        'saint vincent dan grenadine' => 'VC', 'samoa' => 'WS', 'samoa amerika' => 'AS', 'san marino' => 'SM', 'sao tome and principe' => 'ST', 'sao tome dan principe' => 'ST',
        'sark' => 'CQ', 'saudi' => 'SA', 'saudi arabia' => 'SA', 'scotland' => 'GB', 'selandia baru' => 'NZ', 'senegal' => 'SN',
        'serbia' => 'RS', 'seychelles' => 'SC', 'sierra leone' => 'SL', 'singapore' => 'SG', 'singapura' => 'SG', 'sint maarten' => 'SX',
        'siprus' => 'CY', 'slovakia' => 'SK', 'slovenia' => 'SI', 'solomon islands' => 'SB', 'somalia' => 'SO', 'south africa' => 'ZA',
        'south georgia and south sandwich islands' => 'GS', 'south korea' => 'KR', 'south sudan' => 'SS', 'spain' => 'ES', 'spanyol' => 'ES', 'sri lanka' => 'LK',
        'st barthelemy' => 'BL', 'st helena' => 'SH', 'st kitts and nevis' => 'KN', 'st lucia' => 'LC', 'st martin' => 'MF', 'st pierre and miquelon' => 'PM',
        'st vincent and grenadines' => 'VC', 'state of palestine' => 'PS', 'sudan' => 'SD', 'sudan selatan' => 'SS', 'suriah' => 'SY', 'suriname' => 'SR',
        'svalbard and jan mayen' => 'SJ', 'swaziland' => 'SZ', 'sweden' => 'SE', 'swedia' => 'SE', 'swiss' => 'CH', 'switzerland' => 'CH',
        'syria' => 'SY', 'syrian arab republic' => 'SY', 'taiwan' => 'TW', 'taiwan province of china' => 'TW', 'tajikistan' => 'TJ', 'tanjung verde' => 'CV',
        'tanzania' => 'TZ', 'tanzania united republic of' => 'TZ', 'thailand' => 'TH', 'the netherlands' => 'NL', 'timor leste' => 'TL', 'tiongkok' => 'CN',
        'togo' => 'TG', 'tokelau' => 'TK', 'tonga' => 'TO', 'trinidad and tobago' => 'TT', 'trinidad dan tobago' => 'TT', 'tristan da cunha' => 'TA',
        'tunisia' => 'TN', 'turkey' => 'TR', 'turki' => 'TR', 'turkiye' => 'TR', 'turkmenistan' => 'TM', 'turks and caicos islands' => 'TC',
        'tuvalu' => 'TV', 'u s a' => 'US', 'u s outlying islands' => 'UM', 'u s virgin islands' => 'VI', 'uae' => 'AE', 'uganda' => 'UG',
        'uk' => 'GB', 'ukraina' => 'UA', 'ukraine' => 'UA', 'uni emirat arab' => 'AE', 'united arab emirates' => 'AE', 'united kingdom' => 'GB',
        'united kingdom of great britain and northern ireland' => 'GB', 'united states' => 'US', 'united states of america' => 'US', 'uruguay' => 'UY', 'usa' => 'US', 'uzbekistan' => 'UZ',
        'vanuatu' => 'VU', 'vatican city' => 'VA', 'vatikan' => 'VA', 'venezuela' => 'VE', 'venezuela bolivarian republic of' => 'VE', 'viet nam' => 'VN',
        'vietnam' => 'VN', 'wales' => 'GB', 'wallis and futuna' => 'WF', 'western sahara' => 'EH', 'wilayah inggris di samudra hindia' => 'IO', 'wilayah palestina' => 'PS',
        'wilayah selatan prancis' => 'TF', 'yaman' => 'YE', 'yemen' => 'YE', 'yordania' => 'JO', 'yunani' => 'GR', 'zambia' => 'ZM',
        'zimbabwe' => 'ZW',
    ];

    /** @var array<string, ?string> */
    private static array $memo = [];

    /** Kode ISO2 dari kode atau nama negara apa pun; null bila tidak dikenali. */
    public static function iso(?string $raw): ?string
    {
        $raw = trim((string) $raw);
        if ($raw === '') {
            return null;
        }
        if (array_key_exists($raw, self::$memo)) {
            return self::$memo[$raw];
        }
        $up = strtoupper($raw);
        if (strlen($raw) === 2 && isset(self::CONTINENT[$up])) {
            return self::$memo[$raw] = $up;
        }
        return self::$memo[$raw] = self::ALIASES[self::norm($raw)] ?? null;
    }

    public static function continent(?string $iso): ?string
    {
        return $iso !== null ? (self::CONTINENT[$iso] ?? null) : null;
    }

    /** @return list<string> semua id kelompok, urutan tampilan */
    public static function ids(): array
    {
        return [...array_keys(self::BLOCS), ...array_keys(self::CONTINENTS)];
    }

    public static function valid(string $group): bool
    {
        return isset(self::BLOCS[$group]) || isset(self::CONTINENTS[$group]);
    }

    /** @return list<string> id blok (G7, G20, OECD, …) */
    public static function blocs(): array
    {
        return array_keys(self::BLOCS);
    }

    /** @return list<string> id lima benua */
    public static function continents(): array
    {
        return array_keys(self::CONTINENTS);
    }

    public static function kind(string $group): string
    {
        return isset(self::CONTINENTS[$group]) ? 'continent' : 'bloc';
    }

    public static function in(?string $iso, string $group): bool
    {
        if ($iso === null) {
            return false;
        }
        if (isset(self::BLOCS[$group])) {
            return in_array($iso, self::BLOCS[$group], true);
        }
        return isset(self::CONTINENTS[$group]) && in_array(self::CONTINENT[$iso] ?? null, self::CONTINENTS[$group], true);
    }

    /** @return list<string> kelompok yang memuat negara ini */
    public static function of(?string $iso): array
    {
        return array_values(array_filter(self::ids(), static fn (string $g): bool => self::in($iso, $g)));
    }

    /** @return list<string> anggota kelompok (ISO2) */
    public static function members(string $group): array
    {
        if (isset(self::BLOCS[$group])) {
            return self::BLOCS[$group];
        }
        $c = self::CONTINENTS[$group] ?? [];
        return array_keys(array_filter(self::CONTINENT, static fn ($v) => in_array($v, $c, true)));
    }

    private static function norm(string $s): string
    {
        if (class_exists(\Normalizer::class)) {
            $s = (string) \Normalizer::normalize($s, \Normalizer::FORM_KD);
            $s = (string) preg_replace('/\p{Mn}+/u', '', $s);
        }
        $s = mb_strtolower(str_replace('&', ' and ', $s));
        $s = (string) preg_replace('/[^a-z0-9 ]+/u', ' ', $s);
        return trim((string) preg_replace('/\s+/', ' ', $s));
    }
}
