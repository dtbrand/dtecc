import '../../core/network/api_client.dart';
import '../../core/network/api_endpoints.dart';
import '../../domain/models/b2b.dart';
import '../../domain/models/order.dart';

class B2bRepository {
  B2bRepository({required this.client});

  final ApiClient client;

  String _endpointFor(String channel) => switch (channel) {
        'reseller' => ApiEndpoints.reseller,
        'retailer' => ApiEndpoints.retailer,
        _ => ApiEndpoints.wholesale,
      };

  Future<B2bDashboard> getDashboard(String channel) async {
    final res = await client.get(
      _endpointFor(channel),
      query: {'action': 'get_dashboard'},
    );
    return B2bDashboard.fromJson(res.raw);
  }

  Future<List<OrderRecord>> getChannelOrders(String channel) async {
    final res = await client.get(
      _endpointFor(channel),
      query: {'action': 'get_orders'},
    );
    final list = res.listAt('orders').isNotEmpty ? res.listAt('orders') : res.listAt('data');
    return list.map(OrderRecord.fromJson).toList();
  }

  Future<Map<String, dynamic>> getWallet(String channel) async {
    final res = await client.get(
      _endpointFor(channel),
      query: {'action': 'get_wallet'},
      throwOnError: false,
    );
    return res.raw;
  }

  Future<String> requestWalletTopup({
    required String channel,
    required double amount,
    required String reference,
  }) async {
    final res = await client.post(
      _endpointFor(channel),
      query: {'action': 'wallet_topup_request'},
      body: {
        'action': 'wallet_topup_request',
        'amount': amount,
        'utr_reference': reference.trim(),
        'reference': reference.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Wallet top-up request submitted.';
  }

  Future<String> requestWalletWithdraw({
    required String channel,
    required double amount,
    required String upiOrAccount,
  }) async {
    final res = await client.post(
      _endpointFor(channel),
      query: {'action': 'wallet_withdraw_request'},
      body: {
        'action': 'wallet_withdraw_request',
        'amount': amount,
        'upi_id': upiOrAccount.trim(),
        'account': upiOrAccount.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Withdrawal request submitted.';
  }

  Future<String> createTicket({
    required String channel,
    required String subject,
    required String message,
  }) async {
    final res = await client.post(
      _endpointFor(channel),
      query: {'action': 'create_ticket'},
      body: {
        'action': 'create_ticket',
        'subject': subject.trim(),
        'message': message.trim(),
      },
    );
    return res.displayMessage.isNotEmpty ? res.displayMessage : 'Support ticket created.';
  }

  Future<List<Map<String, dynamic>>> getTickets(String channel) async {
    final res = await client.get(
      _endpointFor(channel),
      query: {'action': 'get_tickets'},
      throwOnError: false,
    );
    return res.listAt('tickets');
  }

  // Reseller CRM
  Future<List<ResellerCustomer>> getCrmCustomers() async {
    final res = await client.get(
      ApiEndpoints.reseller,
      query: {'action': 'get_crm_customers'},
      throwOnError: false,
    );
    final list = res.listAt('customers').isNotEmpty ? res.listAt('customers') : res.listAt('crm_customers');
    return list.map(ResellerCustomer.fromJson).toList();
  }

  Future<void> saveCrmCustomer({
    int? id,
    required String name,
    required String phone,
    String city = '',
    String notes = '',
  }) async {
    await client.post(
      ApiEndpoints.reseller,
      query: {'action': 'save_crm_customer'},
      body: {
        'action': 'save_crm_customer',
        if (id != null && id > 0) 'id': id,
        'name': name.trim(),
        'phone': phone.trim(),
        'city': city.trim(),
        'notes': notes.trim(),
      },
    );
  }

  Future<void> deleteCrmCustomer(int id) async {
    await client.post(
      ApiEndpoints.reseller,
      query: {'action': 'delete_crm_customer'},
      body: {'action': 'delete_crm_customer', 'id': id},
    );
  }

  Future<Map<String, dynamic>> calculateMargin({
    required double basePrice,
    required double marginPercent,
    int qty = 1,
  }) async {
    final res = await client.post(
      ApiEndpoints.reseller,
      query: {'action': 'calculate_margin'},
      body: {
        'action': 'calculate_margin',
        'base_price': basePrice,
        'margin_percent': marginPercent,
        'quantity': qty,
      },
      throwOnError: false,
    );
    return res.raw;
  }

  // Wholesale RFQ
  Future<List<RfqQuote>> getRfqs() async {
    final res = await client.get(
      ApiEndpoints.wholesale,
      query: {'action': 'get_rfqs'},
      throwOnError: false,
    );
    final list = res.listAt('rfqs').isNotEmpty ? res.listAt('rfqs') : res.listAt('quotes');
    return list.map(RfqQuote.fromJson).toList();
  }

  Future<String> submitRfq({
    required String sku,
    required int quantity,
    required double targetPrice,
    String notes = '',
  }) async {
    final res = await client.post(
      ApiEndpoints.wholesale,
      query: {'action': 'submit_rfq'},
      body: {
        'action': 'submit_rfq',
        'sku': sku.trim(),
        'quantity': quantity,
        'target_price': targetPrice,
        'notes': notes.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Bulk quotation request submitted.';
  }

  // Retailer KYC
  Future<String> applyRetailerKyc({
    required String shopName,
    required String gstNumber,
    required String city,
  }) async {
    final res = await client.post(
      ApiEndpoints.retailer,
      query: {'action': 'apply_kyc'},
      body: {
        'action': 'apply_kyc',
        'company_name': shopName.trim(),
        'gst_number': gstNumber.trim().toUpperCase(),
        'city': city.trim(),
      },
    );
    return res.displayMessage.isNotEmpty
        ? res.displayMessage
        : 'Retailer KYC submitted for verification.';
  }
}
