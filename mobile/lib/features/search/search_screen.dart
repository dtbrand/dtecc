import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../app/providers.dart';
import '../../core/services/native_services.dart';
import '../../design_system/components/dt_buttons.dart';
import '../../design_system/components/dt_product_card.dart';
import '../../design_system/components/dt_states.dart';
import '../../design_system/dt_tokens.dart';
import '../../domain/models/product.dart';

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final TextEditingController _controller = TextEditingController();
  Timer? _debounce;
  CancelToken? _cancelToken;
  bool _loading = false;
  String? _error;
  List<Product> _results = const [];
  List<String> _suggestions = const ['Banarasi Saree', 'Silk Kurti', 'Bridal Lehenga', 'Organza Dupatta'];

  @override
  void dispose() {
    _debounce?.cancel();
    _cancelToken?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _onChanged(String val) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _runSearch(val));
  }

  Future<void> _runSearch(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) {
      setState(() {
        _results = const [];
        _error = null;
        _loading = false;
      });
      return;
    }
    _cancelToken?.cancel();
    _cancelToken = CancelToken();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final bundle = await ref.read(catalogRepositoryProvider).search(
            trimmed,
            cancelToken: _cancelToken,
          );
      if (!mounted) return;
      setState(() {
        _results = bundle.products;
        if (bundle.suggestions.isNotEmpty) _suggestions = bundle.suggestions;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || e.toString().contains('cancelled')) return;
      setState(() {
        _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        _loading = false;
      });
    }
  }

  Future<void> _runImageSearch(ImageSource source) async {
    final picked = await NativeServices.pickImage(source: source);
    if (picked == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final matches = await ref.read(catalogRepositoryProvider).searchByImage(
            filePath: picked.path,
            fileName: picked.name,
          );
      if (!mounted) return;
      setState(() {
        _results = matches;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst(RegExp(r'^AppException\([^)]*\):\s*'), '');
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cols = DtBreakpoints.gridColumns(MediaQuery.sizeOf(context).width);
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Padding(
          padding: const EdgeInsets.only(right: 8),
          child: TextField(
            controller: _controller,
            autofocus: true,
            textInputAction: TextInputAction.search,
            onChanged: _onChanged,
            onSubmitted: _runSearch,
            decoration: InputDecoration(
              hintText: 'Search sarees, kurtis, SKU...',
              isDense: true,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              suffixIcon: _controller.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.close_rounded, size: 18),
                      onPressed: () {
                        _controller.clear();
                        _runSearch('');
                      },
                    )
                  : null,
            ),
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'Search by Camera',
            onPressed: () => _runImageSearch(ImageSource.camera),
            icon: const Icon(Icons.camera_alt_outlined, color: DtColors.goldPrimary),
          ),
          IconButton(
            tooltip: 'Search from Gallery',
            onPressed: () => _runImageSearch(ImageSource.gallery),
            icon: const Icon(Icons.photo_library_outlined, color: DtColors.goldPrimary),
          ),
        ],
      ),
      body: _loading
          ? const DtGridSkeleton(itemCount: 6)
          : _error != null
              ? DtErrorState(
                  title: 'Search unavailable',
                  message: _error!,
                  onRetry: () => _runSearch(_controller.text),
                )
              : _results.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Popular Searches',
                            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: _suggestions
                                .map((s) => DtPalePillButton(
                                      label: s,
                                      icon: Icons.trending_up_rounded,
                                      onPressed: () {
                                        _controller.text = s;
                                        _runSearch(s);
                                      },
                                    ))
                                .toList(),
                          ),
                          const SizedBox(height: 24),
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: DtColors.goldPale,
                              borderRadius: BorderRadius.circular(DtRadius.md),
                              border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.5)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Row(
                                  children: [
                                    Icon(Icons.image_search_rounded, color: DtColors.goldPrimary),
                                    SizedBox(width: 8),
                                    Text(
                                      'Visual Photo Search',
                                      style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                const Text(
                                  'Snap a photo or upload from gallery to find matching Surat designs.',
                                  style: TextStyle(fontSize: 12.5, color: DtColors.slateText),
                                ),
                                const SizedBox(height: 12),
                                Row(
                                  children: [
                                    Expanded(
                                      child: DtGoldButton(
                                        label: 'Camera',
                                        icon: Icons.camera_alt_outlined,
                                        height: 40,
                                        onPressed: () => _runImageSearch(ImageSource.camera),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: DtDarkButton(
                                        label: 'Gallery',
                                        icon: Icons.photo_outlined,
                                        height: 40,
                                        onPressed: () => _runImageSearch(ImageSource.gallery),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    )
                  : GridView.builder(
                      padding: const EdgeInsets.all(12),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: cols,
                        mainAxisSpacing: 12,
                        crossAxisSpacing: 12,
                        childAspectRatio: 0.63,
                      ),
                      itemCount: _results.length,
                      itemBuilder: (context, idx) {
                        final p = _results[idx];
                        return DtProductCard(
                          product: p,
                          onTap: () => context.push('/product/${p.id}', extra: p),
                          onAddToCart: () async {
                            final err = await ref.read(cartProvider.notifier).addItem(
                                  product: p,
                                  quantity: p.moqSingle > 0 ? p.moqSingle : 1,
                                );
                            if (!context.mounted) return;
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(err ?? '${p.title} added to bag.')),
                            );
                          },
                        );
                      },
                    ),
    );
  }
}
