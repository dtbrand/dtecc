/// Exact API endpoint paths verified against dtecc/cloudflare/lib/api-handlers.js,
/// dtecc/cloudflare/lib/phase2-handlers.js, and dtecc/api/*.php.
class ApiEndpoints {
  ApiEndpoints._();

  // Health & public config
  static const String health = '/api/health.php';
  static const String content = '/api/content.php';
  static const String customizer = '/api/customizer.php';
  static const String mobileConfig = '/api/mobile_config.php';

  // Auth & account
  static const String auth = '/api/auth.php';
  static const String mobileAuth = '/api/mobile_auth.php';

  // Catalogue & search
  static const String products = '/api/products.php';
  static const String categories = '/api/categories.php';
  static const String brands = '/api/brands.php';
  static const String search = '/api/search.php';
  static const String imageSearch = '/api/image_search.php';
  static const String pricing = '/api/pricing.php';
  static const String reviews = '/api/reviews.php';
  static const String stockAlerts = '/api/stock_alerts.php';
  static const String downloadMedia = '/api/download_product_media.php';

  // Commerce
  static const String cart = '/api/cart.php';
  static const String wishlist = '/api/wishlist.php';
  static const String coupons = '/api/coupons.php';
  static const String orders = '/api/orders.php';
  static const String payments = '/api/payments.php';
  static const String paymentConfig = '/api/payment/config.php';
  static const String paymentCreateOrder = '/api/payment/create_order.php';
  static const String paymentVerify = '/api/payment/verify.php';
  static const String upiStatus = '/api/payments/upi_status.php';
  static const String shipping = '/api/shipping.php';

  // B2B Portals
  static const String reseller = '/api/reseller.php';
  static const String retailer = '/api/retailer.php';
  static const String wholesale = '/api/wholesale.php';

  // Support, AI, WhatsApp
  static const String ai = '/api/ai.php';
  static const String whatsapp = '/api/whatsapp.php';
  static const String support = '/api/support.php';

  // Mobile extensions & notifications
  static const String mobileDevices = '/api/mobile_devices.php';
  static const String userNotifications = '/api/user_notifications.php';
  static const String notifications = '/api/notifications.php';
  static const String settings = '/api/settings.php';
}
