<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * adminsidebar.php — Luxury Wholesaler-Style Admin Sidebar Navigation with Real SVG Icons
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/Database.php';
require_once __DIR__ . '/../../src/ProductCatalog.php';
require_once __DIR__ . '/../../src/CustomerManager.php';

use DTBrand\Database;
use DTBrand\ProductCatalog;

$current_nav = $current_nav ?? '';
$current_subnav = $current_subnav ?? '';
$sb_products_count = isset($totalProductsCount) ? (int)$totalProductsCount : count(ProductCatalog::getAll(true));
$sb_categories_count = isset($totalCategoriesCount) ? (int)$totalCategoriesCount : count(ProductCatalog::getCategoriesWithDetails());

$pdo_sb = Database::getConnection();
if ($pdo_sb !== null && !Database::isMockMode()) {
    try {
        $sb_orders_count = isset($totalOrdersCount) ? (int)$totalOrdersCount : (int)$pdo_sb->query("SELECT COUNT(*) FROM `orders`")->fetchColumn();
        $sb_wholesale_count = isset($totalWholesaleCount) ? (int)$totalWholesaleCount : (int)$pdo_sb->query("SELECT COUNT(*) FROM `customers` WHERE type = 'wholesale' OR tier = 'wholesale'")->fetchColumn();
        $sb_reseller_count = isset($totalResellerCount) ? (int)$totalResellerCount : (int)$pdo_sb->query("SELECT COUNT(*) FROM `customers` WHERE type = 'reseller' OR tier = 'reseller'")->fetchColumn();
        $sb_customers_count = isset($totalCustomersCount) ? (int)$totalCustomersCount : (int)$pdo_sb->query("SELECT COUNT(*) FROM `customers`")->fetchColumn();
        // Trade accounts waiting for approval. Wholesale/reseller signups are held
        // at status='pending' and cannot sign in until an admin approves them, so
        // this badge is the only prompt that real buyers are waiting.
        $sb_pending_trade_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `customers` WHERE `status` = 'pending'")->fetchColumn();
        $sb_reviews_pending_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `reviews` WHERE `status` = 'pending'")->fetchColumn();
        $sb_orders_delivered_count = 0;
        $sb_returns_count = 0;
        $sb_refunds_count = 0;
        $sb_notif_failed_count = 0;
        try {
            $sb_orders_delivered_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `orders` WHERE LOWER(COALESCE(`fulfillment_status`, '')) = 'delivered' OR LOWER(COALESCE(`order_state`, '')) = 'delivered'")->fetchColumn();
        } catch (\Throwable $ignore) {}
        try {
            $sb_returns_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `order_returns`")->fetchColumn();
        } catch (\Throwable $ignore) {
            try { $sb_returns_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `returns`")->fetchColumn(); } catch (\Throwable $ignore2) {}
        }
        try {
            $sb_refunds_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `payment_refunds`")->fetchColumn();
        } catch (\Throwable $ignore) {
            try { $sb_refunds_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `orders` WHERE LOWER(COALESCE(`payment_status`, '')) = 'refunded'")->fetchColumn(); } catch (\Throwable $ignore2) {}
        }
        try {
            $sb_notif_failed_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `notification_logs` WHERE `status` = 'failed'")->fetchColumn();
        } catch (\Throwable $ignore) {
            try { $sb_notif_failed_count = (int)$pdo_sb->query("SELECT COUNT(*) FROM `notifications_log` WHERE `status` = 'failed'")->fetchColumn(); } catch (\Throwable $ignore2) {}
        }
    } catch (\Exception $e) {
        $sb_orders_count = isset($totalOrdersCount) ? (int)$totalOrdersCount : 0;
        $sb_orders_delivered_count = 0;
        $sb_returns_count = 0;
        $sb_refunds_count = 0;
        $sb_wholesale_count = isset($totalWholesaleCount) ? (int)$totalWholesaleCount : 0;
        $sb_reseller_count = isset($totalResellerCount) ? (int)$totalResellerCount : 0;
        $sb_customers_count = isset($totalCustomersCount) ? (int)$totalCustomersCount : 0;
        $sb_pending_trade_count = 0; // Unknown; never invent an approval backlog.
        $sb_reviews_pending_count = 0;
        $sb_notif_failed_count = 0;
    }
} else {
    $sb_orders_count = isset($totalOrdersCount) ? (int)$totalOrdersCount : 0;
    $sb_orders_delivered_count = 0;
    $sb_returns_count = 0;
    $sb_refunds_count = 0;
    $sb_wholesale_count = isset($totalWholesaleCount) ? (int)$totalWholesaleCount : 0;
    $sb_reseller_count = isset($totalResellerCount) ? (int)$totalResellerCount : 0;
    $sb_customers_count = isset($totalCustomersCount) ? (int)$totalCustomersCount : 0;
    $sb_pending_trade_count = 0; // Unknown; never invent an approval backlog.
    $sb_reviews_pending_count = 0;
    $sb_notif_failed_count = 0;
}


$req_uri = isset($_SERVER['REQUEST_URI']) ? $_SERVER['REQUEST_URI'] : '';

if (isset($active_nav) && !empty($active_nav)) {
    $current_nav = $active_nav;
} elseif (strpos($req_uri, '/catalogue/') !== false) {
    $current_nav = 'catalogue';
} elseif (strpos($req_uri, '/products/') !== false) {
    $current_nav = 'products';
} elseif (strpos($req_uri, '/orders/') !== false) {
    $current_nav = 'orders';
} elseif (strpos($req_uri, '/pricing/') !== false) {
    $current_nav = 'pricing';
} elseif (strpos($req_uri, '/reviews/') !== false) {
    $current_nav = 'reviews';
} elseif (strpos($req_uri, '/wholesalers/') !== false || strpos($req_uri, '/wholesale/') !== false) {
    $current_nav = 'wholesalers';
} elseif (strpos($req_uri, '/resellers/') !== false) {
    $current_nav = 'resellers';
} elseif (strpos($req_uri, '/retail/') !== false || strpos($req_uri, '/retailers/') !== false) {
    $current_nav = 'retail';
} elseif (strpos($req_uri, '/customers/') !== false) {
    $current_nav = 'customers';
} elseif (strpos($req_uri, '/inventory/') !== false) {
    $current_nav = 'inventory';
} elseif (strpos($req_uri, '/shipping/') !== false) {
    $current_nav = 'shipping';
} elseif (strpos($req_uri, '/payments/') !== false) {
    $current_nav = 'payments';
} elseif (strpos($req_uri, '/marketing/') !== false) {
    $current_nav = 'marketing';
} elseif (strpos($req_uri, '/cms/') !== false) {
    $current_nav = 'cms';
} elseif (strpos($req_uri, '/media/') !== false) {
    $current_nav = 'media';
} elseif (strpos($req_uri, '/notifications/') !== false) {
    $current_nav = 'notifications';
} elseif (strpos($req_uri, '/integrations/') !== false) {
    $current_nav = 'integrations';
} elseif (strpos($req_uri, '/reports/') !== false) {
    $current_nav = 'reports';
} elseif (strpos($req_uri, '/users/') !== false) {
    $current_nav = 'users';
} elseif (strpos($req_uri, '/audit/') !== false) {
    $current_nav = 'audit';
} elseif (strpos($req_uri, '/settings/') !== false) {
    $current_nav = 'settings';
} elseif (strpos($req_uri, '/system/') !== false) {
    $current_nav = 'system';
} elseif (strpos($req_uri, '/developer/') !== false || strpos($req_uri, '/components/') !== false) {
    $current_nav = 'developer';
} elseif (strpos($req_uri, '/ai/') !== false) {
    $current_nav = 'ai';
} elseif (strpos($req_uri, '/whatsapp/') !== false) {
    $current_nav = 'whatsapp';
} else {
    $current_nav = 'dashboard';
}

if (isset($active_subnav) && !empty($active_subnav)) {
    $current_subnav = $active_subnav;
} elseif (strpos($req_uri, '/reports/gst.php') !== false) {
    $current_subnav = 'gst';
} elseif (strpos($req_uri, '/users/activity-logs.php') !== false) {
    $current_subnav = 'activity-logs';
} elseif (strpos($req_uri, '/whatsapp/inbox.php') !== false) {
    $current_subnav = 'inbox';
} elseif (strpos($req_uri, '/whatsapp/broadcast.php') !== false) {
    $current_subnav = 'broadcast';
} elseif (strpos($req_uri, '/whatsapp/leads.php') !== false) {
    $current_subnav = 'leads';
} elseif (strpos($req_uri, '/whatsapp/templates.php') !== false) {
    $current_subnav = (isset($_GET['tab']) && $_GET['tab'] === 'gateway') ? 'gateway' : 'templates';
} elseif (strpos($req_uri, '/whatsapp/chat.php') !== false) {
    $current_subnav = 'chat';
} elseif (strpos($req_uri, '/ai/') !== false) {
    $current_nav = 'ai';
} elseif (strpos($req_uri, '/whatsapp/') !== false) {
    $current_subnav = 'chat';
} elseif (strpos($req_uri, '/settings/general.php') !== false) {
    $current_subnav = 'general';
} elseif (strpos($req_uri, '/settings/company.php') !== false) {
    $current_subnav = 'company';
} elseif (strpos($req_uri, '/settings/payment.php') !== false) {
    $current_subnav = 'payment';
} elseif (strpos($req_uri, '/settings/shipping.php') !== false) {
    $current_subnav = 'shipping';
} elseif (strpos($req_uri, '/settings/') !== false) {
    $current_subnav = 'overview';
} elseif (strpos($req_uri, '/products/subcategories/') !== false) {
    $current_subnav = 'subcategories';
} elseif (strpos($req_uri, '/system/auto-audit.php') !== false) {
    $current_subnav = 'auto-audit';
} elseif (strpos($req_uri, '/cms/customizer.php') !== false) {
    $current_subnav = 'customizer';
} elseif (strpos($req_uri, '/cms/homepage.php') !== false) {
    $current_subnav = 'homepage';
} elseif (strpos($req_uri, '/cms/about.php') !== false) {
    $current_subnav = 'about';
} elseif (strpos($req_uri, '/cms/contact.php') !== false) {
    $current_subnav = 'contact';
} elseif (strpos($req_uri, '/orders/create.php') !== false) {
    $current_subnav = 'create';
} elseif (strpos($req_uri, '/orders/pending.php') !== false) {
    $current_subnav = 'pending';
} elseif (strpos($req_uri, '/orders/confirmed.php') !== false) {
    $current_subnav = 'confirmed';
} elseif (strpos($req_uri, '/orders/processing.php') !== false) {
    $current_subnav = 'processing';
} elseif (strpos($req_uri, '/orders/packed.php') !== false) {
    $current_subnav = 'packed';
} elseif (strpos($req_uri, '/orders/shipped.php') !== false) {
    $current_subnav = 'shipped';
} elseif (strpos($req_uri, '/orders/out-for-delivery.php') !== false) {
    $current_subnav = 'out-for-delivery';
} elseif (strpos($req_uri, '/orders/delivered.php') !== false) {
    $current_subnav = 'delivered';
} elseif (strpos($req_uri, '/orders/cancelled.php') !== false) {
    $current_subnav = 'cancelled';
} elseif (strpos($req_uri, '/orders/failed.php') !== false) {
    $current_subnav = 'failed';
} elseif (strpos($req_uri, '/orders/returned.php') !== false) {
    $current_subnav = 'returned';
} elseif (strpos($req_uri, '/orders/returns.php') !== false) {
    $current_subnav = 'returns';
} elseif (strpos($req_uri, '/orders/refunded.php') !== false) {
    $current_subnav = 'refunded';
} elseif (strpos($req_uri, '/orders/refunds.php') !== false) {
    $current_subnav = 'refunds';
} elseif (strpos($req_uri, '/orders/ledger.php') !== false) {
    $current_subnav = 'ledger';
} elseif (strpos($req_uri, '/orders/export.php') !== false) {
    $current_subnav = 'export';
} elseif (strpos($req_uri, '/orders/') !== false) {
    $current_subnav = 'all';
} elseif (strpos($req_uri, '/customers/addresses.php') !== false) {
    $current_subnav = 'addresses';
} elseif (strpos($req_uri, '/customers/activity.php') !== false) {
    $current_subnav = 'activity';
} elseif (strpos($req_uri, '/customers/notes.php') !== false) {
    $current_subnav = 'notes';
} elseif (strpos($req_uri, '/customers/orders.php') !== false) {
    $current_subnav = 'orders';
} elseif (strpos($req_uri, '/products/imports/history.php') !== false) {
    $current_subnav = 'imports-history';
} elseif (strpos($req_uri, '/products/exports/history.php') !== false) {
    $current_subnav = 'exports-history';
} elseif (strpos($req_uri, '/catalogue/banners/reorder.php') !== false) {
    $current_subnav = 'banners-reorder';
} elseif (strpos($req_uri, '/catalogue/categories/bulk-actions.php') !== false) {
    $current_subnav = 'categories-bulk';
} elseif (strpos($req_uri, '/catalogue/categories/reorder.php') !== false) {
    $current_subnav = 'categories-reorder';
} elseif (strpos($req_uri, '/catalogue/subcategories/reorder.php') !== false) {
    $current_subnav = 'subcategories-reorder';
} elseif (strpos($req_uri, '/media/upload.php') !== false) {
    $current_subnav = 'upload';
} elseif (strpos($req_uri, '/media/gallery.php') !== false) {
    $current_subnav = 'gallery';
} elseif (strpos($req_uri, '/media/') !== false) {
    $current_subnav = 'all';
} elseif (strpos($req_uri, '/notifications/templates.php') !== false) {
    $current_subnav = 'templates';
} elseif (strpos($req_uri, '/notifications/email.php') !== false) {
    $current_subnav = 'email';
} elseif (strpos($req_uri, '/notifications/sms.php') !== false) {
    $current_subnav = 'sms';
} elseif (strpos($req_uri, '/admin/notifications/whatsapp.php') !== false) {
    $current_subnav = 'whatsapp';
} elseif (strpos($req_uri, '/notifications/push.php') !== false) {
    $current_subnav = 'push';
} elseif (strpos($req_uri, '/notifications/logs.php') !== false) {
    $current_subnav = 'logs';
} elseif (strpos($req_uri, '/notifications/failed.php') !== false) {
    $current_subnav = 'failed';
} elseif (strpos($req_uri, '/notifications/providers.php') !== false) {
    $current_subnav = 'providers';
} elseif (strpos($req_uri, '/integrations/payment.php') !== false) {
    $current_subnav = 'payment';
} elseif (strpos($req_uri, '/integrations/shipping.php') !== false) {
    $current_subnav = 'shipping';
} elseif (strpos($req_uri, '/integrations/messaging.php') !== false) {
    $current_subnav = 'messaging';
} elseif (strpos($req_uri, '/integrations/webhooks.php') !== false) {
    $current_subnav = 'webhooks';
} elseif (strpos($req_uri, '/integrations/diagnostics.php') !== false) {
    $current_subnav = 'diagnostics';
} elseif (strpos($req_uri, '/integrations/logs.php') !== false) {
    $current_subnav = 'logs';
} elseif (strpos($req_uri, '/reports/sales.php') !== false) {
    $current_subnav = 'sales';
} elseif (strpos($req_uri, '/reports/orders.php') !== false) {
    $current_subnav = 'orders';
} elseif (strpos($req_uri, '/reports/revenue.php') !== false) {
    $current_subnav = 'revenue';
} elseif (strpos($req_uri, '/reports/products.php') !== false) {
    $current_subnav = 'products';
} elseif (strpos($req_uri, '/reports/categories.php') !== false) {
    $current_subnav = 'categories';
} elseif (strpos($req_uri, '/reports/inventory.php') !== false) {
    $current_subnav = 'inventory';
} elseif (strpos($req_uri, '/reports/customers.php') !== false) {
    $current_subnav = 'customers';
} elseif (strpos($req_uri, '/reports/roles.php') !== false) {
    $current_subnav = 'roles';
} elseif (strpos($req_uri, '/reports/payments.php') !== false) {
    $current_subnav = 'payments';
} elseif (strpos($req_uri, '/reports/shipping.php') !== false) {
    $current_subnav = 'shipping';
} elseif (strpos($req_uri, '/reports/coupons.php') !== false) {
    $current_subnav = 'coupons';
} elseif (strpos($req_uri, '/reports/returns.php') !== false) {
    $current_subnav = 'returns';
} elseif (strpos($req_uri, '/reports/export.php') !== false) {
    $current_subnav = 'export';
} elseif (strpos($req_uri, '/users/admins.php') !== false) {
    $current_subnav = 'admins';
} elseif (strpos($req_uri, '/users/roles.php') !== false) {
    $current_subnav = 'roles';
} elseif (strpos($req_uri, '/users/permissions.php') !== false) {
    $current_subnav = 'permissions';
} elseif (strpos($req_uri, '/users/sessions.php') !== false) {
    $current_subnav = 'sessions';
} elseif (strpos($req_uri, '/users/login-audit.php') !== false) {
    $current_subnav = 'login-audit';
} elseif (strpos($req_uri, '/users/security-events.php') !== false) {
    $current_subnav = 'security-events';
} elseif (strpos($req_uri, '/users/') !== false) {
    $current_subnav = 'overview';
} elseif (strpos($req_uri, '/audit/security.php') !== false) {
    $current_subnav = 'security';
} elseif (strpos($req_uri, '/audit/products.php') !== false) {
    $current_subnav = 'products';
} elseif (strpos($req_uri, '/audit/orders.php') !== false) {
    $current_subnav = 'orders';
} elseif (strpos($req_uri, '/audit/details.php') !== false) {
    $current_subnav = 'details';
} elseif (strpos($req_uri, '/audit/') !== false) {
    $current_subnav = 'index';
} elseif (strpos($req_uri, '/system/health.php') !== false) {
    $current_subnav = 'health';
} elseif (strpos($req_uri, '/system/settings.php') !== false) {
    $current_subnav = 'settings';
} elseif (strpos($req_uri, '/system/environment.php') !== false) {
    $current_subnav = 'environment';
} elseif (strpos($req_uri, '/system/database.php') !== false) {
    $current_subnav = 'database';
} elseif (strpos($req_uri, '/system/migrations.php') !== false) {
    $current_subnav = 'migrations';
} elseif (strpos($req_uri, '/system/cache.php') !== false) {
    $current_subnav = 'cache';
} elseif (strpos($req_uri, '/system/storage.php') !== false) {
    $current_subnav = 'storage';
} elseif (strpos($req_uri, '/system/logs.php') !== false) {
    $current_subnav = 'logs';
} elseif (strpos($req_uri, '/system/cron.php') !== false) {
    $current_subnav = 'cron';
} elseif (strpos($req_uri, '/system/maintenance.php') !== false) {
    $current_subnav = 'maintenance';
} elseif (strpos($req_uri, '/system/feature-flags.php') !== false) {
    $current_subnav = 'feature-flags';
} elseif (strpos($req_uri, '/system/backups.php') !== false) {
    $current_subnav = 'backups';
} elseif (strpos($req_uri, '/developer/api-registry.php') !== false) {
    $current_subnav = 'registry';
} elseif (strpos($req_uri, '/developer/api-health.php') !== false) {
    $current_subnav = 'health';
} elseif (strpos($req_uri, '/developer/webhooks.php') !== false) {
    $current_subnav = 'webhooks';
} elseif (strpos($req_uri, '/developer/queue.php') !== false) {
    $current_subnav = 'queue';
} elseif (strpos($req_uri, '/developer/routes.php') !== false) {
    $current_subnav = 'routes';
} elseif (strpos($req_uri, '/developer/migrations.php') !== false) {
    $current_subnav = 'migrations';
} elseif (strpos($req_uri, '/developer/diagnostics.php') !== false) {
    $current_subnav = 'diagnostics';
} elseif (strpos($req_uri, '/components/') !== false) {
    $current_subnav = 'components';
} elseif (strpos($req_uri, '/wholesale/pending.php') !== false || strpos($req_uri, '/resellers/pending.php') !== false) {
    $current_subnav = 'pending';
} elseif (strpos($req_uri, '/wholesale/approved.php') !== false || strpos($req_uri, '/resellers/approved.php') !== false) {
    $current_subnav = 'approved';
} elseif (strpos($req_uri, '/wholesale/rejected.php') !== false || strpos($req_uri, '/resellers/rejected.php') !== false) {
    $current_subnav = 'rejected';
} elseif (strpos($req_uri, '/wholesale/suspended.php') !== false || strpos($req_uri, '/resellers/suspended.php') !== false) {
    $current_subnav = 'suspended';
} elseif (strpos($req_uri, '/wholesale/applications.php') !== false || strpos($req_uri, '/resellers/applications.php') !== false) {
    $current_subnav = 'applications';
} elseif (strpos($req_uri, '/wholesale/verification.php') !== false || strpos($req_uri, '/resellers/verification.php') !== false) {
    $current_subnav = 'verification';
} elseif (strpos($req_uri, '/wholesale/documents.php') !== false || strpos($req_uri, '/resellers/documents.php') !== false) {
    $current_subnav = 'documents';
} elseif (strpos($req_uri, '/wholesale/pricing.php') !== false || strpos($req_uri, '/resellers/pricing.php') !== false) {
    $current_subnav = 'pricing';
} elseif (strpos($req_uri, '/wholesale/price-lists.php') !== false) {
    $current_subnav = 'price-lists';
} elseif (strpos($req_uri, '/wholesale/tiers.php') !== false) {
    $current_subnav = 'tiers';
} elseif (strpos($req_uri, '/wholesale/moq.php') !== false) {
    $current_subnav = 'moq';
} elseif (strpos($req_uri, '/wholesale/discounts.php') !== false) {
    $current_subnav = 'discounts';
} elseif (strpos($req_uri, '/wholesale/credit.php') !== false || strpos($req_uri, '/resellers/credit.php') !== false) {
    $current_subnav = 'credit';
} elseif (strpos($req_uri, '/wholesale/orders.php') !== false) {
    $current_subnav = 'orders';
} elseif (strpos($req_uri, '/resellers/commissions.php') !== false) {
    $current_subnav = 'commissions';
} elseif (strpos($req_uri, '/wholesale/segments.php') !== false || strpos($req_uri, '/resellers/segments.php') !== false) {
    $current_subnav = 'segments';
} elseif (strpos($req_uri, '/wholesale/analytics.php') !== false || strpos($req_uri, '/resellers/analytics.php') !== false) {
    $current_subnav = 'analytics';
} elseif (strpos($req_uri, '/inventory/stock-in.php') !== false) {
    $current_subnav = 'stock-in';
} elseif (strpos($req_uri, '/inventory/stock-out.php') !== false) {
    $current_subnav = 'stock-out';
} elseif (strpos($req_uri, '/inventory/adjustment.php') !== false) {
    $current_subnav = 'adjustment';
} elseif (strpos($req_uri, '/inventory/low-stock.php') !== false) {
    $current_subnav = 'low-stock';
} elseif (strpos($req_uri, '/inventory/ledger.php') !== false) {
    $current_subnav = 'ledger';
} elseif (strpos($req_uri, '/inventory/export.php') !== false) {
    $current_subnav = 'export';
} elseif (strpos($req_uri, '/inventory/') !== false) {
    $current_subnav = 'overview';
} elseif (strpos($req_uri, '/marketing/coupons.php') !== false) {
    $current_subnav = 'coupons';
} elseif (strpos($req_uri, '/marketing/discount-rules.php') !== false) {
    $current_subnav = 'discount-rules';
} elseif (strpos($req_uri, '/marketing/usage.php') !== false) {
    $current_subnav = 'usage';
} elseif (strpos($req_uri, '/marketing/expired.php') !== false) {
    $current_subnav = 'expired';
} elseif (strpos($req_uri, '/marketing/audit.php') !== false) {
    $current_subnav = 'audit';
} elseif (strpos($req_uri, '/marketing/banners.php') !== false) {
    $current_subnav = 'banners';
} elseif (strpos($req_uri, '/marketing/campaigns.php') !== false) {
    $current_subnav = 'campaigns';
} elseif (strpos($req_uri, '/shipping/zones.php') !== false) {
    $current_subnav = 'zones';
} elseif (strpos($req_uri, '/shipping/rates.php') !== false) {
    $current_subnav = 'rates';
} elseif (strpos($req_uri, '/shipping/methods.php') !== false) {
    $current_subnav = 'methods';
} elseif (strpos($req_uri, '/shipping/tracking.php') !== false) {
    $current_subnav = 'tracking';
} elseif (strpos($req_uri, '/shipping/labels.php') !== false) {
    $current_subnav = 'labels';
} elseif (strpos($req_uri, '/shipping/exceptions.php') !== false) {
    $current_subnav = 'exceptions';
} elseif (strpos($req_uri, '/shipping/audit.php') !== false) {
    $current_subnav = 'audit';
} elseif (strpos($req_uri, '/shipping/') !== false) {
    $current_subnav = 'shipments';
} elseif (strpos($req_uri, '/payments/failed.php') !== false) {
    $current_subnav = 'failed';
} elseif (strpos($req_uri, '/payments/razorpay.php') !== false) {
    $current_subnav = 'razorpay';
} elseif (strpos($req_uri, '/payments/reconciliation.php') !== false) {
    $current_subnav = 'reconciliation';
} elseif (strpos($req_uri, '/payments/pending.php') !== false) {
    $current_subnav = 'pending';
} elseif (strpos($req_uri, '/payments/successful.php') !== false) {
    $current_subnav = 'successful';
} elseif (strpos($req_uri, '/payments/refunds.php') !== false) {
    $current_subnav = 'refunds';
} elseif (strpos($req_uri, '/payments/webhooks.php') !== false) {
    $current_subnav = 'webhooks';
} elseif (strpos($req_uri, '/payments/audit.php') !== false) {
    $current_subnav = 'audit';
} elseif (strpos($req_uri, '/payments/') !== false) {
    $current_subnav = 'index';
} elseif (strpos($req_uri, '/marketing/sliders.php') !== false) {
    $current_subnav = 'sliders';
} elseif (strpos($req_uri, '/marketing/banners.php') !== false) {
    $current_subnav = 'banners';
} elseif (strpos($req_uri, '/marketing/homepage.php') !== false) {
    $current_subnav = 'homepage';
} elseif (strpos($req_uri, '/marketing/collections.php') !== false) {
    $current_subnav = 'collections';
} elseif (strpos($req_uri, '/marketing/curation.php') !== false) {
    $current_subnav = 'curation';
} elseif (strpos($req_uri, '/marketing/announcements.php') !== false) {
    $current_subnav = 'announcements';
} elseif (strpos($req_uri, '/marketing/seo.php') !== false) {
    $current_subnav = 'seo';
} elseif (strpos($req_uri, '/marketing/share-templates.php') !== false) {
    $current_subnav = 'share-templates';
} elseif (strpos($req_uri, '/marketing/social.php') !== false) {
    $current_subnav = 'social';
} elseif (strpos($req_uri, '/reviews/pending.php') !== false) {
    $current_subnav = 'pending';
} elseif (strpos($req_uri, '/reviews/approved.php') !== false) {
    $current_subnav = 'approved';
} elseif (strpos($req_uri, '/reviews/rejected.php') !== false) {
    $current_subnav = 'rejected';
} elseif (strpos($req_uri, '/reviews/audit.php') !== false) {
    $current_subnav = 'audit';
} elseif (strpos($req_uri, '/reviews/') !== false) {
    $current_subnav = 'all';
} elseif (strpos($req_uri, '/wholesale/export.php') !== false || strpos($req_uri, '/resellers/export.php') !== false) {
    $current_subnav = 'export';
} elseif (strpos($req_uri, '/wholesale/') !== false || strpos($req_uri, '/wholesalers/') !== false || strpos($req_uri, '/resellers/') !== false) {
    $current_subnav = 'all';
} else {
    $current_subnav = '';
}
?>
<!-- ══ Mobile Sidebar Backdrop ══ -->
<div class="adm-sidebar-backdrop" id="admSidebarBackdrop" style="display:none; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.6); z-index:99998; backdrop-filter:blur(3px);"></div>

<!-- ══ Left Sidebar Component ══ -->
<aside class="adm-sidebar" id="admSidebar">
    <!-- Brand Logo Box -->
    <div class="adm-sidebar-brand">
        <a href="/admin" class="adm-brand-link" title="DT Brand's Executive Admin">
            <img src="/assets/images/logo.png" alt="DT Brand's" class="adm-brand-logo-img">
            <div class="adm-brand-seal-mini" title="DT Brand's Admin">DT</div>
            <div class="adm-brand-meta">
                <span class="adm-brand-name">DT Brand's</span>
                <span class="adm-brand-badge">Admin CRM</span>
            </div>
        </a>
        <button type="button" class="adm-sidebar-toggle-btn" id="admSidebarToggleBtn" onclick="if(window.innerWidth <= 1024){ window.closeAdmMobileSidebar(); } else { if(typeof window.toggleSidebarCollapsed==='function') window.toggleSidebarCollapsed(); }" title="Toggle Navigation">
            <svg class="adm-icon-hamburger" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.2" fill="none"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
            <svg class="adm-icon-close" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.4" fill="none" style="display:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
    </div>

    <!-- Scrollable Navigation Area -->
    <div class="adm-sidebar-scroll">
        <!-- ── 1. MAIN ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">MAIN</div>
            <ul class="adm-nav-list">
                <li>
                    <a href="/admin" class="adm-nav-item <?php echo $current_nav === 'dashboard' ? 'active' : ''; ?>" id="navItem-overview" onclick="if(typeof switchAdmTab==='function' && document.getElementById('tab-overview')) { switchAdmTab('overview'); return false; }" data-title="Dashboard">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                        <span class="adm-nav-label">Dashboard</span>
                    </a>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'whatsapp' ? 'open' : ''; ?>">
                    <a href="/admin/whatsapp/" class="adm-nav-item <?php echo $current_nav === 'whatsapp' ? 'active' : ''; ?>" id="navItem-whatsapp" data-title="WhatsApp CRM Suite">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        <span class="adm-nav-label">WhatsApp CRM</span>
                        <span class="adm-nav-badge green">LIVE</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'whatsapp' ? 'open' : ''; ?>" id="admSubmenu-whatsapp">
                        <li>
                            <a href="/admin/whatsapp/" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && ($current_subnav === 'chat' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                                <span>Live Concierge &amp; Chat</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/whatsapp/inbox.php" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && $current_subnav === 'inbox') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>
                                <span>Team Inbox &amp; Consent</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/whatsapp/broadcast.php" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && $current_subnav === 'broadcast') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                                <span>Broadcast Studio</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/whatsapp/leads.php" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && $current_subnav === 'leads') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                <span>Lead Pipeline &amp; Outreach</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/whatsapp/templates.php" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && $current_subnav === 'templates') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                                <span>Message Templates &amp; HSM</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/whatsapp/templates.php?tab=gateway" class="adm-nav-subitem <?php echo ($current_nav === 'whatsapp' && $current_subnav === 'gateway') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                <span>Meta Cloud API Gateway</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li>
                    <a href="/admin/ai/" class="adm-nav-item <?php echo $current_nav === 'ai' ? 'active' : ''; ?>" id="navItem-ai" data-title="AI Command Center">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                        <span class="adm-nav-label">AI Command Center</span>
                        <span class="adm-nav-badge gold">AI</span>
                    </a>
                </li>
            </ul>
        </div>

        <!-- ── 2. COMMERCE ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">COMMERCE</div>
            <ul class="adm-nav-list">
                <!-- PRODUCTS WITH REAL SVG SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'products' ? 'open' : ''; ?>">
                    <a href="/admin/products/" class="adm-nav-item <?php echo $current_nav === 'products' ? 'active' : ''; ?>" id="navItem-products" data-title="Products (<?php echo $sb_products_count; ?> SKUs)">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
                        <span class="adm-nav-label">Products</span>
                        <span class="adm-nav-badge gold"><?php echo $sb_products_count; ?></span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <!-- SUBMENU ITEMS LIST WITH CRISP SVG ICONS -->
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'products' ? 'open' : ''; ?>" id="admSubmenu-products">
                        <li>
                            <a href="/admin/products/" class="adm-nav-subitem <?php echo ($current_nav === 'products' && empty($current_subnav)) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>All Products</span>
                                <span class="adm-nav-badge" id="admNavProductsAllBadge"><?php echo $sb_products_count; ?></span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/add.php" class="adm-nav-subitem <?php echo $current_subnav === 'add' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                <span>Add Product</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/categories/" class="adm-nav-subitem <?php echo $current_subnav === 'categories' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                                <span>Categories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/subcategories/" class="adm-nav-subitem <?php echo $current_subnav === 'subcategories' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 6h16M4 12h10M4 18h6"></path></svg>
                                <span>Subcategories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/brands/" class="adm-nav-subitem <?php echo $current_subnav === 'brands' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><circle cx="7.5" cy="7.5" r="1.5"></circle></svg>
                                <span>Brands</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/attributes/" class="adm-nav-subitem <?php echo $current_subnav === 'attributes' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path></svg>
                                <span>Attributes</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/variants/" class="adm-nav-subitem <?php echo $current_subnav === 'variants' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="16 3 21 3 21 8"></polyline><line x1="4" y1="20" x2="21" y2="3"></line><polyline points="21 16 21 21 16 21"></polyline><line x1="15" y1="15" x2="21" y2="21"></line></svg>
                                <span>Variants Matrix</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/media/" class="adm-nav-subitem <?php echo $current_subnav === 'media' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                <span>Media Gallery</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/featured/" class="adm-nav-subitem <?php echo $current_subnav === 'featured' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Featured</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/best-sellers/" class="adm-nav-subitem <?php echo $current_subnav === 'best-sellers' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>
                                <span>Best Sellers</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/new-arrivals/" class="adm-nav-subitem <?php echo $current_subnav === 'new-arrivals' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15 8 21 9 17 14 18 20 12 17 6 20 7 14 3 9 9 8 12 2"></polygon></svg>
                                <span>New Arrivals</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/reviews/" class="adm-nav-subitem <?php echo $current_subnav === 'reviews' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>Reviews Moderation</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/imports/" class="adm-nav-subitem <?php echo $current_subnav === 'imports' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Import Wizard</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/exports/" class="adm-nav-subitem <?php echo $current_subnav === 'exports' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                <span>Export Studio</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/imports/history.php" class="adm-nav-subitem <?php echo $current_subnav === 'imports-history' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Import History</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/products/exports/history.php" class="adm-nav-subitem <?php echo $current_subnav === 'exports-history' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                <span>Export History</span>
                            </a>
                        </li>
                    </ul>
                </li>

                <!-- CATALOGUE WITH REAL SVG SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'catalogue' ? 'open' : ''; ?>">
                    <a href="/admin/catalogue/" class="adm-nav-item <?php echo $current_nav === 'catalogue' ? 'active' : ''; ?>" id="navItem-catalogue" data-title="Catalogue (<?php echo $sb_categories_count; ?> Categories)">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
                        <span class="adm-nav-label">Catalogue</span>
                        <span class="adm-nav-badge gold"><?php echo $sb_categories_count; ?> Cats</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'catalogue' ? 'open' : ''; ?>" id="admSubmenu-catalogue">
                        <li>
                            <a href="/admin/catalogue/" class="adm-nav-subitem <?php echo ($current_nav === 'catalogue' && $current_subnav === 'overview') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Overview Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/hierarchy.php" class="adm-nav-subitem <?php echo $current_subnav === 'hierarchy' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="6" y1="3" x2="6" y2="15"></line><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path></svg>
                                <span>Hierarchy Tree</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/categories/" class="adm-nav-subitem <?php echo $current_subnav === 'categories' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                                <span>Categories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/subcategories/" class="adm-nav-subitem <?php echo $current_subnav === 'subcategories' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                                <span>Subcategories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/collections/" class="adm-nav-subitem <?php echo $current_subnav === 'collections' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Collections</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/featured.php" class="adm-nav-subitem <?php echo $current_subnav === 'featured' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15 8 21 9 17 14 18 20 12 17 6 20 7 14 3 9 9 8 12 2"></polygon></svg>
                                <span>Featured Sections</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/banners/" class="adm-nav-subitem <?php echo $current_subnav === 'banners' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                <span>Banners</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/navigation.php" class="adm-nav-subitem <?php echo $current_subnav === 'navigation' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                                <span>Navigation Builder</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/merchandising.php" class="adm-nav-subitem <?php echo $current_subnav === 'merchandising' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
                                <span>Merchandising</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/seo/" class="adm-nav-subitem <?php echo $current_subnav === 'seo' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                <span>SEO Suite</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/categories/bulk-actions.php" class="adm-nav-subitem <?php echo $current_subnav === 'categories-bulk' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                                <span>Category Bulk Actions</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/categories/reorder.php" class="adm-nav-subitem <?php echo $current_subnav === 'categories-reorder' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                                <span>Reorder Categories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/subcategories/reorder.php" class="adm-nav-subitem <?php echo $current_subnav === 'subcategories-reorder' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 6h16M4 12h10M4 18h6"></path></svg>
                                <span>Reorder Subcategories</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/catalogue/banners/reorder.php" class="adm-nav-subitem <?php echo $current_subnav === 'banners-reorder' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line></svg>
                                <span>Reorder Banners</span>
                            </a>
                        </li>
                    </ul>
                </li>

                <!-- ORDERS WITH REAL SVG SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'orders' ? 'open' : ''; ?>">
                    <a href="/admin/orders/" class="adm-nav-item <?php echo $current_nav === 'orders' ? 'active' : ''; ?>" id="navItem-orders" data-title="Orders (<?php echo $sb_orders_count; ?>)">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                        <span class="adm-nav-label">Orders</span>
                        <span class="adm-nav-badge gold" id="admNavOrdersBadge"><?php echo $sb_orders_count; ?></span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'orders' ? 'open' : ''; ?>" id="admSubmenu-orders">
                        <li>
                            <a href="/admin/orders/index.php" class="adm-nav-subitem <?php echo ($current_nav === 'orders' && ($current_subnav === 'all' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>All Orders</span>
                                <span class="adm-nav-badge"><?php echo $sb_orders_count; ?></span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/create.php" class="adm-nav-subitem <?php echo $current_subnav === 'create' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                <span>Create Order</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/pending.php" class="adm-nav-subitem <?php echo $current_subnav === 'pending' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Pending</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/confirmed.php" class="adm-nav-subitem <?php echo $current_subnav === 'confirmed' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 12l2 2 4-4"></path><circle cx="12" cy="12" r="10"></circle></svg>
                                <span>Confirmed</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/processing.php" class="adm-nav-subitem <?php echo $current_subnav === 'processing' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                                <span>Processing</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/packed.php" class="adm-nav-subitem <?php echo $current_subnav === 'packed' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                <span>Packed</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/shipped.php" class="adm-nav-subitem <?php echo $current_subnav === 'shipped' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>In Transit / Shipped</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/out-for-delivery.php" class="adm-nav-subitem <?php echo $current_subnav === 'out-for-delivery' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>
                                <span>Out for Delivery</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/delivered.php" class="adm-nav-subitem <?php echo $current_subnav === 'delivered' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6L9 17l-5-5"></path></svg>
                                <span>Delivered</span>
                                <?php if ($sb_orders_delivered_count > 0): ?><span class="adm-nav-badge"><?php echo $sb_orders_delivered_count; ?></span><?php endif; ?>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/cancelled.php" class="adm-nav-subitem <?php echo $current_subnav === 'cancelled' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
                                <span>Cancelled</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/failed.php" class="adm-nav-subitem <?php echo $current_subnav === 'failed' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                <span>Failed Orders</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/returns.php" class="adm-nav-subitem <?php echo $current_subnav === 'returns' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
                                <span>RMA Returns</span>
                                <?php if ($sb_returns_count > 0): ?><span class="adm-nav-badge"><?php echo $sb_returns_count; ?></span><?php endif; ?>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/returned.php" class="adm-nav-subitem <?php echo $current_subnav === 'returned' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>
                                <span>Returned Orders</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/refunds.php" class="adm-nav-subitem <?php echo $current_subnav === 'refunds' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                <span>Refunds Ledger</span>
                                <?php if ($sb_refunds_count > 0): ?><span class="adm-nav-badge"><?php echo $sb_refunds_count; ?></span><?php endif; ?>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/refunded.php" class="adm-nav-subitem <?php echo $current_subnav === 'refunded' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                                <span>Refunded Orders</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/ledger.php" class="adm-nav-subitem <?php echo $current_subnav === 'ledger' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Orders Audit Ledger</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/orders/export.php" class="adm-nav-subitem <?php echo $current_subnav === 'export' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Export Studio</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'pricing' ? 'open' : ''; ?>">
                    <a href="/admin/pricing/" class="adm-nav-item <?php echo $current_nav === 'pricing' ? 'active' : ''; ?>" id="navItem-pricing" data-title="Multi-Tier Pricing">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                        <span class="adm-nav-label">Pricing &amp; Discounts</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'pricing' ? 'open' : ''; ?>" id="admSubmenu-pricing">
                        <li>
                            <a href="/admin/pricing/" class="adm-nav-subitem <?php echo ($current_nav === 'pricing' && ($current_subnav === 'index' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                <span>Pricing Overview</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/pricing/wholesale.php" class="adm-nav-subitem <?php echo $current_subnav === 'wholesale' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                <span>Wholesale Tiers</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/pricing/reseller.php" class="adm-nav-subitem <?php echo $current_subnav === 'reseller' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                                <span>Reseller Hub Rates</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/pricing/retail.php" class="adm-nav-subitem <?php echo $current_subnav === 'retail' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
                                <span>Retailer Pricing</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/pricing/discounts.php" class="adm-nav-subitem <?php echo $current_subnav === 'discounts' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="9" y1="15" x2="15" y2="9"></line><circle cx="9.5" cy="9.5" r=".5"></circle><circle cx="14.5" cy="14.5" r=".5"></circle></svg>
                                <span>Discounts &amp; Coupons</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/pricing/history.php" class="adm-nav-subitem <?php echo $current_subnav === 'history' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Price History Ledger</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'reviews' ? 'open' : ''; ?>">
                    <a href="/admin/reviews/" class="adm-nav-item <?php echo $current_nav === 'reviews' ? 'active' : ''; ?>" id="navItem-reviews" data-title="Customer Reviews">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                        <span class="adm-nav-label">Reviews</span>
                        <?php if (!empty($sb_reviews_pending_count) && $sb_reviews_pending_count > 0): ?>
                            <span class="adm-nav-badge gold"><?php echo $sb_reviews_pending_count; ?></span>
                        <?php endif; ?>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'reviews' ? 'open' : ''; ?>" id="admSubmenu-reviews">
                        <li>
                            <a href="/admin/reviews/" class="adm-nav-subitem <?php echo ($current_nav === 'reviews' && ($current_subnav === 'all' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>All Reviews</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reviews/pending.php" class="adm-nav-subitem <?php echo $current_subnav === 'pending' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Pending Queue</span>
                                <?php if (!empty($sb_reviews_pending_count) && $sb_reviews_pending_count > 0): ?>
                                    <span class="adm-nav-badge gold"><?php echo $sb_reviews_pending_count; ?></span>
                                <?php endif; ?>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reviews/approved.php" class="adm-nav-subitem <?php echo $current_subnav === 'approved' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                                <span>Approved &amp; Live</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reviews/rejected.php" class="adm-nav-subitem <?php echo $current_subnav === 'rejected' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>
                                <span>Rejected / Spam</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reviews/audit.php" class="adm-nav-subitem <?php echo $current_subnav === 'audit' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                                <span>Moderation Audit</span>
                            </a>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>


        <!-- ── 3. CUSTOMERS ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">CUSTOMERS</div>
            <ul class="adm-nav-list">
                <!-- CUSTOMERS WITH REAL SVG SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'customers' ? 'open' : ''; ?>">
                    <a href="/admin/customers/" class="adm-nav-item <?php echo $current_nav === 'customers' ? 'active' : ''; ?>" id="navItem-customers" data-title="Customers Directory">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="10" r="3"></circle></svg>
                        <span class="adm-nav-label">Customers</span>
                        <span class="adm-nav-badge gold"><?php echo $sb_customers_count; ?></span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'customers' ? 'open' : ''; ?>" id="admSubmenu-customers">
                        <li>
                            <a href="/admin/customers/" class="adm-nav-subitem <?php echo ($current_nav === 'customers' && $current_subnav === 'all') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>All Customers</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/wholesalers.php" class="adm-nav-subitem <?php echo $current_subnav === 'wholesalers' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Wholesalers B2B</span>
                                <span class="adm-nav-badge gold"><?php echo $sb_wholesale_count; ?></span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/resellers.php" class="adm-nav-subitem <?php echo $current_subnav === 'resellers' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>VIP Resellers</span>
                                <span class="adm-nav-badge" style="background:#F3E8FF; color:#7E22CE;"><?php echo $sb_reseller_count; ?></span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/retailers.php" class="adm-nav-subitem <?php echo $current_subnav === 'retailers' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                <span>Retailers &amp; Boutiques</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/pending.php" class="adm-nav-subitem <?php echo $current_subnav === 'pending' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 12l2 2 4-4"></path><path d="M21 12c0 4.97-4.03 9-9 9s-9-4.03-9-9 4.03-9 9-9c1.66 0 3.22.45 4.56 1.24"></path></svg>
                                <span>Trade Approvals</span>
                                <?php if ($sb_pending_trade_count > 0): ?>
                                    <span class="adm-nav-badge gold"><?php echo $sb_pending_trade_count; ?></span>
                                <?php endif; ?>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/active.php" class="adm-nav-subitem <?php echo $current_subnav === 'active' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                                <span>Active Verified</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/inactive.php" class="adm-nav-subitem <?php echo $current_subnav === 'inactive' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Inactive / Dormant</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/new.php" class="adm-nav-subitem <?php echo $current_subnav === 'new' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>
                                <span>New Registrations</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/segments.php" class="adm-nav-subitem <?php echo $current_subnav === 'segments' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Cohort Builder</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/tags.php" class="adm-nav-subitem <?php echo $current_subnav === 'tags' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                                <span>Labels &amp; Cohorts</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/analytics.php" class="adm-nav-subitem <?php echo $current_subnav === 'analytics' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                                <span>Customer Analytics</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/support.php" class="adm-nav-subitem <?php echo $current_subnav === 'support' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                                <span>Support Tickets</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/addresses.php" class="adm-nav-subitem <?php echo $current_subnav === 'addresses' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                <span>Customer Addresses</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/orders.php" class="adm-nav-subitem <?php echo $current_subnav === 'orders' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                <span>Buyer Order History</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/notes.php" class="adm-nav-subitem <?php echo $current_subnav === 'notes' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                <span>CRM Notes</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/activity.php" class="adm-nav-subitem <?php echo $current_subnav === 'activity' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                <span>Buyer Activity</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/customers/export.php" class="adm-nav-subitem <?php echo $current_subnav === 'export' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Export Studio</span>
                            </a>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>

        <!-- ── 4. LOGISTICS & STOCK ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">LOGISTICS & STOCK</div>
            <ul class="adm-nav-list">
                <!-- INVENTORY & STOCK WITH SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'inventory' ? 'open' : ''; ?>">
                    <a href="/admin/inventory/" class="adm-nav-item <?php echo $current_nav === 'inventory' ? 'active' : ''; ?>" id="navItem-inventory" data-title="Warehouse Inventory">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"></path><path d="m3.3 7 8.7 5 8.7-5"></path><path d="M12 22V12"></path></svg>
                        <span class="adm-nav-label">Inventory &amp; Stock</span>
                        <span class="adm-nav-badge gold">HUB</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'inventory' ? 'open' : ''; ?>" id="admSubmenu-inventory">
                        <li>
                            <a href="/admin/inventory/index.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && ($current_subnav === 'overview' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                                <span>Stock Overview</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/stock-in.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'stock-in') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Stock Inward</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/stock-out.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'stock-out') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                <span>Stock Outward</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/adjustment.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'adjustment') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect><path d="M9 14l2 2 4-4"></path></svg>
                                <span>Reconciliation</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/low-stock.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'low-stock') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                <span>Low Stock Alarms</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/ledger.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'ledger') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                                <span>Movement Ledger</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/inventory/export.php" class="adm-nav-subitem <?php echo ($current_nav === 'inventory' && $current_subnav === 'export') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Export Stock CSV</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- SHIPPING LOGISTICS WITH EXPANDABLE SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'shipping' ? 'open' : ''; ?>">
                    <a href="/admin/shipping/" class="adm-nav-item <?php echo $current_nav === 'shipping' ? 'active' : ''; ?>" id="navItem-shipping" data-title="Shipping Logistics">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                        <span class="adm-nav-label">Shipping Logistics</span>
                        <span class="adm-nav-badge gold">LOGISTICS</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'shipping' ? 'open' : ''; ?>" id="admSubmenu-shipping">
                        <li>
                            <a href="/admin/shipping/index.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && ($current_subnav === 'shipments' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                                <span>All Shipments</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/zones.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'zones') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon><line x1="8" y1="2" x2="8" y2="18"></line><line x1="16" y1="6" x2="16" y2="22"></line></svg>
                                <span>Zones & Geography</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/rates.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'rates') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                <span>Freight Rates Matrix</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/methods.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'methods') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                <span>Carrier Partners (API)</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/tracking.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'tracking') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>
                                <span>Live Tracking Console</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/labels.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'labels') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
                                <span>Labels & Manifest</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/exceptions.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'exceptions') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#DC2626" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                <span>Delivery Exceptions (NDR)</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/shipping/audit.php" class="adm-nav-subitem <?php echo ($current_nav === 'shipping' && $current_subnav === 'audit') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Shipping Audit & Health</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- PAYMENTS & GATEWAYS WITH LUXURY SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'payments' ? 'open' : ''; ?>">
                    <a href="/admin/payments/" class="adm-nav-item <?php echo $current_nav === 'payments' ? 'active' : ''; ?>" id="navItem-payments" data-title="Payments & Gateways">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                        <span class="adm-nav-label">Payments & Gateways</span>
                        <span class="adm-nav-badge gold">ALL</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'payments' ? 'open' : ''; ?>" id="admSubmenu-payments">
                        <li>
                            <a href="/admin/payments/index.php" class="adm-nav-subitem <?php echo ($current_nav === 'payments' && ($current_subnav === 'index' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Transactions Ledger</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/failed.php" class="adm-nav-subitem <?php echo $current_subnav === 'failed' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                                <span>Failed &amp; Recovery</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/razorpay.php" class="adm-nav-subitem <?php echo $current_subnav === 'razorpay' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
                                <span>Razorpay PG Studio</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/reconciliation.php" class="adm-nav-subitem <?php echo $current_subnav === 'reconciliation' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Financial Reconciliation</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/pending.php" class="adm-nav-subitem <?php echo $current_subnav === 'pending' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Pending UTR Verification</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/successful.php" class="adm-nav-subitem <?php echo $current_subnav === 'successful' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                                <span>Verified Collections</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/refunds.php" class="adm-nav-subitem <?php echo $current_subnav === 'refunds' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 4v6h6"></path><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
                                <span>Refunds &amp; Chargebacks</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/webhooks.php" class="adm-nav-subitem <?php echo $current_subnav === 'webhooks' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                                <span>Webhook Events</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/payments/audit.php" class="adm-nav-subitem <?php echo $current_subnav === 'audit' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Security &amp; Audit</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/settings/payment.php" class="adm-nav-subitem <?php echo ($current_nav === 'payments' && $current_subnav === 'gateways') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                <span>Gateway Settings</span>
                            </a>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>

        <!-- ── 5. MARKETING & CMS ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">MARKETING & CMS</div>
            <ul class="adm-nav-list">
                <!-- MARKETING & OFFERS WITH SECTION 26 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'marketing' ? 'open' : ''; ?>">
                    <a href="/admin/marketing/" class="adm-nav-item <?php echo $current_nav === 'marketing' ? 'active' : ''; ?>" id="navItem-marketing" data-title="Marketing & Offers">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                        <span class="adm-nav-label">Marketing & Offers</span>
                        <span class="adm-nav-badge gold">PROMO</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'marketing' ? 'open' : ''; ?>" id="admSubmenu-marketing">
                        <li>
                            <a href="/admin/marketing/" class="adm-nav-subitem <?php echo ($current_nav === 'marketing' && empty($current_subnav)) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Overview Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/sliders.php" class="adm-nav-subitem <?php echo $current_subnav === 'sliders' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
                                <span>Hero Sliders</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/banners.php" class="adm-nav-subitem <?php echo $current_subnav === 'banners' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                <span>Banners &amp; Promos</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/homepage.php" class="adm-nav-subitem <?php echo $current_subnav === 'homepage' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                                <span>Homepage Layout</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/collections.php" class="adm-nav-subitem <?php echo $current_subnav === 'collections' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
                                <span>Curated Collections</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/curation.php" class="adm-nav-subitem <?php echo $current_subnav === 'curation' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Product Curation</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/announcements.php" class="adm-nav-subitem <?php echo $current_subnav === 'announcements' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                                <span>Store Announcements</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/seo.php" class="adm-nav-subitem <?php echo $current_subnav === 'seo' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                <span>SEO &amp; OpenGraph</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/share-templates.php" class="adm-nav-subitem <?php echo $current_subnav === 'share-templates' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
                                <span>Share Templates</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/social.php" class="adm-nav-subitem <?php echo $current_subnav === 'social' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>
                                <span>Social &amp; Concierge</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/coupons.php" class="adm-nav-subitem <?php echo $current_subnav === 'coupons' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                                <span>Coupons Studio</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/discount-rules.php" class="adm-nav-subitem <?php echo $current_subnav === 'discount-rules' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                <span>Discount Rules</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/usage.php" class="adm-nav-subitem <?php echo $current_subnav === 'usage' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Usage Ledger</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/expired.php" class="adm-nav-subitem <?php echo $current_subnav === 'expired' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Expired Codes</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/audit.php" class="adm-nav-subitem <?php echo $current_subnav === 'audit' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Security Audit</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/marketing/campaigns.php" class="adm-nav-subitem <?php echo $current_subnav === 'campaigns' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                                <span>Campaigns</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'cms' ? 'open' : ''; ?>">
                    <a href="/admin/cms/" class="adm-nav-item <?php echo $current_nav === 'cms' ? 'active' : ''; ?>" id="navItem-cms" data-title="CMS & Storefront Pages">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                        <span class="adm-nav-label">CMS Pages</span>
                        <span class="adm-nav-badge gold">PAGES</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'cms' ? 'open' : ''; ?>" id="admSubmenu-cms">
                        <li>
                            <a href="/admin/cms/customizer.php" class="adm-nav-subitem <?php echo ($current_nav === 'cms' && $current_subnav === 'customizer') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="13.5" cy="6.5" r=".5"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>
                                <span>Theme Customizer</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/cms/homepage.php" class="adm-nav-subitem <?php echo ($current_nav === 'cms' && $current_subnav === 'homepage') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
                                <span>Homepage CMS</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/cms/about.php" class="adm-nav-subitem <?php echo ($current_nav === 'cms' && $current_subnav === 'about') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
                                <span>About Us Page</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/cms/contact.php" class="adm-nav-subitem <?php echo ($current_nav === 'cms' && $current_subnav === 'contact') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                <span>Contact &amp; Showroom</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'media' ? 'open' : ''; ?>">
                    <a href="/admin/media/" class="adm-nav-item <?php echo $current_nav === 'media' ? 'active' : ''; ?>" id="navItem-media" onclick="if(typeof switchAdmTab==='function' && document.getElementById('tab-media')) { switchAdmTab('media'); return false; }" data-title="Media Library">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                        <span class="adm-nav-label">Media Library</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'media' ? 'open' : ''; ?>" id="admSubmenu-media">
                        <li>
                            <a href="/admin/media/" class="adm-nav-subitem <?php echo ($current_nav === 'media' && ($current_subnav === 'all' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>All Media</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/media/upload.php" class="adm-nav-subitem <?php echo $current_subnav === 'upload' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                <span>Upload Media</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/media/gallery.php" class="adm-nav-subitem <?php echo $current_subnav === 'gallery' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                                <span>Gallery Folders</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- NOTIFICATIONS WITH SECTION 31 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'notifications' ? 'open' : ''; ?>">
                    <a href="/admin/notifications/" class="adm-nav-item <?php echo $current_nav === 'notifications' ? 'active' : ''; ?>" id="navItem-notifications" data-title="Notifications Suite">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                        <span class="adm-nav-label">Notifications</span>
                        <?php if ($sb_notif_failed_count > 0): ?>
                            <span class="adm-nav-badge crimson" title="<?= $sb_notif_failed_count ?> failed messages in DLQ"><?= $sb_notif_failed_count ?>!</span>
                        <?php else: ?>
                            <span class="adm-nav-badge gold">HUB</span>
                        <?php endif; ?>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'notifications' ? 'open' : ''; ?>" id="admSubmenu-notifications">
                        <li>
                            <a href="/admin/notifications/" class="adm-nav-subitem <?php echo ($current_nav === 'notifications' && empty($current_subnav)) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Overview Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/templates.php" class="adm-nav-subitem <?php echo $current_subnav === 'templates' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Templates Studio</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/email.php" class="adm-nav-subitem <?php echo $current_subnav === 'email' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                                <span>Transactional Email</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/sms.php" class="adm-nav-subitem <?php echo $current_subnav === 'sms' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>
                                <span>DLT SMS Gateway</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/whatsapp.php" class="adm-nav-subitem <?php echo $current_subnav === 'whatsapp' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>WhatsApp Logs</span>
                            </a>
                        </li>

                        <li>
                            <a href="/admin/notifications/push.php" class="adm-nav-subitem <?php echo $current_subnav === 'push' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                                <span>Push &amp; Broadcast</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/logs.php" class="adm-nav-subitem <?php echo $current_subnav === 'logs' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Delivery Logs</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/failed.php" class="adm-nav-subitem <?php echo $current_subnav === 'failed' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                                <span>Failed &amp; Dead-Letter</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/notifications/providers.php" class="adm-nav-subitem <?php echo $current_subnav === 'providers' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Gateway Providers</span>
                            </a>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>

        <!-- ── 6. SYSTEM & INTEL ── -->
        <div class="adm-nav-group">
            <div class="adm-nav-heading">SYSTEM & INTEL</div>
            <ul class="adm-nav-list">
                <!-- REPORTS & ANALYTICS WITH SECTION 33 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'reports' ? 'open' : ''; ?>">
                    <a href="/admin/reports/" class="adm-nav-item <?php echo $current_nav === 'reports' ? 'active' : ''; ?>" id="navItem-reports">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <line x1="18" y1="20" x2="18" y2="10"></line>
                            <line x1="12" y1="20" x2="12" y2="4"></line>
                            <line x1="6" y1="20" x2="6" y2="14"></line>
                        </svg>
                        <span class="adm-nav-label">Reports &amp; Analytics</span>
                        <span class="adm-nav-badge gold">PRO</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                            </svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'reports' ? 'open' : ''; ?>" id="admSubmenu-reports">
                        <li>
                            <a href="/admin/reports/" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && ($current_subnav === '' || $current_subnav === 'reports')) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Master BI Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/sales.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'sales') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                                <span>Sales &amp; Channels</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/orders.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'orders') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
                                <span>Orders Funnel</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/revenue.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'revenue') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                <span>Revenue &amp; P&amp;L</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/gst.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'gst') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                <span>GST &amp; GSTR-1 Ledger</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/products.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'products') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
                                <span>Products Performance</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/categories.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'categories') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Category Margins</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/inventory.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'inventory') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                <span>Inventory Valuation</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/customers.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'customers') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path></svg>
                                <span>Customers &amp; LTV</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/roles.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'roles') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="19" y1="8" x2="19" y2="14"></line><line x1="22" y1="11" x2="16" y2="11"></line></svg>
                                <span>Role Distribution</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/payments.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'payments') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                                <span>Payment Settlements</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/shipping.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'shipping') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>Shipping SLAs</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/coupons.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'coupons') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                                <span>Coupon Efficiency</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/returns.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'returns') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
                                <span>Returns &amp; Refunds</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/reports/export.php" class="adm-nav-subitem <?php echo ($current_nav === 'reports' && $current_subnav === 'export') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Export Studio</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- ADMIN SECURITY & ROLES WITH SECTION 34 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'users' ? 'open' : ''; ?>">
                    <a href="/admin/users/" class="adm-nav-item <?php echo $current_nav === 'users' ? 'active' : ''; ?>" id="navItem-users" data-title="Admin Security & Roles">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                        </svg>
                        <span class="adm-nav-label">Admin Security</span>
                        <span class="adm-nav-badge gold">RBAC</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                            </svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'users' ? 'open' : ''; ?>" id="admSubmenu-users">
                        <li>
                            <a href="/admin/users/" class="adm-nav-subitem <?php echo ($current_nav === 'users' && ($current_subnav === 'overview' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Security Console</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/admins.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'admins') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                <span>Admin Users</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/roles.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'roles') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>Admin Roles</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/permissions.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'permissions') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                <span>Permissions Matrix</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/sessions.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'sessions') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
                                <span>Active Sessions</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/login-audit.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'login-audit') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Login Audit</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/security-events.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'security-events') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                <span>Security Events</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/users/activity-logs.php" class="adm-nav-subitem <?php echo ($current_nav === 'users' && $current_subnav === 'activity-logs') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                <span>Audit &amp; Activity Logs</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- ENTERPRISE AUDIT LOGS WITH SECTION 35 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'audit' ? 'open' : ''; ?>">
                    <a href="/admin/audit/" class="adm-nav-item <?php echo $current_nav === 'audit' ? 'active' : ''; ?>" id="navItem-audit" data-title="Enterprise Audit Logs">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                        </svg>
                        <span class="adm-nav-label">Audit Logs</span>
                        <span class="adm-nav-badge gold">AUDIT</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                            </svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'audit' ? 'open' : ''; ?>" id="admSubmenu-audit">
                        <li>
                            <a href="/admin/audit/" class="adm-nav-subitem <?php echo ($current_nav === 'audit' && ($current_subnav === 'index' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Master Audit Feed</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/audit/security.php" class="adm-nav-subitem <?php echo ($current_nav === 'audit' && $current_subnav === 'security') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Security &amp; Access</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/audit/products.php" class="adm-nav-subitem <?php echo ($current_nav === 'audit' && $current_subnav === 'products') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                <span>Catalog &amp; Pricing</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/audit/orders.php" class="adm-nav-subitem <?php echo ($current_nav === 'audit' && $current_subnav === 'orders') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>Orders &amp; Payments</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- INTEGRATIONS WITH SECTION 32 SUBMENU -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'integrations' ? 'open' : ''; ?>">
                    <a href="/admin/integrations/" class="adm-nav-item <?php echo $current_nav === 'integrations' ? 'active' : ''; ?>" id="navItem-integrations">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <circle cx="12" cy="12" r="3"></circle>
                            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l-.06-.06a1.65 1.65 0 0 0-.33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                        </svg>
                        <span class="adm-nav-label">Integrations</span>
                        <span class="adm-nav-badge gold">API</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5">
                                <polyline points="6 9 12 15 18 9"></polyline>
                            </svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'integrations' ? 'open' : ''; ?>" id="admSubmenu-integrations">
                        <li>
                            <a href="/admin/integrations/" class="adm-nav-subitem <?php echo ($current_nav === 'integrations' && ($current_subnav === '' || $current_subnav === 'integrations')) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Master Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/payment.php" class="adm-nav-subitem <?php echo $current_subnav === 'payment' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                                <span>Payment Gateways</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/shipping.php" class="adm-nav-subitem <?php echo $current_subnav === 'shipping' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>Shipping Logistics</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/messaging.php" class="adm-nav-subitem <?php echo $current_subnav === 'messaging' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>Messaging &amp; Alerts</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/webhooks.php" class="adm-nav-subitem <?php echo $current_subnav === 'webhooks' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                                <span>Webhooks Central</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/diagnostics.php" class="adm-nav-subitem <?php echo $current_subnav === 'diagnostics' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                <span>Safe Diagnostics</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/integrations/logs.php" class="adm-nav-subitem <?php echo $current_subnav === 'logs' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span>Request Logs</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'settings' ? 'open' : ''; ?>">
                    <a href="/admin/settings/" class="adm-nav-item <?php echo $current_nav === 'settings' ? 'active' : ''; ?>" id="navItem-settings" data-title="Store Settings & Configuration">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="3"></circle>
                            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                        </svg>
                        <span class="adm-nav-label">Store Settings</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'settings' ? 'open' : ''; ?>" id="admSubmenu-settings">
                        <li>
                            <a href="/admin/settings/general.php" class="adm-nav-subitem <?php echo ($current_nav === 'settings' && $current_subnav === 'general') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>
                                <span>Store Profile &amp; General</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/settings/company.php" class="adm-nav-subitem <?php echo ($current_nav === 'settings' && $current_subnav === 'company') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                                <span>Company &amp; Legal Profile</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/settings/payment.php" class="adm-nav-subitem <?php echo ($current_nav === 'settings' && $current_subnav === 'payment') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>
                                <span>Payment Gateways Setup</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/settings/shipping.php" class="adm-nav-subitem <?php echo ($current_nav === 'settings' && $current_subnav === 'shipping') ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>Shipping Logistics Setup</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/settings/" class="adm-nav-subitem <?php echo ($current_nav === 'settings' && ($current_subnav === 'overview' || empty($current_subnav))) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Settings Overview Hub</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li class="adm-nav-has-sub <?php echo $current_nav === 'system' ? 'open' : ''; ?>">
                    <a href="/admin/system/" class="adm-nav-item <?php echo $current_nav === 'system' ? 'active' : ''; ?>" id="navItem-system" data-title="System Admin Suite">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.07 4.93a10 10 0 1 1-14.14 0"></path><path d="M12 2v4"></path></svg>
                        <span class="adm-nav-label">System Admin</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'system' ? 'open' : ''; ?>" id="admSubmenu-system">
                        <li>
                            <a href="/admin/system/" class="adm-nav-subitem <?php echo ($current_nav === 'system' && empty($current_subnav)) ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Suite Hub</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/health.php" class="adm-nav-subitem <?php echo $current_subnav === 'health' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
                                <span>Health Monitor</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/auto-audit.php" class="adm-nav-subitem <?php echo $current_subnav === 'auto-audit' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>
                                <span>AI Auto Audit &amp; Repair</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/settings.php" class="adm-nav-subitem <?php echo $current_subnav === 'settings' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.07 4.93a10 10 0 1 1-14.14 0"></path></svg>
                                <span>System Settings</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/environment.php" class="adm-nav-subitem <?php echo $current_subnav === 'environment' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="2" width="20" height="8" rx="2"></rect><rect x="2" y="14" width="20" height="8" rx="2"></rect><line x1="6" y1="6" x2="6.01" y2="6"></line></svg>
                                <span>Environment</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/database.php" class="adm-nav-subitem <?php echo $current_subnav === 'database' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
                                <span>DB Tools</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/migrations.php" class="adm-nav-subitem <?php echo $current_subnav === 'migrations' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
                                <span>Migrations</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/cache.php" class="adm-nav-subitem <?php echo $current_subnav === 'cache' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                                <span>Cache</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/storage.php" class="adm-nav-subitem <?php echo $current_subnav === 'storage' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                <span>Storage</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/logs.php" class="adm-nav-subitem <?php echo $current_subnav === 'logs' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                <span>System Logs</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/cron.php" class="adm-nav-subitem <?php echo $current_subnav === 'cron' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Cron Jobs</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/maintenance.php" class="adm-nav-subitem <?php echo $current_subnav === 'maintenance' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
                                <span>Maintenance</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/feature-flags.php" class="adm-nav-subitem <?php echo $current_subnav === 'feature-flags' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line><line x1="10" y1="3" x2="8" y2="21"></line><line x1="16" y1="3" x2="14" y2="21"></line></svg>
                                <span>Feature Flags</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/system/backups.php" class="adm-nav-subitem <?php echo $current_subnav === 'backups' ? 'active' : ''; ?>">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>
                                <span>DB Backups</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <!-- ── DEVELOPER TOOLS (Section 37) ── -->
                <li class="adm-nav-has-sub <?php echo $current_nav === 'developer' ? 'open' : ''; ?>">
                    <a href="/admin/developer/" class="adm-nav-item <?php echo $current_nav === 'developer' ? 'active' : ''; ?>" id="navItem-developer" data-title="Developer Tools">
                        <svg class="adm-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="16 18 22 12 16 6"></polyline>
                            <polyline points="8 6 2 12 8 18"></polyline>
                        </svg>
                        <span class="adm-nav-label">Developer Tools</span>
                        <span class="adm-nav-arrow-wrap" onclick="event.preventDefault(); event.stopPropagation(); toggleSidebarSubmenu(this);" title="Toggle submenu">
                            <svg class="adm-nav-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </span>
                    </a>
                    <ul class="adm-nav-submenu <?php echo $current_nav === 'developer' ? 'open' : ''; ?>" id="admSubmenu-developer">
                        <li>
                            <a href="/admin/developer/" class="adm-nav-subitem <?php echo ($current_nav === 'developer' && empty($current_subnav)) ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>
                                <span>Developer Console</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/api-registry.php" class="adm-nav-subitem <?php echo $current_subnav === 'registry' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
                                <span>API Registry</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/api-health.php" class="adm-nav-subitem <?php echo $current_subnav === 'health' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                <span>API Health &amp; Latency</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/webhooks.php" class="adm-nav-subitem <?php echo $current_subnav === 'webhooks' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path></svg>
                                <span>Webhook Events</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/queue.php" class="adm-nav-subitem <?php echo $current_subnav === 'queue' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line></svg>
                                <span>Queue / Jobs</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/routes.php" class="adm-nav-subitem <?php echo $current_subnav === 'routes' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Route Map &amp; Audit</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/migrations.php" class="adm-nav-subitem <?php echo $current_subnav === 'migrations' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
                                <span>Migration Status</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/developer/diagnostics.php" class="adm-nav-subitem <?php echo $current_subnav === 'diagnostics' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
                                <span>System Diagnostics</span>
                            </a>
                        </li>
                        <li>
                            <a href="/admin/components/" class="adm-nav-subitem <?php echo $current_subnav === 'components' ? 'active' : ''; ?>">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                                <span>UI Component Library</span>
                            </a>
                        </li>
                    </ul>
                </li>
                <li>
                    <a href="javascript:void(0);" class="adm-nav-item adm-nav-logout-link" id="navItem-logout" onclick="window.dtAdminLogout(event);" data-title="Sign Out / Logout">
                        <svg class="adm-nav-icon adm-logout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                            <polyline points="16 17 21 12 16 7"></polyline>
                            <line x1="21" y1="12" x2="9" y2="12"></line>
                        </svg>
                        <span class="adm-nav-label">Sign Out</span>
                        <span class="adm-nav-badge crimson">EXIT</span>
                    </a>
                </li>
            </ul>
        </div>
    </div>

    <!-- ══ SIDEBAR FOOTER: ADMIN IDENTITY & LOGOUT BUTTON ══ -->
    <?php
        $sbAdminUser = (isset($_SESSION['admin_user']) && is_array($_SESSION['admin_user'])) ? $_SESSION['admin_user'] : [];
        $sbAdminName = trim((string)($sbAdminUser['name'] ?? '')) ?: 'DT Brand Admin';
        $sbAdminRole = ucwords(str_replace('_', ' ', trim((string)($sbAdminUser['role'] ?? 'super_admin'))));
    ?>
    <div class="adm-sidebar-footer" id="admSidebarFooter">
        <div class="adm-side-user-card" onclick="if(typeof switchAdmTab==='function'){ switchAdmTab('settings'); } else { window.location.href='/admin/settings/'; }" title="Admin Account Settings">
            <img src="/assets/images/profile.png" onerror="this.src='/assets/images/product1.png';" alt="<?= htmlspecialchars($sbAdminName) ?>" class="adm-side-user-avatar">
            <div class="adm-side-user-details">
                <div class="adm-side-user-name" id="admSbAdminName"><?= htmlspecialchars($sbAdminName) ?></div>
                <div class="adm-side-user-role" id="admSbAdminRole"><?= htmlspecialchars($sbAdminRole) ?></div>
            </div>
        </div>
        <button type="button" class="adm-sidebar-logout-btn" id="admSidebarLogoutBtn" onclick="event.stopPropagation(); window.dtAdminLogout(event);" title="Sign Out of Admin Console" aria-label="Sign Out">
            <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2.2" fill="none">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            <span class="adm-sidebar-logout-text">Sign Out</span>
        </button>
    </div>
</aside>

<!-- ══ Mobile Sidebar & Submenu Self-Executing Controller ══ -->
<script>
(function() {
    'use strict';

    // Mobile Sidebar Drawer Toggle (Always Full 285px Mode)
    window.toggleAdmMobileSidebar = function(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        const sidebar = document.getElementById('admSidebar') || document.querySelector('.adm-sidebar');
        const backdrop = document.getElementById('admSidebarBackdrop');
        if (sidebar) {
            sidebar.classList.remove('collapsed'); // Never allow collapsed on mobile
            const isOpen = sidebar.classList.toggle('mobile-open');
            if (backdrop) {
                backdrop.style.display = isOpen ? 'block' : 'none';
            }
            if (isOpen) {
                document.body.classList.add('adm-mobile-sidebar-active');
            } else {
                document.body.classList.remove('adm-mobile-sidebar-active');
            }
        }
    };

    window.closeAdmMobileSidebar = function(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        const sidebar = document.getElementById('admSidebar') || document.querySelector('.adm-sidebar');
        const backdrop = document.getElementById('admSidebarBackdrop');
        if (sidebar) sidebar.classList.remove('mobile-open');
        if (backdrop) backdrop.style.display = 'none';
        document.body.classList.remove('adm-mobile-sidebar-active');
    };

    // Desktop Collapse Toggle Function
    window.toggleSidebarCollapsed = function() {
        const sidebar = document.getElementById('admSidebar') || document.querySelector('.adm-sidebar');
        if (!sidebar) return;

        if (window.innerWidth <= 1024) {
            window.closeAdmMobileSidebar();
            return;
        }

        const willCollapse = !sidebar.classList.contains('collapsed');
        if (willCollapse) {
            sidebar.classList.add('collapsed');
            // Auto-close any open submenus when closing the sidebar!
            document.querySelectorAll('.adm-nav-has-sub.open').forEach(function(li) {
                li.classList.remove('open');
                const sub = li.querySelector('.adm-nav-submenu');
                if (sub) sub.classList.remove('open');
            });
            try { localStorage.setItem('dt_adm_sidebar_collapsed', '1'); } catch(err) {}
        } else {
            sidebar.classList.remove('collapsed');
            try { localStorage.setItem('dt_adm_sidebar_collapsed', '0'); } catch(err) {}
        }
    };

    // Submenu Toggle with Auto-Expand on Closed Sidebar
    window.toggleSidebarSubmenu = function(item) {
        const sidebar = document.getElementById('admSidebar') || document.querySelector('.adm-sidebar');

        // If sidebar is currently collapsed on desktop, AUTO-EXPAND it when opening any submenu!
        if (sidebar && sidebar.classList.contains('collapsed')) {
            sidebar.classList.remove('collapsed');
            try { localStorage.setItem('dt_adm_sidebar_collapsed', '0'); } catch(err) {}
        }

        const parent = item.closest('.adm-nav-has-sub');
        if (parent) {
            const isOpen = parent.classList.contains('open');
            if (isOpen) {
                parent.classList.remove('open');
                const sub = parent.querySelector('.adm-nav-submenu');
                if (sub) sub.classList.remove('open');
            } else {
                // Auto-close any other open submenus first (Smart Luxury Accordion)
                document.querySelectorAll('.adm-nav-has-sub').forEach(function(li) {
                    if (li !== parent) {
                        li.classList.remove('open');
                        const otherSub = li.querySelector('.adm-nav-submenu');
                        if (otherSub) otherSub.classList.remove('open');
                    }
                });
                parent.classList.add('open');
                const sub = parent.querySelector('.adm-nav-submenu');
                if (sub) sub.classList.add('open');
            }
        }
    };

    // Global fallback compatibility alias for legacy/cached callers
    window.admToggleSub = function(item, subId) {
        if (subId) {
            const sub = document.getElementById(subId);
            if (sub) {
                const parent = sub.closest('.adm-nav-has-sub');
                if (parent) {
                    window.toggleSidebarSubmenu(parent);
                    return;
                }
            }
        }
        if (item) {
            window.toggleSidebarSubmenu(item);
        }
    };

    function initAdmSidebar() {
        const sidebar = document.getElementById('admSidebar') || document.querySelector('.adm-sidebar');
        const backdrop = document.getElementById('admSidebarBackdrop');
        const toggleBtn = document.getElementById('admSidebarToggleBtn');
        const sealMini = document.querySelector('.adm-brand-seal-mini');

        // On screen size check: On mobile (<= 1024px), strictly remove collapsed
        function checkResponsiveSidebar() {
            if (window.innerWidth <= 1024) {
                if (sidebar) sidebar.classList.remove('collapsed');
            } else {
                if (sidebar && localStorage.getItem('dt_adm_sidebar_collapsed') === '1') {
                    sidebar.classList.add('collapsed');
                }
            }
        }

        checkResponsiveSidebar();
        window.addEventListener('resize', checkResponsiveSidebar);

        // Bind Submenu Row Click for Mobile & Tablet
        document.querySelectorAll('.adm-nav-has-sub > a').forEach(function(link) {
            link.addEventListener('click', function(e) {
                if (window.innerWidth <= 1024 || e.target.closest('.adm-nav-arrow-wrap') || (sidebar && sidebar.classList.contains('collapsed'))) {
                    e.preventDefault();
                    window.toggleSidebarSubmenu(this);
                }
            });
        });

        // Close mobile drawer when pressing ESC key
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && window.innerWidth <= 1024) {
                window.closeAdmMobileSidebar();
            }
        });

        if (backdrop) {
            backdrop.onclick = function(e) {
                window.closeAdmMobileSidebar(e);
            };
        }

        if (toggleBtn && sidebar) {
            toggleBtn.onclick = function(e) {
                e.preventDefault();
                e.stopPropagation();
                window.toggleSidebarCollapsed();
            };
        }

        if (sealMini && sidebar) {
            sealMini.onclick = function(e) {
                e.preventDefault();
                e.stopPropagation();
                sidebar.classList.remove('collapsed');
                try { localStorage.setItem('dt_adm_sidebar_collapsed', '0'); } catch(err) {}
            };
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAdmSidebar);
    } else {
        initAdmSidebar();
    }
})();
</script>
