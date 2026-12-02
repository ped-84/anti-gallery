<?php
/**
 * آرت‌گشت — رله سبک و امن برای خواندن مستقیم وب‌سایت galleryinfo.ir از هاست ایران
 * فایل راهنما: این فایل را به‌عنوان index.php داخل ریشه‌ی ساب‌دامین (مثلاً public_html/index.php)
 * روی هاست اشتراکی ایران قرار دهید و مقدار RELAY_TOKEN را با یک رشته‌ی تصادفی جایگزین کنید.
 */

declare(strict_types=1);

// 1. کلید محرمانه (حتماً با یک رشته‌ی تصادفی ۳۲+ کاراکتری الفبانمایی یا Hex جایگزین شود)
// می‌توانید این مقدار را اینجا بنویسید یا در متغیر محیطی GALLERYINFO_RELAY_TOKEN تنظیم کنید.
const RELAY_TOKEN = 'REPLACE_WITH_YOUR_SECRET_TOKEN';

const UPSTREAM_ORIGIN = 'https://galleryinfo.ir';
const MAX_POST_BYTES = 4096;

header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate');

function sendJsonError(int $status, string $message): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function getExpectedToken(): string {
    $env = getenv('GALLERYINFO_RELAY_TOKEN');
    if (is_string($env) && trim($env) !== '') {
        return trim($env);
    }
    return trim(RELAY_TOKEN);
}

function extractClientToken(): string {
    if (!empty($_SERVER['HTTP_X_RELAY_TOKEN'])) {
        return trim((string) $_SERVER['HTTP_X_RELAY_TOKEN']);
    }
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (is_string($auth) && stripos($auth, 'Bearer ') === 0) {
        return trim(substr($auth, 7));
    }
    if (function_exists('getallheaders')) {
        foreach (getallheaders() as $k => $v) {
            $kl = strtolower((string) $k);
            if ($kl === 'x-relay-token') {
                return trim((string) $v);
            }
            if ($kl === 'authorization' && stripos((string) $v, 'Bearer ') === 0) {
                return trim(substr((string) $v, 7));
            }
        }
    }
    return '';
}

// بررسی تنظیم و اعتبار توکن امنیتی
$expectedToken = getExpectedToken();
if ($expectedToken === '' || $expectedToken === 'REPLACE_WITH_YOUR_SECRET_TOKEN' || strlen($expectedToken) < 16) {
    sendJsonError(500, 'Relay token is not configured');
}

$providedToken = extractClientToken();
if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
    sendJsonError(403, 'Forbidden');
}

if (!function_exists('curl_init')) {
    sendJsonError(500, 'PHP cURL extension is required');
}

$path = isset($_GET['path']) ? (string) $_GET['path'] : '';
if ($path === '' || strpos($path, '..') !== false || preg_match('/[\r\n\0\s\\\\]/', $path)) {
    sendJsonError(400, 'Invalid path parameter');
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

// اندپوینت سلامت رله (و تست اختیاری اتصال به گالری‌اینفو با ?path=/health&probe=1)
if ($path === '/health' && $method === 'GET') {
    $result = [
        'ok' => true,
        'service' => 'artgasht-galleryinfo-relay',
        'php' => PHP_VERSION,
        'time' => gmdate('c'),
    ];
    if (isset($_GET['probe']) && $_GET['probe'] === '1') {
        $ch = curl_init(UPSTREAM_ORIGIN . '/');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_NOBODY => true,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ]);
        $t0 = microtime(true);
        curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        $result['upstreamStatus'] = $code;
        $result['upstreamMs'] = (int) round((microtime(true) - $t0) * 1000);
        if ($err !== '') {
            $result['upstreamError'] = $err;
        }
    }
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
    exit;
}

// لیست سفید سخت‌گیرانه: فقط مسیرهای مورد نیاز galleryinfo.ir
$isEventsApi = ($path === '/AjaxCalls.asmx/GetMoreEvents');
$isPage = (bool) preg_match('#^/(Gallery|Event)/(fa|en)/[0-9]+$#', $path);
$isImage = (bool) preg_match('#^/Images/(Events|Galleries)/[A-Za-z0-9_.\-]+\.(jpg|jpeg|png|webp|gif)$#i', $path);

if (!$isEventsApi && !$isPage && !$isImage) {
    sendJsonError(403, 'Path not allowed');
}

if ($isEventsApi && $method !== 'POST') {
    sendJsonError(405, 'Method not allowed');
}
if (($isPage || $isImage) && $method !== 'GET') {
    sendJsonError(405, 'Method not allowed');
}

$targetUrl = UPSTREAM_ORIGIN . $path;
$ch = curl_init($targetUrl);

$reqHeaders = [
    'Referer: ' . UPSTREAM_ORIGIN . '/',
    'Accept-Language: fa-IR,fa;q=0.9,en;q=0.8',
];

$curlOpts = [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 25,
    CURLOPT_ENCODING => '',
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
];

if ($isEventsApi) {
    $rawBody = file_get_contents('php://input');
    if (!is_string($rawBody) || $rawBody === '' || strlen($rawBody) > MAX_POST_BYTES) {
        sendJsonError(400, 'Invalid request body size');
    }
    $decoded = json_decode($rawBody, true);
    if (!is_array($decoded)) {
        sendJsonError(400, 'Request body must be valid JSON');
    }
    $cleanBody = json_encode($decoded, JSON_UNESCAPED_UNICODE);
    $reqHeaders[] = 'Content-Type: application/json; charset=utf-8';
    $reqHeaders[] = 'Accept: application/json, text/javascript, */*; q=0.01';
    $curlOpts[CURLOPT_POST] = true;
    $curlOpts[CURLOPT_POSTFIELDS] = $cleanBody;
} elseif ($isPage) {
    $reqHeaders[] = 'Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';
} else {
    $reqHeaders[] = 'Accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8';
}

$curlOpts[CURLOPT_HTTPHEADER] = $reqHeaders;
curl_setopt_array($ch, $curlOpts);

$responseBody = curl_exec($ch);
if ($responseBody === false) {
    $errMsg = curl_error($ch);
    curl_close($ch);
    sendJsonError(502, 'Upstream request failed: ' . $errMsg);
}

$statusCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
$upstreamType = strtolower((string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE));
curl_close($ch);

function detectSafeImageContentType(string $bytes, string $upstreamType): ?string {
    if (strncmp($bytes, "\xFF\xD8\xFF", 3) === 0) {
        return 'image/jpeg';
    }
    if (strncmp($bytes, "\x89PNG\r\n\x1A\n", 8) === 0) {
        return 'image/png';
    }
    if (strncmp($bytes, 'GIF87a', 6) === 0 || strncmp($bytes, 'GIF89a', 6) === 0) {
        return 'image/gif';
    }
    if (strlen($bytes) >= 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') {
        return 'image/webp';
    }
    if (strpos($upstreamType, 'image/png') !== false) return 'image/png';
    if (strpos($upstreamType, 'image/webp') !== false) return 'image/webp';
    if (strpos($upstreamType, 'image/gif') !== false) return 'image/gif';
    if (strpos($upstreamType, 'image/jpeg') !== false || strpos($upstreamType, 'image/jpg') !== false) return 'image/jpeg';
    return null;
}

// جلوگیری از بازگشت انواع نامعتبر و خطرناک
$safeType = 'application/octet-stream';
if ($isEventsApi) {
    $safeType = 'application/json; charset=utf-8';
} elseif ($isPage) {
    $safeType = 'text/html; charset=utf-8';
} elseif ($isImage) {
    if ($statusCode >= 200 && $statusCode < 300) {
        $detected = detectSafeImageContentType((string) $responseBody, $upstreamType);
        if ($detected === null) {
            sendJsonError(502, 'Upstream did not return a valid image');
        }
        $safeType = $detected;
    } else {
        $safeType = 'text/plain; charset=utf-8';
    }
}

http_response_code($statusCode > 0 ? $statusCode : 502);
header('Content-Type: ' . $safeType);
echo $responseBody;
