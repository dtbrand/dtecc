<?php
/**
 * includes/ai_help_widget.php — Full-Screen WhatsApp-Style AI Concierge (UI Pro Max)
 * DT Brand's & Jai Hanuman Tex (U9 / AI-02..AI-04)
 *
 * Styles & interactive WhatsApp-grade UI (full-screen mobile, WhatsApp Web desktop frame,
 * typing indicator, read receipts, photo/PDF previews + lightbox, sliding product carousel)
 * are mounted by assets/js/ai-help.js so both PHP and pre-exported Cloudflare pages match 100%.
 */
if (defined('DT_AI_HELP_MOUNTED')) {
    return;
}
define('DT_AI_HELP_MOUNTED', true);

$dtAiShowWidget = true;
if (class_exists('\DTBrand\ThemeCustomizer')) {
    try {
        $activeTheme = \DTBrand\ThemeCustomizer::getInstance()->getActiveTheme();
        $dtAiShowWidget = !isset($activeTheme['shell_config']['show_ai_help']) || !empty($activeTheme['shell_config']['show_ai_help']);
    } catch (\Throwable $e) {
        $dtAiShowWidget = true;
    }
}
if (!$dtAiShowWidget) {
    return;
}
?>
<button type="button" class="dt-ai-launcher" onclick="window.DT_AI_HELP && window.DT_AI_HELP.toggle()" aria-label="Open DT Brands AI Concierge">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
    <span>Help &amp; AI Guide</span>
</button>

<div id="dtAiHelpDrawer" class="dt-ai-drawer" role="dialog" aria-modal="true" aria-label="DT Brand's AI Concierge">
    <div id="dtAiHelpMessages" class="dt-ai-msgs"></div>
</div>
<script src="/assets/js/ai-help.js?v=<?= @filemtime(__DIR__ . '/../assets/js/ai-help.js') ?: '2.0.0' ?>"></script>
