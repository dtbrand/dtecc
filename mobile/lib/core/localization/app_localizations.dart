import 'package:flutter/material.dart';

/// Complete English, Hindi, and Gujarati localization dictionary for DT Brand's.
class AppLocalizations {
  AppLocalizations(this.locale);

  final Locale locale;

  static const List<Locale> supportedLocales = [
    Locale('en'),
    Locale('hi'),
    Locale('gu'),
  ];

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        AppLocalizations(const Locale('en'));
  }

  static const Map<String, Map<String, String>> _strings = {
    'en': {
      'app_title': "DT Brand's",
      'app_subtitle': 'Jai Hanuman Tex • Surat Ethnic Hub',
      'nav_home': 'Home',
      'nav_shop': 'Shop',
      'nav_b2b': 'B2B',
      'nav_cart': 'Bag',
      'nav_account': 'Account',
      'search_hint': 'Search sarees, kurtis, lehengas, SKU...',
      'featured_collections': 'Featured Collections',
      'shop_by_category': 'Shop by Category',
      'trending_now': 'Trending Now',
      'new_arrivals': 'New Arrivals',
      'view_all': 'View All',
      'add_to_bag': 'Add to Bag',
      'buy_now': 'Buy Now',
      'out_of_stock': 'Out of Stock',
      'in_stock': 'In Stock',
      'low_stock': 'Low Stock',
      'single_piece': 'Single Piece',
      'full_set': 'Full Set Lot',
      'whatsapp_enquiry': 'WhatsApp Enquiry',
      'share_product': 'Share Catalogue',
      'compare': 'Compare',
      'wishlist': 'Wishlist',
      'my_orders': 'My Orders',
      'track_order': 'Track Order',
      'sign_in': 'Sign In',
      'register': 'Create Account',
      'logout': 'Sign Out',
      'checkout': 'Proceed to Checkout',
      'apply_coupon': 'Apply Coupon',
      'pincode_check': 'Check Delivery',
      'empty_cart': 'Your shopping bag is empty',
      'empty_wishlist': 'No saved designs yet',
      'offline_banner': 'You are offline — showing cached catalogue data',
      'retry': 'Retry',
      'language': 'Language',
      'biometric_lock': 'Biometric Quick Unlock',
      'ai_assistant': 'DT AI Assistant',
      'notifications': 'Notifications',
      'wholesale_portal': 'Wholesale Portal',
      'reseller_portal': 'Reseller Portal',
      'retailer_portal': 'Retailer Portal',
      'admin_controls': 'Admin Mobile Controls',
      'pending_approval': 'Pending KYC Approval',
      'save': 'Save Changes',
      'cancel': 'Cancel',
      'delete_account': 'Request Account Deletion',
      'subtotal': 'Subtotal',
      'shipping': 'Shipping',
      'discount': 'Discount',
      'gst': 'GST',
      'total': 'Total',
      'free': 'FREE',
    },
    'hi': {
      'app_title': "DT Brand's",
      'app_subtitle': 'जय हनुमान टेक्स • सूरत एथनिक हब',
      'nav_home': 'होम',
      'nav_shop': 'शॉप',
      'nav_b2b': 'B2B',
      'nav_cart': 'बैग',
      'nav_account': 'अकाउंट',
      'search_hint': 'साड़ी, कुर्ती, लहंगा, SKU खोजें...',
      'featured_collections': 'प्रमुख कलेक्शन',
      'shop_by_category': 'श्रेणी अनुसार खरीदें',
      'trending_now': 'ट्रेंडिंग कलेक्शन',
      'new_arrivals': 'नया कलेक्शन',
      'view_all': 'सभी देखें',
      'add_to_bag': 'बैग में जोड़ें',
      'buy_now': 'अभी खरीदें',
      'out_of_stock': 'स्टॉक समाप्त',
      'in_stock': 'उपलब्ध',
      'low_stock': 'कम स्टॉक',
      'single_piece': 'सिंगल पीस',
      'full_set': 'फुल सेट लॉट',
      'whatsapp_enquiry': 'व्हाट्सएप पूछताछ',
      'share_product': 'कैटलॉग शेयर करें',
      'compare': 'तुलना करें',
      'wishlist': 'पसंदीदा',
      'my_orders': 'मेरे ऑर्डर',
      'track_order': 'ऑर्डर ट्रैक करें',
      'sign_in': 'साइन इन',
      'register': 'नया खाता बनाएं',
      'logout': 'साइन आउट',
      'checkout': 'चेकआउट करें',
      'apply_coupon': 'कूपन लगाएं',
      'pincode_check': 'डिलीवरी जांचें',
      'empty_cart': 'आपका बैग खाली है',
      'empty_wishlist': 'कोई पसंदीदा डिज़ाइन नहीं',
      'offline_banner': 'आप ऑफ़लाइन हैं — सेव किया हुआ कैटलॉग दिख रहा है',
      'retry': 'पुनः प्रयास करें',
      'language': 'भाषा',
      'biometric_lock': 'बायोमेट्रिक लॉक',
      'ai_assistant': 'DT AI सहायक',
      'notifications': 'सूचनाएं',
      'wholesale_portal': 'होलसेल पोर्टल',
      'reseller_portal': 'रिसेलर पोर्टल',
      'retailer_portal': 'रिटेलर पोर्टल',
      'admin_controls': 'एडमिन मोबाइल कंट्रोल',
      'pending_approval': 'KYC स्वीकृति लंबित',
      'save': 'बदलाव सेव करें',
      'cancel': 'रद्द करें',
      'delete_account': 'खाता हटाने का अनुरोध',
      'subtotal': 'उप-योग',
      'shipping': 'शिपिंग',
      'discount': 'छूट',
      'gst': 'GST',
      'total': 'कुल',
      'free': 'मुफ़्त',
    },
    'gu': {
      'app_title': "DT Brand's",
      'app_subtitle': 'જય હનુમાન ટેક્સ • સુરત એથનિક હબ',
      'nav_home': 'હોમ',
      'nav_shop': 'શોપ',
      'nav_b2b': 'B2B',
      'nav_cart': 'બેગ',
      'nav_account': 'એકાઉન્ટ',
      'search_hint': 'સાડી, કુર્તી, લહેંગા, SKU શોધો...',
      'featured_collections': 'ખાસ કલેક્શન',
      'shop_by_category': 'કેટેગરી મુજબ ખરીદો',
      'trending_now': 'ટ્રેન્ડિંગ કલેક્શન',
      'new_arrivals': 'નવું કલેક્શન',
      'view_all': 'બધું જુઓ',
      'add_to_bag': 'બેગમાં ઉમેરો',
      'buy_now': 'હવે ખરીદો',
      'out_of_stock': 'સ્ટોક પૂરો',
      'in_stock': 'ઉપલબ્ધ',
      'low_stock': 'ઓછો સ્ટોક',
      'single_piece': 'સિંગલ પીસ',
      'full_set': 'ફુલ સેટ લોટ',
      'whatsapp_enquiry': 'વોટ્સએપ પૂછપરછ',
      'share_product': 'કેટલોગ શેર કરો',
      'compare': 'સરખાવો',
      'wishlist': 'પસંદગી',
      'my_orders': 'મારા ઓર્ડર',
      'track_order': 'ઓર્ડર ટ્રેક કરો',
      'sign_in': 'સાઇન ઇન',
      'register': 'નવું ખાતું બનાવો',
      'logout': 'સાઇન આઉટ',
      'checkout': 'ચેકઆઉટ કરો',
      'apply_coupon': 'કૂપન લગાવો',
      'pincode_check': 'ડિલિવરી તપાસો',
      'empty_cart': 'તમારી બેગ ખાલી છે',
      'empty_wishlist': 'હજી કોઈ પસંદગી નથી',
      'offline_banner': 'તમે ઓફલાઇન છો — સેવ કરેલ કેટલોગ દેખાય છે',
      'retry': 'ફરી પ્રયાસ કરો',
      'language': 'ભાષા',
      'biometric_lock': 'બાયોમેટ્રિક લોક',
      'ai_assistant': 'DT AI સહાયક',
      'notifications': 'સૂચનાઓ',
      'wholesale_portal': 'હોલસેલ પોર્ટલ',
      'reseller_portal': 'રીસેલર પોર્ટલ',
      'retailer_portal': 'રીટેલર પોર્ટલ',
      'admin_controls': 'એડમિન મોબાઇલ કંટ્રોલ',
      'pending_approval': 'KYC મંજૂરી બાકી',
      'save': 'ફેરફાર સેવ કરો',
      'cancel': 'રદ કરો',
      'delete_account': 'ખાતું ડિલીટ કરવાની વિનંતી',
      'subtotal': 'કુલ રકમ',
      'shipping': 'શિપિંગ',
      'discount': 'ડિસ્કાઉન્ટ',
      'gst': 'GST',
      'total': 'કુલ',
      'free': 'મફત',
    },
  };

  String tr(String key) {
    final code = locale.languageCode;
    return _strings[code]?[key] ?? _strings['en']?[key] ?? key;
  }

  static String languageLabel(String code) => switch (code) {
        'hi' => 'हिन्दी (Hindi)',
        'gu' => 'ગુજરાતી (Gujarati)',
        _ => 'English',
      };
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) =>
      ['en', 'hi', 'gu'].contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async =>
      AppLocalizations(locale);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}
