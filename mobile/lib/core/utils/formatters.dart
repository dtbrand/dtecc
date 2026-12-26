import 'package:intl/intl.dart';

/// Shared INR currency, date, phone, and SKU formatting utilities.
class DtFormatters {
  DtFormatters._();

  static final NumberFormat _inr = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 0,
  );

  static final NumberFormat _inrDecimal = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 2,
  );

  static String inr(num value, {bool decimals = false}) {
    if (!value.isFinite) return '₹0';
    return decimals ? _inrDecimal.format(value) : _inr.format(value.round());
  }

  static String discountPercent(num mrp, num price) {
    if (mrp <= 0 || price <= 0 || price >= mrp) return '';
    final pct = (((mrp - price) / mrp) * 100).round();
    return pct > 0 ? '$pct% OFF' : '';
  }

  static String dateShort(String? iso) {
    if (iso == null || iso.trim().isEmpty) return '-';
    final parsed = DateTime.tryParse(iso.replaceFirst(' ', 'T'));
    if (parsed == null) return iso;
    return DateFormat('dd MMM yyyy').format(parsed.toLocal());
  }

  static String dateTime(String? iso) {
    if (iso == null || iso.trim().isEmpty) return '-';
    final parsed = DateTime.tryParse(iso.replaceFirst(' ', 'T'));
    if (parsed == null) return iso;
    return DateFormat('dd MMM yyyy, hh:mm a').format(parsed.toLocal());
  }

  static String sanitizePhone(String input) {
    return input.replaceAll(RegExp(r'[^\d]'), '');
  }

  static bool isValidIndianPhone(String input) {
    final digits = sanitizePhone(input);
    return RegExp(r'^[6-9]\d{9}$').hasMatch(digits) ||
        RegExp(r'^91[6-9]\d{9}$').hasMatch(digits);
  }

  static bool isValidPincode(String input) {
    return RegExp(r'^\d{6}$').hasMatch(input.trim());
  }

  static bool isValidGstin(String input) {
    final v = input.trim().toUpperCase();
    return v.isEmpty ||
        RegExp(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
            .hasMatch(v);
  }

  static String redactSensitive(String input) {
    return input
        .replaceAll(RegExp(r'(Bearer\s+)[A-Za-z0-9\-._~+/]+=*'), r'$1[REDACTED]')
        .replaceAll(
          RegExp(r'("?(?:password|token|secret|csrf_token|cookie)"?\s*[:=]\s*"?)[^"&,\s}]+',
              caseSensitive: false),
          r'$1[REDACTED]',
        );
  }
}
