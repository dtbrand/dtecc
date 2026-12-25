/// Canonical user role and commerce policy rules mirroring server invariants.
/// Client checks are for UX only; server remains authoritative for prices/roles.
enum UserRole {
  guest,
  customer,
  reseller,
  retailer,
  wholesale,
  admin;

  static UserRole parse(String? raw, {bool isAdmin = false}) {
    if (isAdmin) return UserRole.admin;
    return switch ((raw ?? '').trim().toLowerCase()) {
      'wholesale' || 'wholesaler' => UserRole.wholesale,
      'retailer' => UserRole.retailer,
      'reseller' => UserRole.reseller,
      'admin' || 'super_admin' || 'staff' || 'manager' => UserRole.admin,
      'customer' || 'retail' || 'user' => UserRole.customer,
      _ => UserRole.guest,
    };
  }

  String get apiValue => switch (this) {
        UserRole.guest => 'guest',
        UserRole.customer => 'customer',
        UserRole.reseller => 'reseller',
        UserRole.retailer => 'retailer',
        UserRole.wholesale => 'wholesale',
        UserRole.admin => 'admin',
      };

  String get label => switch (this) {
        UserRole.guest => 'Guest',
        UserRole.customer => 'Customer',
        UserRole.reseller => 'Reseller',
        UserRole.retailer => 'Retailer',
        UserRole.wholesale => 'Wholesale',
        UserRole.admin => 'Admin',
      };

  bool get isB2b =>
      this == UserRole.reseller ||
      this == UserRole.retailer ||
      this == UserRole.wholesale;

  bool get canViewFullSet =>
      this == UserRole.retailer ||
      this == UserRole.wholesale ||
      this == UserRole.admin;

  bool get usesQuantityMatrix => this == UserRole.wholesale;

  bool get canAccessResellerPortal =>
      this == UserRole.reseller || this == UserRole.admin;

  bool get canAccessRetailerPortal =>
      this == UserRole.retailer || this == UserRole.admin;

  bool get canAccessWholesalePortal =>
      this == UserRole.wholesale || this == UserRole.admin;

  bool get canAccessAdminControls => this == UserRole.admin;
}

class RolePolicy {
  RolePolicy._();

  /// Returns whether a user with [role] and [status] may access B2B pricing.
  static bool isApprovedForChannel(UserRole role, String? status) {
    if (role == UserRole.guest || role == UserRole.customer) return true;
    return (status ?? '').trim().toLowerCase() == 'active';
  }

  /// Validates requested quantity against MOQ/MCQ invariant for UX feedback.
  /// Returns null when valid, or a clear user-facing error message.
  static String? validateQuantity({
    required UserRole role,
    required int quantity,
    required int moqSingle,
    required int wholesalerMcq,
    required bool isFullSet,
    required int availableStock,
  }) {
    if (quantity <= 0) {
      return 'Quantity must be at least 1.';
    }
    if (isFullSet && !role.canViewFullSet) {
      return 'Full set lots are available only to approved Retailer and Wholesale accounts.';
    }
    if (availableStock > 0 && quantity > availableStock) {
      return 'Only $availableStock units currently available in stock.';
    }
    if (role == UserRole.wholesale) {
      final mcq = wholesalerMcq > 0 ? wholesalerMcq : 1;
      if (quantity < mcq) {
        return 'Wholesale minimum order quantity (MCQ) is $mcq pcs.';
      }
      if (quantity % mcq != 0) {
        return 'Quantity must be an exact multiple of $mcq pcs.';
      }
      return null;
    }
    final min = moqSingle > 0 ? moqSingle : 1;
    if (quantity < min) {
      return 'Minimum order quantity is $min pcs.';
    }
    return null;
  }
}
