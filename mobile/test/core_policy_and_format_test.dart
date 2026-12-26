import 'package:dt_brand_mobile/core/network/api_response.dart';
import 'package:dt_brand_mobile/core/security/role_policy.dart';
import 'package:dt_brand_mobile/core/utils/formatters.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('UserRole & RolePolicy invariants', () {
    test('parses canonical roles accurately', () {
      expect(UserRole.parse('wholesaler'), UserRole.wholesale);
      expect(UserRole.parse('wholesale'), UserRole.wholesale);
      expect(UserRole.parse('retailer'), UserRole.retailer);
      expect(UserRole.parse('reseller'), UserRole.reseller);
      expect(UserRole.parse('retail'), UserRole.customer);
      expect(UserRole.parse('super_admin'), UserRole.admin);
      expect(UserRole.parse(''), UserRole.guest);
      expect(UserRole.parse('customer', isAdmin: true), UserRole.admin);
    });

    test('full set is strictly restricted to retailer, wholesale, and admin', () {
      expect(UserRole.guest.canViewFullSet, isFalse);
      expect(UserRole.customer.canViewFullSet, isFalse);
      expect(UserRole.reseller.canViewFullSet, isFalse);
      expect(UserRole.retailer.canViewFullSet, isTrue);
      expect(UserRole.wholesale.canViewFullSet, isTrue);
      expect(UserRole.admin.canViewFullSet, isTrue);
    });

    test('pending B2B accounts are not approved for channel pricing', () {
      expect(RolePolicy.isApprovedForChannel(UserRole.customer, 'active'), isTrue);
      expect(RolePolicy.isApprovedForChannel(UserRole.wholesale, 'pending'), isFalse);
      expect(RolePolicy.isApprovedForChannel(UserRole.wholesale, 'active'), isTrue);
      expect(RolePolicy.isApprovedForChannel(UserRole.reseller, 'pending'), isFalse);
    });

    test('validates wholesale MCQ multiples strictly', () {
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.wholesale,
          quantity: 4,
          moqSingle: 1,
          wholesalerMcq: 6,
          isFullSet: true,
          availableStock: 100,
        ),
        isNotNull,
      );
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.wholesale,
          quantity: 9,
          moqSingle: 1,
          wholesalerMcq: 6,
          isFullSet: true,
          availableStock: 100,
        ),
        isNotNull,
      );
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.wholesale,
          quantity: 12,
          moqSingle: 1,
          wholesalerMcq: 6,
          isFullSet: true,
          availableStock: 100,
        ),
        isNull,
      );
    });

    test('blocks guest and customer from full set orders', () {
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.guest,
          quantity: 6,
          moqSingle: 1,
          wholesalerMcq: 6,
          isFullSet: true,
          availableStock: 100,
        ),
        contains('Full set'),
      );
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.customer,
          quantity: 1,
          moqSingle: 1,
          wholesalerMcq: 1,
          isFullSet: true,
          availableStock: 10,
        ),
        contains('Full set'),
      );
    });

    test('prevents ordering beyond available stock', () {
      expect(
        RolePolicy.validateQuantity(
          role: UserRole.customer,
          quantity: 5,
          moqSingle: 1,
          wholesalerMcq: 1,
          isFullSet: false,
          availableStock: 3,
        ),
        contains('3 units'),
      );
    });
  });

  group('DtFormatters', () {
    test('formats INR currency properly', () {
      expect(DtFormatters.inr(1999), '₹1,999');
      expect(DtFormatters.inr(125000), '₹1,25,000');
      expect(DtFormatters.inr(1999.5, decimals: true), '₹1,999.50');
    });

    test('computes discount percentage', () {
      expect(DtFormatters.discountPercent(2000, 1500), '25% OFF');
      expect(DtFormatters.discountPercent(1000, 1000), '');
      expect(DtFormatters.discountPercent(0, 500), '');
    });

    test('validates Indian phones, pincodes, and GSTIN', () {
      expect(DtFormatters.isValidIndianPhone('9876543210'), isTrue);
      expect(DtFormatters.isValidIndianPhone('12345'), isFalse);
      expect(DtFormatters.isValidPincode('395002'), isTrue);
      expect(DtFormatters.isValidPincode('39500'), isFalse);
      expect(DtFormatters.isValidGstin(''), isTrue);
      expect(DtFormatters.isValidGstin('24AAACV1234F1Z5'), isTrue);
      expect(DtFormatters.isValidGstin('INVALID'), isFalse);
    });

    test('redacts sensitive tokens and passwords from logs', () {
      const sample = 'Bearer eyJhbGciOiJIUzI1NiJ9.abc password="secretValue"';
      final redacted = DtFormatters.redactSensitive(sample);
      expect(redacted, isNot(contains('eyJhbGciOiJIUzI1NiJ9')));
      expect(redacted, isNot(contains('secretValue')));
      expect(redacted, contains('[REDACTED]'));
    });
  });

  group('ApiResponse envelope normalization', () {
    test('handles Worker/PHP success boolean envelope', () {
      final res = ApiResponse.fromDynamic({'success': true, 'message': 'OK', 'items': [{'id': 1}]});
      expect(res.success, isTrue);
      expect(res.displayMessage, 'OK');
      expect(res.listAt('items').length, 1);
    });

    test('handles status string envelope', () {
      final res = ApiResponse.fromDynamic({'status': 'error', 'message': 'Unauthorized'}, statusCode: 401);
      expect(res.success, isFalse);
      expect(res.displayMessage, 'Unauthorized');
    });
  });
}
