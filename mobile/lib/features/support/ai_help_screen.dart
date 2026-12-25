import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/b2b.dart';

class AiHelpScreen extends ConsumerStatefulWidget {
  const AiHelpScreen({super.key});

  @override
  ConsumerState<AiHelpScreen> createState() => _AiHelpScreenState();
}

class _AiHelpScreenState extends ConsumerState<AiHelpScreen> {
  final _inputCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  final List<AiMessage> _messages = [];
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _loadHistory();
  }

  Future<void> _loadHistory() async {
    try {
      final hist = await ref.read(supportRepositoryProvider).getChatHistory();
      if (!mounted) return;
      setState(() {
        _messages.addAll(hist);
        if (_messages.isEmpty) {
          _messages.add(
            AiMessage(
              role: 'assistant',
              content:
                  "Namaste! I'm DT Brand's AI Assistant. Ask me about sarees, bulk wholesale lots, shipping timelines, or how to become a reseller.",
              timestamp: DateTime.now(),
            ),
          );
        }
      });
    } catch (_) {}
  }

  Future<void> _send([String? preset]) async {
    final text = (preset ?? _inputCtrl.text).trim();
    if (text.isEmpty || _sending) return;
    _inputCtrl.clear();
    setState(() {
      _messages.add(AiMessage(role: 'user', content: text, timestamp: DateTime.now()));
      _sending = true;
    });
    try {
      final reply = await ref.read(supportRepositoryProvider).sendAiMessage(text);
      if (!mounted) return;
      setState(() {
        _messages.add(AiMessage(role: 'assistant', content: reply, timestamp: DateTime.now()));
        _sending = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _messages.add(
          AiMessage(
            role: 'assistant',
            content:
                'Unable to reach AI concierge right now (${e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '')}). Please tap WhatsApp below for live help.',
            timestamp: DateTime.now(),
          ),
        );
        _sending = false;
      });
    }
    Future.delayed(const Duration(milliseconds: 100), () {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final config = ref.watch(appConfigProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('DT AI Concierge'),
        actions: [
          IconButton(
            tooltip: 'WhatsApp Desk',
            onPressed: () => NativeServices.openWhatsApp(
              phone: config.whatsappNumber,
              message: "Hi DT Brand's! I need live assistance.",
            ),
            icon: const Icon(Icons.chat_outlined, color: DtColors.whatsapp),
          ),
          IconButton(
            tooltip: 'Clear chat',
            onPressed: () async {
              await ref.read(supportRepositoryProvider).clearChatHistory();
              setState(() => _messages.clear());
            },
            icon: const Icon(Icons.delete_outline_rounded),
          ),
        ],
      ),
      body: Column(
        children: [
          SizedBox(
            height: 46,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              children: [
                DtPalePillButton(label: 'Shipping time?', onPressed: () => _send('What is the shipping delivery time across India?')),
                const SizedBox(width: 8),
                DtPalePillButton(label: 'Wholesale MOQ', onPressed: () => _send('How do wholesale MOQ and full sets work?')),
                const SizedBox(width: 8),
                DtPalePillButton(label: 'Reseller guide', onPressed: () => _send('How do I join as a DT Brand\'s reseller?')),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              controller: _scrollCtrl,
              padding: const EdgeInsets.all(14),
              itemCount: _messages.length + (_sending ? 1 : 0),
              itemBuilder: (_, idx) {
                if (_sending && idx == _messages.length) {
                  return const Align(
                    alignment: Alignment.centerLeft,
                    child: Padding(
                      padding: EdgeInsets.all(8),
                      child: Text('Typing...', style: TextStyle(color: DtColors.mutedText, fontStyle: FontStyle.italic)),
                    ),
                  );
                }
                final m = _messages[idx];
                final isUser = m.role == 'user';
                return Align(
                  alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.78),
                    decoration: BoxDecoration(
                      color: isUser ? DtColors.obsidian : DtColors.goldPale,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: isUser ? DtColors.goldPrimary : DtColors.goldBorder.withValues(alpha: 0.4)),
                    ),
                    child: Text(
                      m.content,
                      style: TextStyle(
                        color: isUser ? Colors.white : DtColors.obsidian,
                        fontSize: 13.5,
                        height: 1.4,
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              decoration: const BoxDecoration(
                color: DtColors.bgCard,
                border: Border(top: BorderSide(color: DtColors.softBorder)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _inputCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: const InputDecoration(hintText: 'Ask anything...', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    style: IconButton.styleFrom(backgroundColor: DtColors.goldPrimary),
                    onPressed: _sending ? null : _send,
                    icon: const Icon(Icons.send_rounded, color: Colors.white),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
