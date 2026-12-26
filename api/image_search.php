<?php
/**
 * api/image_search.php — Fail-closed visual search endpoint (never returns simulated matches).
 */

require_once __DIR__ . '/cors.php';
cors_json();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'POST multipart/form-data required.']);
    exit;
}

$contentType = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
if (strpos($contentType, 'multipart/form-data') === false && strpos($contentType, 'image/') === false) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Image upload required.']);
    exit;
}

http_response_code(501);
echo json_encode([
    'success' => false,
    'error' => 'VISION_INDEX_NOT_CONFIGURED',
    'message' => 'Visual image search index is not yet configured on this server. Please use text or SKU search.',
]);
