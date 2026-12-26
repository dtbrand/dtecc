import '../../core/security/role_policy.dart';

class AppUser {
  const AppUser({
    required this.id,
    required this.name,
    required this.phone,
    required this.email,
    required this.role,
    required this.status,
    this.companyName,
    this.gstNumber,
    this.city,
    this.state,
    this.isAdmin = false,
    this.avatarUrl,
  });

  final int id;
  final String name;
  final String phone;
  final String email;
  final UserRole role;
  final String status;
  final String? companyName;
  final String? gstNumber;
  final String? city;
  final String? state;
  final bool isAdmin;
  final String? avatarUrl;

  factory AppUser.fromJson(Map<String, dynamic> json) {
    final roleRaw =
        json['role'] ?? json['type'] ?? json['customer_type'] ?? 'customer';
    final isAdmin = json['is_admin'] == true ||
        json['is_admin'] == 1 ||
        ['admin', 'super_admin', 'manager', 'staff']
            .contains(roleRaw.toString().toLowerCase());
    return AppUser(
      id: _toInt(json['id'] ?? json['user_id'] ?? json['customer_id']),
      name: (json['name'] ?? json['full_name'] ?? '').toString(),
      phone: (json['phone'] ?? json['mobile'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      role: UserRole.parse(roleRaw.toString(), isAdmin: isAdmin),
      status: (json['status'] ?? 'active').toString().toLowerCase(),
      companyName: _optStr(json['company_name'] ?? json['business_name']),
      gstNumber: _optStr(json['gst_number'] ?? json['gstin']),
      city: _optStr(json['city']),
      state: _optStr(json['state']),
      isAdmin: isAdmin,
      avatarUrl: _optStr(json['avatar_url'] ?? json['avatar']),
    );
  }

  bool get isPendingApproval => status == 'pending';
  bool get isApproved => status == 'active';

  static int _toInt(dynamic v) {
    if (v is int) return v;
    if (v is num) return v.toInt();
    return int.tryParse(v?.toString() ?? '') ?? 0;
  }

  static String? _optStr(dynamic v) {
    final s = v?.toString().trim() ?? '';
    return s.isEmpty ? null : s;
  }
}

class UserAddress {
  const UserAddress({
    required this.id,
    required this.fullName,
    required this.phone,
    required this.addressLine,
    required this.city,
    required this.state,
    required this.pincode,
    this.label = 'Home',
    this.isDefault = false,
  });

  final int id;
  final String fullName;
  final String phone;
  final String addressLine;
  final String city;
  final String state;
  final String pincode;
  final String label;
  final bool isDefault;

  factory UserAddress.fromJson(Map<String, dynamic> json) {
    return UserAddress(
      id: int.tryParse((json['id'] ?? '0').toString()) ?? 0,
      fullName: (json['full_name'] ?? json['name'] ?? json['recipient_name'] ?? '').toString(),
      phone: (json['phone'] ?? json['mobile'] ?? '').toString(),
      addressLine: (json['address_line1'] ?? json['address'] ?? json['street'] ?? '').toString(),
      city: (json['city'] ?? '').toString(),
      state: (json['state'] ?? '').toString(),
      pincode: (json['pincode'] ?? json['postal_code'] ?? '').toString(),
      label: (json['label'] ?? json['type'] ?? 'Home').toString(),
      isDefault: json['is_default'] == 1 ||
          json['is_default'] == true ||
          json['is_default_shipping'] == 1 ||
          json['is_default_shipping'] == true,
    );
  }

  Map<String, dynamic> toPayload() => {
        if (id > 0) 'id': id,
        'full_name': fullName,
        'phone': phone,
        'address': addressLine,
        'address_line1': addressLine,
        'city': city,
        'state': state,
        'pincode': pincode,
        'label': label,
        'is_default': isDefault ? 1 : 0,
      };
}

class PersonalLink {
  const PersonalLink({
    required this.slug,
    required this.url,
    required this.clicks,
    required this.signups,
    required this.orders,
    required this.revenue,
    this.isPrivate = false,
  });

  final String slug;
  final String url;
  final int clicks;
  final int signups;
  final int orders;
  final double revenue;
  final bool isPrivate;

  factory PersonalLink.fromJson(Map<String, dynamic> json) {
    return PersonalLink(
      slug: (json['slug'] ?? json['code'] ?? '').toString(),
      url: (json['url'] ?? json['share_url'] ?? '').toString(),
      clicks: int.tryParse((json['clicks_count'] ?? json['clicks'] ?? '0').toString()) ?? 0,
      signups: int.tryParse((json['signups_count'] ?? json['signups'] ?? '0').toString()) ?? 0,
      orders: int.tryParse((json['orders_count'] ?? json['orders'] ?? '0').toString()) ?? 0,
      revenue: double.tryParse((json['revenue_generated'] ?? json['revenue'] ?? '0').toString()) ?? 0,
      isPrivate: json['is_private'] == 1 || json['is_private'] == true,
    );
  }
}
