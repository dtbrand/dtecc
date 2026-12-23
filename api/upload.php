<?php
/**
 * api/upload.php — Secure Media & Image Upload API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';

// Admin-only. The single caller is the admin product gallery
// (admin/products/assets/js/product-gallery.js). This endpoint writes files into
// a web-served directory, so leaving it open to anonymous POSTs let any visitor
// fill the disk — and, combined with the extension bug fixed below, drop a
// executable file onto the site.
dt_api_require_admin('upload media');

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'Method Not Allowed']);
        exit;
    }

    if (empty($_FILES['file']) && empty($_FILES['image']) && empty($_FILES['media'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'No file uploaded.']);
        exit;
    }

    $uploadedFile = $_FILES['file'] ?? ($_FILES['image'] ?? $_FILES['media']);
    if ($uploadedFile['error'] !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Upload error code: ' . $uploadedFile['error']]);
        exit;
    }

    $allowedMimes = [
        'image/jpeg'      => 'jpg',
        'image/png'       => 'png',
        'image/webp'      => 'webp',
        'image/gif'       => 'gif',
        'image/avif'      => 'avif',
        'video/mp4'       => 'mp4',
        'video/webm'      => 'webm',
        'video/quicktime' => 'mov',
    ];
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mimeType = $finfo ? finfo_file($finfo, $uploadedFile['tmp_name']) : '';
    unset($finfo);

    if (!isset($allowedMimes[$mimeType])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid file type: ' . $mimeType]);
        exit;
    }

    // Optional operator-configurable cap via DT_MAX_UPLOAD_MB env var.
    // Default (0) removes artificial app-level 10MB/25MB rejections; actual
    // ceiling is governed only by PHP upload_max_filesize / post_max_size.
    $envCapMb = (int)(getenv('DT_MAX_UPLOAD_MB') ?: 0);
    if ($envCapMb > 0 && $uploadedFile['size'] > $envCapMb * 1048576) {
        http_response_code(413);
        echo json_encode([
            'success' => false,
            'code' => 'PAYLOAD_TOO_LARGE',
            'message' => 'File size exceeds configured limit (' . $envCapMb . ' MB).'
        ]);
        exit;
    }

    // The extension is derived from the VERIFIED content type, never from the
    // uploaded filename. It used to be taken straight from the client:
    //     $ext = pathinfo($uploadedFile['name'], PATHINFO_EXTENSION);
    // A file can be a valid PNG (so finfo reports image/png and the type check
    // passes) while also containing PHP code in a metadata chunk. Named
    // "x.php", it was written as dt_<date>_<rand>.php into a web-served
    // directory — a remote code execution path.
    $ext = $allowedMimes[$mimeType];
    $safeName = 'dt_' . date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;

    $uploadDir = __DIR__ . '/../assets/images/uploads';
    if (!is_dir($uploadDir)) {
        mkdir($uploadDir, 0755, true);
    }

    // Defence in depth: even if a bad name ever reaches this directory, refuse
    // to let the web server treat anything in it as a script.
    $htaccess = $uploadDir . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents($htaccess, implode("\n", [
            '# Uploads are data, never code.',
            'php_flag engine off',
            '<FilesMatch "\.(php|php[0-9]|phtml|phar|pl|py|cgi|asp|aspx|sh)$">',
            '    Require all denied',
            '</FilesMatch>',
            ''
        ]));
    }

    $originalSize = (int)$uploadedFile['size'];
    $optimized = false;
    $destination = $uploadDir . '/' . $safeName;
    if (move_uploaded_file($uploadedFile['tmp_name'], $destination)) {
        // Server-side GD image auto-optimization (JPEG/PNG -> crisp WebP max 1920px)
        if (
            in_array($mimeType, ['image/jpeg', 'image/png'], true) &&
            function_exists('imagewebp') &&
            function_exists('imagecreatetruecolor')
        ) {
            try {
                $srcImg = $mimeType === 'image/jpeg' ? @imagecreatefromjpeg($destination) : @imagecreatefrompng($destination);
                if ($srcImg !== false) {
                    $sw = imagesx($srcImg);
                    $sh = imagesy($srcImg);
                    $maxDim = 1920;
                    $outImg = $srcImg;
                    if ($sw > $maxDim || $sh > $maxDim) {
                        $ratio = min($maxDim / $sw, $maxDim / $sh);
                        $nw = max(1, (int)round($sw * $ratio));
                        $nh = max(1, (int)round($sh * $ratio));
                        $resized = imagecreatetruecolor($nw, $nh);
                        if ($resized !== false) {
                            if ($mimeType === 'image/png') {
                                imagealphablending($resized, false);
                                imagesavealpha($resized, true);
                                $trans = imagecolorallocatealpha($resized, 0, 0, 0, 127);
                                imagefilledrectangle($resized, 0, 0, $nw, $nh, $trans);
                            }
                            imagecopyresampled($resized, $srcImg, 0, 0, 0, 0, $nw, $nh, $sw, $sh);
                            $outImg = $resized;
                        }
                    } elseif ($mimeType === 'image/png') {
                        imagepalettetotruecolor($srcImg);
                        imagealphablending($srcImg, true);
                        imagesavealpha($srcImg, true);
                    }
                    $webpName = preg_replace('/\.[^.]+$/', '.webp', $safeName);
                    $webpDest = $uploadDir . '/' . $webpName;
                    if (@imagewebp($outImg, $webpDest, 82) && is_file($webpDest)) {
                        $newSize = (int)@filesize($webpDest);
                        if ($newSize > 0 && $newSize < $originalSize) {
                            @unlink($destination);
                            $destination = $webpDest;
                            $safeName = $webpName;
                            $mimeType = 'image/webp';
                            $optimized = true;
                        } else {
                            @unlink($webpDest);
                        }
                    }
                    if ($outImg !== $srcImg) {
                        imagedestroy($outImg);
                    }
                    imagedestroy($srcImg);
                }
            } catch (\Throwable $optErr) {
                // Keep original safely if GD cannot decode a specific image
            }
        }
        $finalSize = (int)(@filesize($destination) ?: $originalSize);
        $savedPct = $originalSize > 0 ? max(0, (int)round((1 - ($finalSize / $originalSize)) * 100)) : 0;
        $publicUrl = '/assets/images/uploads/' . $safeName;
        echo json_encode([
            'success' => true,
            'url' => $publicUrl,
            'filename' => $safeName,
            'mime' => $mimeType,
            'size' => $finalSize,
            'original_size' => $originalSize,
            'optimized' => $optimized,
            'saved_percent' => $savedPct,
            'message' => $optimized
                ? "Uploaded & optimized (-{$savedPct}% size)!"
                : 'File uploaded successfully!'
        ], JSON_PRETTY_PRINT);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to save uploaded file.']);
    }

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'upload_api');
}
