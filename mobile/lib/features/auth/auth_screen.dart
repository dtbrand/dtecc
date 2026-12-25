import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/utils/formatters.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/dt_tokens.dart';

class AuthScreen extends ConsumerStatefulWidget {
  const AuthScreen({super.key, this.initialTab = 'login', this.initialRole = 'customer'});

  final String initialTab;
  final String initialRole;

  @override
  ConsumerState<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends ConsumerState<AuthScreen> {
  String _tab = 'login'; // login | otp | register | forgot | reset | admin
  String _regRole = 'customer';
  bool _busy = false;
  bool _otpSent = false;
  String? _statusMsg;
  bool _statusIsError = false;

  final _identityCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _companyCtrl = TextEditingController();
  final _gstCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _tab = widget.initialTab;
    _regRole = widget.initialRole;
  }

  @override
  void dispose() {
    _identityCtrl.dispose();
    _passwordCtrl.dispose();
    _otpCtrl.dispose();
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _companyCtrl.dispose();
    _gstCtrl.dispose();
    _cityCtrl.dispose();
    super.dispose();
  }

  void _msg(String text, {bool error = false}) {
    if (!mounted) return;
    setState(() {
      _statusMsg = text;
      _statusIsError = error;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text("DT Brand's Account")),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(18),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: DtColors.obsidianGoldGradient,
                borderRadius: BorderRadius.circular(DtRadius.lg),
                border: Border.all(color: DtColors.goldPrimary),
              ),
              child: Row(
                children: [
                  Image.asset('assets/images/icon-192.png', width: 52, height: 52),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text("DT Brand's & Jai Hanuman Tex",
                            style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800)),
                        Text('Direct Surat Ethnic Retail & B2B Commerce',
                            style: TextStyle(color: DtColors.goldLight, fontSize: 11.5)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                DtPalePillButton(label: 'Sign In', selected: _tab == 'login', onPressed: () => setState(() { _tab = 'login'; _statusMsg = null; })),
                DtPalePillButton(label: 'OTP Login', selected: _tab == 'otp', onPressed: () => setState(() { _tab = 'otp'; _statusMsg = null; })),
                DtPalePillButton(label: 'Register', selected: _tab == 'register', onPressed: () => setState(() { _tab = 'register'; _statusMsg = null; })),
                DtPalePillButton(label: 'Forgot', selected: _tab == 'forgot' || _tab == 'reset', onPressed: () => setState(() { _tab = 'forgot'; _statusMsg = null; })),
                DtPalePillButton(label: 'Staff', selected: _tab == 'admin', onPressed: () => setState(() { _tab = 'admin'; _statusMsg = null; })),
              ],
            ),
            const SizedBox(height: 16),
            if (_statusMsg != null)
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: _statusIsError ? DtColors.dangerLight : DtColors.successLight,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: _statusIsError ? DtColors.danger : DtColors.success),
                ),
                child: Text(
                  _statusMsg!,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: _statusIsError ? DtColors.danger : DtColors.success,
                  ),
                ),
              ),
            if (_tab == 'login' || _tab == 'admin') _buildLoginForm(asAdmin: _tab == 'admin'),
            if (_tab == 'otp') _buildOtpForm(),
            if (_tab == 'register') _buildRegisterForm(),
            if (_tab == 'forgot') _buildForgotForm(),
            if (_tab == 'reset') _buildResetForm(),
          ],
        ),
      ),
    );
  }

  Widget _buildLoginForm({required bool asAdmin}) {
    return Column(
      children: [
        TextField(
          controller: _identityCtrl,
          keyboardType: asAdmin ? TextInputType.emailAddress : TextInputType.text,
          decoration: InputDecoration(
            labelText: asAdmin ? 'Admin Email' : 'Mobile Number or Email',
            prefixIcon: const Icon(Icons.person_outline_rounded),
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _passwordCtrl,
          obscureText: true,
          decoration: const InputDecoration(
            labelText: 'Password',
            prefixIcon: Icon(Icons.lock_outline_rounded),
          ),
        ),
        const SizedBox(height: 18),
        DtGoldButton(
          label: asAdmin ? 'Staff Sign In' : 'Sign In',
          isLoading: _busy,
          onPressed: () async {
            if (_identityCtrl.text.trim().isEmpty || _passwordCtrl.text.isEmpty) {
              _msg('Enter your credentials.', error: true);
              return;
            }
            setState(() => _busy = true);
            try {
              final res = await ref.read(authProvider.notifier).login(
                    _identityCtrl.text.trim(),
                    _passwordCtrl.text,
                    asAdmin: asAdmin,
                  );
              if (res.success && res.user != null) {
                if (!mounted) return;
                context.go('/account');
              } else {
                _msg(
                  res.pendingApproval
                      ? 'Your B2B account is pending KYC approval.'
                      : (res.message.isNotEmpty ? res.message : 'Invalid credentials.'),
                  error: true,
                );
              }
            } catch (e) {
              _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
            } finally {
              if (mounted) setState(() => _busy = false);
            }
          },
        ),
      ],
    );
  }

  Widget _buildOtpForm() {
    return Column(
      children: [
        TextField(
          controller: _identityCtrl,
          keyboardType: TextInputType.text,
          decoration: const InputDecoration(
            labelText: 'Registered Phone or Email',
            prefixIcon: Icon(Icons.sms_outlined),
          ),
        ),
        const SizedBox(height: 12),
        if (!_otpSent)
          DtGoldButton(
            label: 'Send OTP via WhatsApp',
            icon: Icons.send_rounded,
            isLoading: _busy,
            onPressed: () async {
              if (_identityCtrl.text.trim().isEmpty) {
                _msg('Enter your mobile number or email.', error: true);
                return;
              }
              setState(() => _busy = true);
              try {
                final msg = await ref.read(authRepositoryProvider).sendOtp(target: _identityCtrl.text);
                setState(() => _otpSent = true);
                _msg(msg);
              } catch (e) {
                _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
              } finally {
                if (mounted) setState(() => _busy = false);
              }
            },
          )
        else ...[
          TextField(
            controller: _otpCtrl,
            keyboardType: TextInputType.number,
            maxLength: 6,
            decoration: const InputDecoration(
              labelText: '6-digit OTP Code',
              counterText: '',
              prefixIcon: Icon(Icons.pin_outlined),
            ),
          ),
          const SizedBox(height: 14),
          DtGoldButton(
            label: 'Verify OTP & Sign In',
            isLoading: _busy,
            onPressed: () async {
              if (_otpCtrl.text.trim().length < 4) {
                _msg('Enter the OTP sent to you.', error: true);
                return;
              }
              setState(() => _busy = true);
              try {
                final res = await ref.read(authRepositoryProvider).verifyOtp(
                      target: _identityCtrl.text,
                      otp: _otpCtrl.text,
                    );
                if (res.success && res.user != null) {
                  ref.read(authProvider.notifier).setUser(res.user!);
                  if (!mounted) return;
                  context.go('/account');
                } else {
                  _msg(res.message.isNotEmpty ? res.message : 'Invalid or expired OTP.', error: true);
                }
              } catch (e) {
                _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
              } finally {
                if (mounted) setState(() => _busy = false);
              }
            },
          ),
          TextButton(
            onPressed: () => setState(() => _otpSent = false),
            child: const Text('Change number / Resend OTP'),
          ),
        ],
      ],
    );
  }

  Widget _buildRegisterForm() {
    final roles = [
      ('customer', 'Customer'),
      ('reseller', 'Reseller'),
      ('retailer', 'Retailer'),
      ('wholesale', 'Wholesale'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Choose Account Type', style: TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: roles
              .map((r) => ChoiceChip(
                    label: Text(r.$2),
                    selected: _regRole == r.$1,
                    selectedColor: DtColors.goldPale,
                    onSelected: (_) => setState(() => _regRole = r.$1),
                  ))
              .toList(),
        ),
        if (_regRole != 'customer') ...[
          const SizedBox(height: 6),
          const Text(
            'Note: B2B accounts enter Pending KYC Approval until verified by DT Brand\'s.',
            style: TextStyle(fontSize: 11.5, color: DtColors.warning, fontWeight: FontWeight.w600),
          ),
        ],
        const SizedBox(height: 12),
        TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name *')),
        const SizedBox(height: 10),
        TextField(controller: _identityCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile Number *')),
        const SizedBox(height: 10),
        TextField(controller: _emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email Address')),
        const SizedBox(height: 10),
        TextField(controller: _passwordCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Password (min 6 chars) *')),
        if (_regRole != 'customer') ...[
          const SizedBox(height: 10),
          TextField(controller: _companyCtrl, decoration: const InputDecoration(labelText: 'Business / Shop Name')),
          const SizedBox(height: 10),
          TextField(controller: _gstCtrl, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'GSTIN (optional)')),
          const SizedBox(height: 10),
          TextField(controller: _cityCtrl, decoration: const InputDecoration(labelText: 'City')),
        ],
        const SizedBox(height: 18),
        DtGoldButton(
          label: 'Create Account',
          isLoading: _busy,
          onPressed: () async {
            if (_nameCtrl.text.trim().isEmpty || !DtFormatters.isValidIndianPhone(_identityCtrl.text)) {
              _msg('Enter your name and a valid 10-digit mobile number.', error: true);
              return;
            }
            if (_passwordCtrl.text.length < 6) {
              _msg('Password must be at least 6 characters.', error: true);
              return;
            }
            if (!DtFormatters.isValidGstin(_gstCtrl.text)) {
              _msg('Enter a valid 15-character GSTIN or leave blank.', error: true);
              return;
            }
            setState(() => _busy = true);
            try {
              final res = await ref.read(authRepositoryProvider).register(
                    name: _nameCtrl.text,
                    phone: _identityCtrl.text,
                    email: _emailCtrl.text,
                    password: _passwordCtrl.text,
                    role: _regRole,
                    companyName: _companyCtrl.text,
                    gstNumber: _gstCtrl.text,
                    city: _cityCtrl.text,
                  );
              if (res.pendingApproval) {
                _msg('Account created and queued for B2B KYC approval. Our team will notify you.');
              } else if (res.success && res.user != null) {
                ref.read(authProvider.notifier).setUser(res.user!);
                if (!mounted) return;
                context.go('/account');
              } else {
                _msg(res.message.isNotEmpty ? res.message : 'Registration failed.', error: true);
              }
            } catch (e) {
              _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
            } finally {
              if (mounted) setState(() => _busy = false);
            }
          },
        ),
      ],
    );
  }

  Widget _buildForgotForm() {
    return Column(
      children: [
        TextField(
          controller: _identityCtrl,
          decoration: const InputDecoration(
            labelText: 'Registered Phone or Email',
            prefixIcon: Icon(Icons.mark_email_read_outlined),
          ),
        ),
        const SizedBox(height: 16),
        DtGoldButton(
          label: 'Send Reset Code',
          isLoading: _busy,
          onPressed: () async {
            if (_identityCtrl.text.trim().isEmpty) {
              _msg('Enter your registered mobile or email.', error: true);
              return;
            }
            setState(() => _busy = true);
            try {
              final msg = await ref.read(authRepositoryProvider).forgotPassword(_identityCtrl.text);
              setState(() => _tab = 'reset');
              _msg(msg);
            } catch (e) {
              _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
            } finally {
              if (mounted) setState(() => _busy = false);
            }
          },
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: () => setState(() => _tab = 'reset'),
          child: const Text('Already have a reset code? Enter it here'),
        ),
      ],
    );
  }

  Widget _buildResetForm() {
    return Column(
      children: [
        TextField(
          controller: _identityCtrl,
          decoration: const InputDecoration(labelText: 'Registered Phone or Email'),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _otpCtrl,
          decoration: const InputDecoration(labelText: 'Reset Code / Token'),
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _passwordCtrl,
          obscureText: true,
          decoration: const InputDecoration(labelText: 'New Password (min 6 chars)'),
        ),
        const SizedBox(height: 16),
        DtGoldButton(
          label: 'Reset Password',
          isLoading: _busy,
          onPressed: () async {
            if (_otpCtrl.text.trim().isEmpty || _passwordCtrl.text.length < 6) {
              _msg('Enter the reset code and a new password (min 6 chars).', error: true);
              return;
            }
            setState(() => _busy = true);
            try {
              final msg = await ref.read(authRepositoryProvider).resetPassword(
                    identity: _identityCtrl.text,
                    token: _otpCtrl.text,
                    newPassword: _passwordCtrl.text,
                  );
              setState(() => _tab = 'login');
              _msg(msg);
            } catch (e) {
              _msg(e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), ''), error: true);
            } finally {
              if (mounted) setState(() => _busy = false);
            }
          },
        ),
      ],
    );
  }
}
