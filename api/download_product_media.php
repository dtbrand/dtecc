<?php
/**
 * api/download_product_media.php — High-Performance Product Media ZIP Downloader
 * DT Brand's & Jai Hanuman Tex
 *
 * Bundles all HD product photos, videos, and product details into a single
 * downloadable ZIP package in 1 click (or provides JSON metadata).
 */

require_once __DIR__ . '/cors.php';
cors_json();

if (empty($_GET) && !empty($_SERVER['QUERY_STRING'])) {
    parse_str($_SERVER['QUERY_STRING'], $_GET);
}

$mode = isset($_GET['mode']) ? trim($_GET['mode']) : 'zip'; // 'zip' or 'json'

function dt_media_is_public_ip(string $ip): bool
{
    return filter_var(
        $ip,
        FILTER_VALIDATE_IP,
        FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
    ) !== false;
}

function dt_media_validate_remote_url(string $url): ?string
{
    $parts = @parse_url($url);
    if (!is_array($parts)) {
        return null;
    }
    $scheme = strtolower((string)($parts['scheme'] ?? ''));
    if ($scheme !== 'https') {
        return null;
    }
    if (isset($parts['user']) || isset($parts['pass'])) {
        return null;
    }
    $host = strtolower(trim((string)($parts['host'] ?? ''), '.'));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
        return null;
    }
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        return dt_media_is_public_ip($host) ? $url : null;
    }
    $ips = [];
    if (function_exists('dns_get_record')) {
        $recs = @dns_get_record($host, DNS_A + DNS_AAAA);
        if (is_array($recs)) {
            foreach ($recs as $r) {
                if (!empty($r['ip'])) $ips[] = (string)$r['ip'];
                if (!empty($r['ipv6'])) $ips[] = (string)$r['ipv6'];
            }
        }
    }
    if (empty($ips) && function_exists('gethostbynamel')) {
        $v4 = @gethostbynamel($host);
        if (is_array($v4)) {
            $ips = array_merge($ips, $v4);
        }
    }
    if (empty($ips)) {
        return null;
    }
    foreach ($ips as $ip) {
        if (!dt_media_is_public_ip($ip)) {
            return null;
        }
    }
    return $url;
}

try {
    require_once __DIR__ . '/../src/Database.php';
    require_once __DIR__ . '/../src/ProductCatalog.php';
    require_once __DIR__ . '/../src/Auth.php';
    require_once __DIR__ . '/_guard.php';

    \DTBrand\Auth::initSession();
    $verifiedAuth = \DTBrand\Auth::resolveVerifiedUserRole();
    $isAdmin = !empty($verifiedAuth['is_admin']);
    $userRole = (string)($verifiedAuth['role'] ?? 'guest');

    $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
    $sku = isset($_GET['sku']) ? trim($_GET['sku']) : '';

    $product = null;
    if ($id > 0) {
        $product = \DTBrand\ProductCatalog::getById($id);
    } elseif (!empty($sku)) {
        $product = \DTBrand\ProductCatalog::getBySku($sku);
    }

    if (!$product) {
        if ($mode === 'json') {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product not found']);
            exit;
        }
        http_response_code(404);
        die('Product not found.');
    }

    $prodStatus = strtolower(trim((string)($product['status'] ?? 'in_stock')));
    if (!$isAdmin && in_array($prodStatus, ['draft', 'inactive', 'archived'], true)) {
        if ($mode === 'json') {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product not found']);
            exit;
        }
        http_response_code(404);
        die('Product not found.');
    }

    $sellingType = strtolower(trim((string)($product['selling_type'] ?? 'single_piece')));
    $isTradeRole = in_array($userRole, ['admin', 'retailer', 'wholesale'], true);
    if ($sellingType === 'full_set' && !$isTradeRole) {
        if ($mode === 'json') {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'trade_access_required', 'message' => 'Full Set catalogue media requires an approved B2B Retailer or Wholesale account.']);
            exit;
        }
        http_response_code(403);
        die('Full Set catalogue media requires an approved B2B Retailer or Wholesale account.');
    }

    // Resolve role-appropriate pricing and strip unauthorized trade/wholesale fields
    $resolvedPrice = \DTBrand\ProductCatalog::resolvePrice($product, $userRole);
    \DTBrand\ProductCatalog::maskRolePrices($product, $userRole, $isAdmin);

    // ── Collect all photos & videos ──
    $name = (string)($product['name'] ?? 'Product');
    $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower(trim($name)));
    $slug = trim($slug, '-') ?: 'product';

    $images = [];
    $videos = [];

    // Raw images
    $rawImages = array_merge(
        (array)($product['gallery'] ?? []),
        (array)($product['images'] ?? []),
        [!empty($product['image']) ? $product['image'] : '']
    );

    foreach ($rawImages as $img) {
        $img = trim((string)$img);
        if ($img === '' || strpos($img, 'no-image.svg') !== false || substr($img, 0, 5) === 'data:') {
            continue;
        }
        if (!in_array($img, $images, true)) {
            $images[] = $img;
        }
    }

    // Raw videos
    $rawVideos = array_merge(
        (array)($product['videos'] ?? []),
        [!empty($product['video']) ? $product['video'] : '']
    );

    foreach ($rawVideos as $vid) {
        $vid = trim((string)$vid);
        if ($vid === '' || substr($vid, 0, 5) === 'data:') {
            continue;
        }
        if (!in_array($vid, $videos, true)) {
            $videos[] = $vid;
        }
    }

    // Build text details content (strictly role-scoped price)
    $price = (float)$resolvedPrice;
    $oldPrice = (float)($product['mrp'] ?? ($product['old_price'] ?? 0));
    $discount = ($oldPrice > $price && $oldPrice > 0) ? (int)round((($oldPrice - $price) / $oldPrice) * 100) : (int)($product['discount'] ?? 0);

    $txt = "========================================================\r\n";
    $txt .= "DT BRAND'S — ETHNIC LUXURY COUTURE\r\n";
    $txt .= "========================================================\r\n\r\n";
    $txt .= "Product Name: " . $name . "\r\n";
    if (!empty($product['sku'])) $txt .= "SKU: " . $product['sku'] . "\r\n";
    if (!empty($product['category'])) $txt .= "Category: " . $product['category'] . "\r\n";
    // Fetch WhatsApp hotline dynamically from canonical settings columns
    $waDisplay = '+91 70463 63528';
    try {
        $db = \DTBrand\Database::getConnection();
        if ($db) {
            $stmt = $db->query("SELECT `value` FROM settings WHERE key_name IN ('whatsapp_number', 'contact_whatsapp_hotline') LIMIT 1");
            $val = $stmt ? $stmt->fetchColumn() : false;
            if (!empty($val)) $waDisplay = trim((string)$val);
        }
    } catch (\Throwable $e) {}

    if ($price > 0) {
        $txt .= "Deal Price: ₹" . number_format($price);
        if ($oldPrice > $price) {
            $txt .= " (MRP: ₹" . number_format($oldPrice) . ")";
            if ($discount > 0) $txt .= " [" . $discount . "% OFF]";
        }
        $txt .= "\r\n";
    } else {
        $txt .= "Price: On Request\r\n";
    }
    if (!empty($product['fabric'])) $txt .= "Fabric: " . $product['fabric'] . "\r\n";
    if (!empty($product['colors'])) {
        $colorsStr = is_array($product['colors']) ? implode(', ', $product['colors']) : $product['colors'];
        $txt .= "Colors: " . $colorsStr . "\r\n";
    }
    if (!empty($product['sizes'])) {
        $sizesStr = is_array($product['sizes']) ? implode(', ', $product['sizes']) : $product['sizes'];
        $txt .= "Sizes: " . $sizesStr . "\r\n";
    }
    if (!empty($product['description'])) {
        $txt .= "\r\nDescription:\r\n" . strip_tags($product['description']) . "\r\n";
    }

    $txt .= "\r\n--------------------------------------------------------\r\n";
    $txt .= "Highlights:\r\n";
    $txt .= "• 100% Original Certified Handloom Heritage\r\n";
    $txt .= "• Fast Express Delivery (Dispatched in 24-48 Hours)\r\n";
    $txt .= "• 7-Day Fast Doorstep Exchange\r\n";
    $txt .= "• Complimentary Royal Box Packaging\r\n";
    $txt .= "--------------------------------------------------------\r\n";
    $__dlBase = rtrim((string)(getenv('APP_URL') ?: ''), '/');
    if ($__dlBase === '' && !empty($_SERVER['HTTP_HOST'])) {
        $__dlProto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https://' : 'http://';
        $__dlBase = $__dlProto . $_SERVER['HTTP_HOST'];
    }
    $txt .= "View Online: " . ($__dlBase !== '' ? $__dlBase : '') . "/product.php?id=" . (int)$product['id'] . "\r\n";
    $txt .= "Order on WhatsApp: " . $waDisplay . "\r\n";

    if ($mode === 'json') {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => true,
            'id' => (int)$product['id'],
            'name' => $name,
            'slug' => $slug,
            'images' => $images,
            'videos' => $videos,
            'total_media' => count($images) + count($videos),
            'details_text' => $txt
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }

    // ── Build & Stream ZIP Archive ──
    $zipFilename = $slug . '-Catalog-Media.zip';
    $assetsDirReal = realpath(__DIR__ . '/../assets');
    $assetsPrefix = $assetsDirReal !== false ? rtrim(str_replace('\\', '/', $assetsDirReal), '/') . '/' : '';

    if (class_exists('ZipArchive')) {
        $zip = new \ZipArchive();
        $tmpFile = tempnam(sys_get_temp_dir(), 'dt_media_');

        if ($zip->open($tmpFile, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) === true) {
            // Add product details text
            $zip->addFromString('Product-Details.txt', $txt);

            // Helper to resolve and add media with strict canonical containment and SSRF/TLS verification
            $addMediaFile = function($url, $suggestedName) use ($zip, $assetsDirReal, $assetsPrefix) {
                $url = str_replace(["\r", "\n", "\0"], '', trim((string)$url));
                if ($url === '') {
                    return false;
                }
                $cleanUrl = (string)strtok($url, '?');
                if (strpos($cleanUrl, '..') !== false) {
                    return false;
                }
                $ext = strtolower(pathinfo($cleanUrl, PATHINFO_EXTENSION));
                $allowedMediaExts = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'webm', 'mov'];
                if (!$ext || !in_array($ext, $allowedMediaExts, true)) {
                    $ext = 'jpg';
                }

                $entryName = $suggestedName . '.' . $ext;

                // Try local file path strictly confined to /assets/
                if ($assetsDirReal !== false && $assetsPrefix !== '' && !preg_match('#^https?://#i', $cleanUrl)) {
                    $rel = ltrim($cleanUrl, '/');
                    if (stripos($rel, 'assets/') === 0) {
                        $rel = substr($rel, strlen('assets/'));
                    }
                    $candidate = $assetsDirReal . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $rel);
                    $realCandidate = realpath($candidate);
                    $realNorm = $realCandidate !== false ? str_replace('\\', '/', $realCandidate) : '';
                    if ($realNorm !== '' && strpos($realNorm, $assetsPrefix) === 0 && is_file($realCandidate) && is_readable($realCandidate)) {
                        $zip->addFile($realCandidate, $entryName);
                        return true;
                    }
                    return false;
                }

                // Fetch via HTTPS only after validating public non-private DNS IPs and enforcing TLS verification
                $safeRemoteUrl = dt_media_validate_remote_url($url);
                if ($safeRemoteUrl !== null) {
                    $ctx = stream_context_create([
                        'http' => [
                            'timeout' => 5,
                            'ignore_errors' => false,
                            'follow_location' => 0,
                            'max_redirects' => 0,
                            'user_agent' => 'DTBrandMediaPackager/1.0'
                        ],
                        'ssl' => [
                            'verify_peer' => true,
                            'verify_peer_name' => true
                        ]
                    ]);
                    $content = @file_get_contents($safeRemoteUrl, false, $ctx, 0, 15 * 1024 * 1024);
                    if ($content !== false && strlen($content) > 0) {
                        $zip->addFromString($entryName, $content);
                        return true;
                    }
                }
                return false;
            };

            // Add photos
            foreach ($images as $idx => $imgUrl) {
                $addMediaFile($imgUrl, $slug . '-' . ($idx + 1));
            }

            // Add videos
            foreach ($videos as $idx => $vidUrl) {
                $addMediaFile($vidUrl, $slug . '-video-' . ($idx + 1));
            }

            $zip->close();

            if (file_exists($tmpFile) && filesize($tmpFile) > 0) {
                header('Content-Type: application/zip');
                header('Content-Disposition: attachment; filename="' . $zipFilename . '"');
                header('Content-Length: ' . filesize($tmpFile));
                header('Cache-Control: no-cache, no-store, must-revalidate');
                header('Pragma: no-cache');
                header('Expires: 0');
                readfile($tmpFile);
                @unlink($tmpFile);
                exit;
            }
        }
    }

    // Fallback: If only 1 image, safely redirect relative path or validated HTTPS asset
    if (count($images) === 1 && empty($videos)) {
        $targetImg = str_replace(["\r", "\n", "\0"], '', trim((string)$images[0]));
        if (strpos($targetImg, '/assets/') === 0 || dt_media_validate_remote_url($targetImg) !== null) {
            header('Location: ' . $targetImg);
            exit;
        }
    }

    // Output JSON list of media if ZIP couldn't be generated
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => true,
        'id' => (int)$product['id'],
        'name' => $name,
        'slug' => $slug,
        'price' => $price,
        'images' => $images,
        'videos' => $videos,
        'details_text' => $txt
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

} catch (\Throwable $e) {
    if ($mode === 'json') {
        if (function_exists('dt_api_error_response')) {
            dt_api_error_response($e, 500, 'api/download_product_media.php');
        }
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Error processing media download request.'
        ], JSON_PRETTY_PRINT);
        exit;
    }
    http_response_code(500);
    die('Error processing download request.');
}
