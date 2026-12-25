import 'package:flutter/material.dart';

import '../dt_tokens.dart';
import 'dt_buttons.dart';

class DtStatusPill extends StatelessWidget {
  const DtStatusPill({
    super.key,
    required this.label,
    required this.color,
    required this.background,
    this.icon,
  });

  final String label;
  final Color color;
  final Color background;
  final IconData? icon;

  factory DtStatusPill.success(String label) => DtStatusPill(
        label: label,
        color: DtColors.success,
        background: DtColors.successLight,
      );

  factory DtStatusPill.warning(String label) => DtStatusPill(
        label: label,
        color: DtColors.warning,
        background: DtColors.warningLight,
      );

  factory DtStatusPill.danger(String label) => DtStatusPill(
        label: label,
        color: DtColors.danger,
        background: DtColors.dangerLight,
      );

  factory DtStatusPill.info(String label) => DtStatusPill(
        label: label,
        color: DtColors.info,
        background: DtColors.infoLight,
      );

  factory DtStatusPill.gold(String label) => const DtStatusPill(
        label: '',
        color: DtColors.goldDark,
        background: DtColors.goldPale,
      )._withLabel(label);

  DtStatusPill _withLabel(String l) => DtStatusPill(
        label: l,
        color: color,
        background: background,
        icon: icon,
      );

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(DtRadius.pill),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 12, color: color),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: color,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}

class DtEmptyState extends StatelessWidget {
  const DtEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(DtSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: DtColors.goldPale,
                shape: BoxShape.circle,
                border: Border.all(color: DtColors.goldBorder.withValues(alpha: 0.5)),
              ),
              child: Icon(icon, size: 32, color: DtColors.goldPrimary),
            ),
            const SizedBox(height: DtSpacing.md),
            Text(
              title,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            if (subtitle != null && subtitle!.isNotEmpty) ...[
              const SizedBox(height: DtSpacing.xs),
              Text(
                subtitle!,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: DtSpacing.lg),
              DtGoldButton(
                label: actionLabel!,
                onPressed: onAction,
                expand: false,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class DtErrorState extends StatelessWidget {
  const DtErrorState({
    super.key,
    required this.message,
    this.onRetry,
    this.title = 'Something went wrong',
  });

  final String message;
  final VoidCallback? onRetry;
  final String title;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(DtSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline_rounded, size: 48, color: DtColors.danger),
            const SizedBox(height: DtSpacing.sm),
            Text(title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: DtSpacing.xs),
            Text(
              message,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            if (onRetry != null) ...[
              const SizedBox(height: DtSpacing.md),
              DtDarkButton(
                label: 'Retry',
                icon: Icons.refresh_rounded,
                onPressed: onRetry,
                expand: false,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class DtOfflineBanner extends StatelessWidget {
  const DtOfflineBanner({super.key, required this.message, this.onRetry});

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      color: DtColors.warningLight,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Row(
        children: [
          const Icon(Icons.wifi_off_rounded, size: 16, color: DtColors.warning),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: DtColors.warning,
              ),
            ),
          ),
          if (onRetry != null)
            TextButton(
              onPressed: onRetry,
              child: const Text(
                'Retry',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: DtColors.warning),
              ),
            ),
        ],
      ),
    );
  }
}

class DtGridSkeleton extends StatelessWidget {
  const DtGridSkeleton({super.key, this.itemCount = 6});

  final int itemCount;

  @override
  Widget build(BuildContext context) {
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.all(DtSpacing.sm),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 0.64,
      ),
      itemCount: itemCount,
      itemBuilder: (_, __) => Container(
        decoration: BoxDecoration(
          color: DtColors.goldPale.withValues(alpha: 0.65),
          borderRadius: BorderRadius.circular(DtRadius.md),
          border: Border.all(color: DtColors.softBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              flex: 6,
              child: Container(
                decoration: const BoxDecoration(
                  color: Color(0xFFEDE6D6),
                  borderRadius: BorderRadius.vertical(top: Radius.circular(DtRadius.md)),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(height: 12, width: 110, color: const Color(0xFFE7DFCE)),
                  const SizedBox(height: 8),
                  Container(height: 14, width: 70, color: const Color(0xFFE2D8C2)),
                  const SizedBox(height: 10),
                  Container(
                    height: 32,
                    decoration: BoxDecoration(
                      color: const Color(0xFFEDE6D6),
                      borderRadius: BorderRadius.circular(DtRadius.sm),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class DtSectionHeader extends StatelessWidget {
  const DtSectionHeader({
    super.key,
    required this.title,
    this.tag,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String? tag;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: DtSpacing.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (tag != null && tag!.isNotEmpty)
                  Text(
                    tag!.toUpperCase(),
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.1,
                      color: DtColors.goldPrimary,
                    ),
                  ),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: DtColors.obsidian,
                    letterSpacing: -0.2,
                  ),
                ),
              ],
            ),
          ),
          if (actionLabel != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                foregroundColor: DtColors.goldPrimary,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    actionLabel!,
                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(width: 2),
                  const Icon(Icons.arrow_forward_ios_rounded, size: 12),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
