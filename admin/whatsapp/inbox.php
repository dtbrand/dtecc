<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/whatsapp/inbox.php — WhatsApp Business Team Inbox, Media, Consent & AI Lock Console
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "WhatsApp Team Inbox";
$active_nav = "whatsapp";
$current_subnav = "inbox";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>WhatsApp Team Inbox — DT Brand's &amp; Jai Hanuman Tex</title>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#008069">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?= @filemtime(__DIR__ . '/../assets/css/admin.css') ?: '3.3.0' ?>">
    <link rel="stylesheet" href="/admin/whatsapp/whatsapp.css?v=<?= @filemtime(__DIR__ . '/whatsapp.css') ?: '3.3.0' ?>">
    <style>
        /* ── WhatsApp Business App Shell ── */
        .wa-biz-shell {
            display: grid;
            grid-template-columns: 336px 1fr;
            background: #FFFFFF;
            border: 1px solid #D9E2DC;
            border-radius: 14px;
            overflow: hidden;
            height: calc(100vh - 210px);
            min-height: 580px;
            max-height: 820px;
            box-shadow: 0 8px 28px rgba(17, 27, 33, 0.08);
            margin-top: 12px;
        }
        /* Left sidebar (chat list) */
        .wa-biz-sidebar {
            display: flex;
            flex-direction: column;
            border-right: 1px solid #E9EDEF;
            background: #FFFFFF;
            min-height: 0;
        }
        .wa-biz-side-head {
            background: #F0F2F5;
            padding: 10px 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            border-bottom: 1px solid #E9EDEF;
        }
        .wa-biz-side-title {
            display: flex;
            align-items: center;
            gap: 8px;
            font-weight: 700;
            font-size: 14px;
            color: #111B21;
        }
        .wa-biz-search-wrap {
            padding: 8px 10px;
            background: #FFFFFF;
            border-bottom: 1px solid #F0F2F5;
        }
        .wa-biz-search-box {
            display: flex;
            align-items: center;
            gap: 8px;
            background: #F0F2F5;
            border-radius: 9px;
            padding: 0 11px;
            height: 36px;
        }
        .wa-biz-search-box input {
            flex: 1;
            border: none;
            background: transparent;
            outline: none;
            font-size: 13px;
            color: #111B21;
            min-width: 0;
        }
        .wa-biz-filters {
            display: flex;
            gap: 6px;
            padding: 6px 10px 8px;
            border-bottom: 1px solid #F0F2F5;
            flex-wrap: wrap;
            background: #FFFFFF;
        }
        .wa-chip {
            border: 1px solid #E2E8F0;
            background: #F0F2F5;
            color: #54656F;
            font-size: 11.5px;
            font-weight: 600;
            border-radius: 999px;
            padding: 4px 10px;
            cursor: pointer;
            transition: all 0.14s ease;
        }
        .wa-chip:hover { background: #E7FCE3; color: #008069; border-color: #B7E4C7; }
        .wa-chip.active { background: #E7FCE3; color: #008069; border-color: #86EFAC; font-weight: 700; }
        .wa-biz-list {
            flex: 1;
            overflow-y: auto;
            min-height: 0;
        }
        .wa-chat-row {
            width: 100%;
            display: flex;
            align-items: center;
            gap: 11px;
            padding: 10px 13px;
            background: #FFFFFF;
            border: none;
            border-bottom: 1px solid #F2F4F7;
            cursor: pointer;
            text-align: left;
            transition: background 0.12s ease;
        }
        .wa-chat-row:hover { background: #F5F6F6; }
        .wa-chat-row.active { background: #F0F2F5; }
        .wa-avatar {
            width: 42px;
            height: 42px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 15px;
            color: #FFFFFF;
            flex-shrink: 0;
            position: relative;
            letter-spacing: 0.3px;
        }
        .wa-avatar.sm { width: 38px; height: 38px; font-size: 14px; }
        .wa-avatar-dot {
            position: absolute;
            right: 0;
            bottom: 0;
            width: 11px;
            height: 11px;
            border-radius: 50%;
            border: 2px solid #FFFFFF;
            background: #25D366;
        }
        .wa-avatar-dot.off { background: #EF4444; }
        .wa-chat-row-main { flex: 1; min-width: 0; }
        .wa-chat-row-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .wa-chat-name {
            font-size: 14px;
            font-weight: 600;
            color: #111B21;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wa-chat-time {
            font-size: 11px;
            color: #667781;
            flex-shrink: 0;
        }
        .wa-chat-time.unread { color: #00A884; font-weight: 700; }
        .wa-chat-row-bot {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            margin-top: 2px;
        }
        .wa-chat-preview {
            font-size: 12.2px;
            color: #667781;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wa-unread-pill {
            min-width: 19px;
            height: 19px;
            padding: 0 5px;
            border-radius: 999px;
            background: #25D366;
            color: #FFFFFF;
            font-size: 10.5px;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .wa-chat-tags {
            display: flex;
            gap: 5px;
            margin-top: 3px;
            align-items: center;
        }
        .wa-mini-tag {
            font-size: 10px;
            font-weight: 600;
            color: #54656F;
            background: #F0F2F5;
            padding: 1px 6px;
            border-radius: 4px;
            text-transform: capitalize;
        }
        .wa-mini-tag.out { background: #FEE2E2; color: #B91C1C; }
        .wa-mini-tag.in { background: #DCFCE7; color: #166534; }

        /* Right conversation pane */
        .wa-biz-main {
            display: flex;
            flex-direction: column;
            min-height: 0;
            min-width: 0;
            background: #EFEAE2;
            position: relative;
        }
        .wa-biz-main.drag-over::after {
            content: "Drop photo, video, audio or file to send";
            position: absolute;
            inset: 10px;
            border: 2.5px dashed #008069;
            border-radius: 12px;
            background: rgba(231, 252, 227, 0.92);
            color: #008069;
            font-weight: 700;
            font-size: 15px;
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 30;
            pointer-events: none;
        }
        .wa-biz-header {
            background: #F0F2F5;
            padding: 9px 14px;
            border-bottom: 1px solid #D9E2DC;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
        }
        .wa-biz-peer {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            flex: 1;
        }
        .wa-mobile-back {
            display: none;
            border: none;
            background: transparent;
            color: #54656F;
            cursor: pointer;
            padding: 4px;
            border-radius: 50%;
        }
        .wa-mobile-back:hover { background: #E2E8F0; }
        .wa-peer-title {
            font-size: 14.5px;
            font-weight: 700;
            color: #111B21;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wa-peer-sub {
            font-size: 11.5px;
            color: #667781;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wa-header-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .wa-hdr-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            border: 1px solid #D1D7DB;
            background: #FFFFFF;
            color: #3B4A54;
            font-size: 11.5px;
            font-weight: 600;
            border-radius: 999px;
            padding: 5px 10px;
            cursor: pointer;
            text-decoration: none;
            transition: all 0.14s ease;
        }
        .wa-hdr-pill:hover { background: #F8FAFC; border-color: #94A3B8; }
        .wa-hdr-pill.emerald { background: #E7FCE3; color: #008069; border-color: #86EFAC; }
        .wa-hdr-pill.amber { background: #FEF3C7; color: #92400E; border-color: #FCD34D; }
        .wa-hdr-pill.danger { background: #FEE2E2; color: #B91C1C; border-color: #FCA5A5; }
        .wa-hdr-icon {
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 1px solid transparent;
            background: transparent;
            color: #54656F;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            text-decoration: none;
            position: relative;
        }
        .wa-hdr-icon:hover { background: #E2E8F0; color: #111B21; }
        .wa-notes-dot {
            position: absolute;
            top: 5px;
            right: 5px;
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #D4AF37;
        }

        /* Honest Inbound Webhook Notice */
        .wa-inbound-banner {
            display: none;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            background: #FFFBEB;
            border-bottom: 1px solid #FDE68A;
            padding: 8px 14px;
            font-size: 11.8px;
            color: #92400E;
        }
        .wa-inbound-banner a {
            color: #78350F;
            font-weight: 700;
            text-decoration: underline;
        }

        /* Collapsible Staff Notes drawer */
        .wa-notes-bar {
            display: none;
            align-items: center;
            gap: 8px;
            background: #FEF9E7;
            border-bottom: 1px solid #F1DF9A;
            padding: 7px 14px;
        }
        .wa-notes-bar input {
            flex: 1;
            height: 32px;
            border: 1px solid #E5C97B;
            background: #FFFFFF;
            border-radius: 8px;
            padding: 0 10px;
            font-size: 12.2px;
            color: #111B21;
        }

        /* Authentic WhatsApp Business wallpaper */
        .wa-stream {
            flex: 1;
            overflow-y: auto;
            min-height: 0;
            padding: 14px 5% 18px;
            display: flex;
            flex-direction: column;
            gap: 5px;
            background-color: #EFEAE2;
            background-image:
                radial-gradient(rgba(17, 27, 33, 0.045) 1px, transparent 1px),
                radial-gradient(rgba(0, 128, 105, 0.03) 1px, transparent 1px);
            background-size: 26px 26px, 38px 38px;
            background-position: 0 0, 13px 13px;
        }
        .wa-date-pill {
            align-self: center;
            margin: 10px 0 6px;
            background: #FFFFFF;
            color: #54656F;
            font-size: 11px;
            font-weight: 600;
            padding: 4px 12px;
            border-radius: 8px;
            box-shadow: 0 1px 1.5px rgba(11, 20, 26, 0.10);
            letter-spacing: 0.25px;
        }
        .wa-msg-row {
            display: flex;
            width: 100%;
        }
        .wa-msg-row.inbound { justify-content: flex-start; }
        .wa-msg-row.outbound { justify-content: flex-end; }
        .wa-bubble-v2 {
            position: relative;
            max-width: min(74%, 520px);
            padding: 6px 8px 6px 9px;
            border-radius: 8px;
            font-size: 13.4px;
            line-height: 1.42;
            color: #111B21;
            box-shadow: 0 1px 1px rgba(11, 20, 26, 0.13);
            word-break: break-word;
            overflow-wrap: anywhere;
        }
        .wa-msg-row.inbound .wa-bubble-v2 {
            background: #FFFFFF;
            border-top-left-radius: 0;
        }
        .wa-msg-row.inbound .wa-bubble-v2.first::before {
            content: "";
            position: absolute;
            top: 0;
            left: -8px;
            border-style: solid;
            border-width: 0 8px 9px 0;
            border-color: transparent #FFFFFF transparent transparent;
        }
        .wa-msg-row.outbound .wa-bubble-v2 {
            background: #D9FDD3;
            border-top-right-radius: 0;
        }
        .wa-msg-row.outbound .wa-bubble-v2.first::before {
            content: "";
            position: absolute;
            top: 0;
            right: -8px;
            border-style: solid;
            border-width: 0 0 9px 8px;
            border-color: transparent transparent transparent #D9FDD3;
        }
        .wa-inline-code {
            background: rgba(17, 27, 33, 0.08);
            border-radius: 4px;
            padding: 1px 5px;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-size: 12px;
            color: #0F172A;
        }
        .wa-bubble-text a {
            color: #027EB5;
            text-decoration: underline;
            word-break: break-all;
        }
        .wa-media-img-wrap {
            border-radius: 6px;
            overflow: hidden;
            margin-bottom: 4px;
            cursor: zoom-in;
            background: rgba(0, 0, 0, 0.04);
        }
        .wa-media-img-wrap img {
            display: block;
            max-width: 280px;
            max-height: 280px;
            width: 100%;
            object-fit: cover;
        }
        .wa-media-video {
            display: block;
            max-width: 290px;
            max-height: 300px;
            width: 100%;
            border-radius: 6px;
            background: #000000;
            margin-bottom: 4px;
        }
        .wa-media-audio-box {
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-width: 230px;
            max-width: 280px;
            padding: 4px 2px 2px;
        }
        .wa-media-audio-box audio {
            width: 100%;
            height: 36px;
        }
        .wa-media-audio-label {
            display: flex;
            align-items: center;
            gap: 5px;
            font-size: 11px;
            font-weight: 600;
            color: #54656F;
        }
        .wa-doc-card {
            display: flex;
            align-items: center;
            gap: 10px;
            background: rgba(17, 27, 33, 0.055);
            border-radius: 7px;
            padding: 9px 10px;
            min-width: 220px;
            max-width: 300px;
            margin-bottom: 4px;
        }
        .wa-doc-badge {
            width: 38px;
            height: 44px;
            border-radius: 5px;
            background: #DC2626;
            color: #FFFFFF;
            font-size: 9.5px;
            font-weight: 800;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            letter-spacing: 0.3px;
        }
        .wa-doc-badge.doc { background: #2563EB; }
        .wa-doc-badge.xls { background: #15803D; }
        .wa-doc-badge.file { background: #475569; }
        .wa-doc-info { flex: 1; min-width: 0; }
        .wa-doc-name {
            font-size: 12.5px;
            font-weight: 600;
            color: #111B21;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .wa-doc-meta { font-size: 10.5px; color: #667781; margin-top: 1px; }
        .wa-doc-actions { display: flex; gap: 8px; margin-top: 5px; }
        .wa-doc-actions a {
            font-size: 11px;
            font-weight: 700;
            color: #008069;
            text-decoration: none;
        }
        .wa-doc-actions a:hover { text-decoration: underline; }
        .wa-loc-card {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 10px;
            background: rgba(0, 128, 105, 0.08);
            border-radius: 7px;
            text-decoration: none;
            color: #111B21;
            margin-bottom: 4px;
        }
        .wa-loc-card:hover { background: rgba(0, 128, 105, 0.14); }
        .wa-bubble-err {
            margin-top: 4px;
            padding: 3px 7px;
            border-radius: 5px;
            background: #FEE2E2;
            color: #B91C1C;
            font-size: 11px;
            font-weight: 600;
        }
        .wa-bubble-foot {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 5px;
            margin-top: 3px;
            font-size: 10.5px;
            color: #667781;
            line-height: 1;
        }
        .wa-sender-tag {
            margin-right: auto;
            font-size: 9.8px;
            font-weight: 600;
            color: #54656F;
            opacity: 0.78;
            text-transform: lowercase;
        }
        .wa-tick { display: inline-flex; align-items: center; vertical-align: middle; }
        .wa-tick.read { color: #53BDEB; }
        .wa-tick.delivered, .wa-tick.sent { color: #667781; }
        .wa-tick.failed { color: #DC2626; font-weight: 700; }

        /* Empty state */
        .wa-empty-state {
            margin: auto;
            text-align: center;
            max-width: 360px;
            padding: 28px 20px;
            color: #54656F;
        }
        .wa-empty-icon {
            width: 68px;
            height: 68px;
            margin: 0 auto 14px;
            border-radius: 50%;
            background: #FFFFFF;
            box-shadow: 0 4px 16px rgba(17, 27, 33, 0.08);
            display: flex;
            align-items: center;
            justify-content: center;
            color: #008069;
        }

        /* Composer */
        .wa-composer-shell {
            background: #F0F2F5;
            border-top: 1px solid #D9E2DC;
            display: none;
            flex-direction: column;
        }
        .wa-stage-bar {
            display: none;
            align-items: center;
            gap: 10px;
            padding: 8px 14px;
            background: #E7FCE3;
            border-bottom: 1px solid #BBF7D0;
        }
        .wa-stage-thumb {
            width: 46px;
            height: 46px;
            border-radius: 7px;
            object-fit: cover;
            background: #FFFFFF;
            border: 1px solid #86EFAC;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            font-weight: 700;
            color: #008069;
            flex-shrink: 0;
            overflow: hidden;
        }
        .wa-stage-thumb img { width: 100%; height: 100%; object-fit: cover; }
        .wa-stage-warn {
            display: none;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
            padding: 6px 14px;
            background: #FFFBEB;
            border-bottom: 1px solid #FDE68A;
            font-size: 11.4px;
            color: #92400E;
        }
        .wa-stage-warn label {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-weight: 700;
            color: #78350F;
            cursor: pointer;
            background: #FEF3C7;
            border: 1px solid #FCD34D;
            padding: 3px 9px;
            border-radius: 999px;
        }
        .wa-upload-prog-wrap {
            width: 100%;
            min-width: 190px;
            margin-top: 6px;
        }
        .wa-upload-prog-track {
            width: 100%;
            height: 5px;
            border-radius: 999px;
            background: rgba(0, 128, 105, 0.16);
            overflow: hidden;
        }
        .wa-upload-prog-fill {
            height: 100%;
            width: 0%;
            background: #00A884;
            border-radius: 999px;
            transition: width 0.12s linear;
        }
        .wa-upload-prog-label {
            font-size: 10.5px;
            color: #008069;
            font-weight: 700;
            margin-top: 3px;
        }
        .wa-bubble-v2.pending { opacity: 0.88; }
        .wa-emoji-tray {
            display: none;
            gap: 4px;
            padding: 6px 12px;
            background: #FFFFFF;
            border-bottom: 1px solid #E9EDEF;
            flex-wrap: wrap;
        }
        .wa-emoji-btn {
            border: none;
            background: transparent;
            font-size: 19px;
            cursor: pointer;
            padding: 3px 6px;
            border-radius: 6px;
        }
        .wa-emoji-btn:hover { background: #F0F2F5; }
        .wa-composer-row {
            display: flex;
            align-items: flex-end;
            gap: 8px;
            padding: 9px 12px;
        }
        .wa-cmp-icon-btn {
            width: 38px;
            height: 38px;
            border-radius: 50%;
            border: none;
            background: transparent;
            color: #54656F;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
            transition: background 0.12s ease;
        }
        .wa-cmp-icon-btn:hover { background: #DFE5E7; color: #111B21; }
        .wa-cmp-icon-btn.ai { color: #8A681F; background: #FAF5E8; border: 1px solid #E9D8A6; }
        .wa-cmp-icon-btn.ai:hover { background: #F3E8C8; }
        .wa-cmp-input-wrap {
            flex: 1;
            background: #FFFFFF;
            border-radius: 22px;
            padding: 7px 14px;
            display: flex;
            align-items: center;
            box-shadow: 0 1px 1px rgba(11, 20, 26, 0.06);
            min-width: 0;
        }
        .wa-cmp-input-wrap textarea {
            flex: 1;
            border: none;
            outline: none;
            resize: none;
            background: transparent;
            font-family: inherit;
            font-size: 13.5px;
            line-height: 1.4;
            color: #111B21;
            max-height: 120px;
            min-height: 22px;
            padding: 0;
            margin: 0;
            width: 100%;
        }
        .wa-send-fab {
            width: 42px;
            height: 42px;
            border-radius: 50%;
            border: none;
            background: #00A884;
            color: #FFFFFF;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(0, 168, 132, 0.35);
            transition: transform 0.1s ease, background 0.14s ease;
        }
        .wa-send-fab:hover { background: #008069; }
        .wa-send-fab:active { transform: scale(0.95); }
        .wa-send-fab:disabled { opacity: 0.6; cursor: wait; }

        /* Lightbox */
        .wa-lightbox {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(11, 20, 26, 0.92);
            z-index: 10000;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 18px;
        }
        .wa-lightbox.open { display: flex; }
        .wa-lightbox-bar {
            position: absolute;
            top: 14px;
            right: 16px;
            display: flex;
            gap: 10px;
        }
        .wa-lightbox-btn {
            background: rgba(255, 255, 255, 0.14);
            color: #FFFFFF;
            border: 1px solid rgba(255, 255, 255, 0.25);
            border-radius: 999px;
            padding: 7px 14px;
            font-size: 12.5px;
            font-weight: 600;
            cursor: pointer;
            text-decoration: none;
        }
        .wa-lightbox-btn:hover { background: rgba(255, 255, 255, 0.25); }
        .wa-lightbox img {
            max-width: 94vw;
            max-height: 84vh;
            border-radius: 8px;
            object-fit: contain;
        }

        /* Mobile responsive single-pane */
        @media (max-width: 900px) {
            .wa-biz-shell {
                grid-template-columns: 1fr;
                height: calc(100vh - 170px);
                min-height: 500px;
            }
            .wa-biz-shell.thread-open .wa-biz-sidebar { display: none; }
            .wa-biz-shell:not(.thread-open) .wa-biz-main { display: none; }
            .wa-mobile-back { display: inline-flex; }
            .wa-stream { padding: 12px 10px 16px; }
            .wa-bubble-v2 { max-width: 86%; }
        }
    </style>
</head>
<body class="wa-suite">
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">

            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0; font-size:1.15rem;">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#008069" stroke-width="2.3"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                        <span>WhatsApp Team Inbox</span>
                        <span class="adm-badge gold" id="inboxMetaStateBadge" style="font-size:0.68rem;">Connecting...</span>
                        <a href="/admin/ai/" id="inboxAiStateBadge" class="adm-badge" style="font-size:0.66rem; text-decoration:none; display:none; background:#F1F5F9; color:#334155;" title="AI Provider Status">AI: Checking...</a>
                    </h1>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="wa-btn-pale" onclick="waOpenCatalogModal()" style="padding:7px 12px; font-size:12px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#008069" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                        <span>Catalog Sync</span>
                    </button>
                    <button type="button" class="wa-btn-gold" onclick="waInboxOpenStartModal()" style="padding:7px 12px; font-size:12px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                        <span>New Chat</span>
                    </button>
                    <button type="button" class="wa-btn-pale" onclick="waInboxLoadList(true)" style="padding:7px 11px; font-size:12px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            <div class="wa-subnav-tabs">
                <a href="/admin/whatsapp/" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Concierge Hub</a>
                <a href="/admin/whatsapp/inbox.php" class="wa-btn-emerald" style="padding:6px 12px; font-size:12px;">Team Inbox</a>
                <a href="/admin/whatsapp/broadcast.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Broadcast Studio</a>
                <a href="/admin/whatsapp/leads.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Lead Pipeline</a>
                <a href="/admin/whatsapp/templates.php" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Message Templates &amp; HSM</a>
                <a href="/admin/whatsapp/templates.php?tab=gateway" class="wa-btn-pale" style="padding:6px 12px; font-size:12px;">Cloud API Gateway</a>
            </div>

            <div class="wa-biz-shell" id="waBizShell">
                <!-- Left Chat List -->
                <aside class="wa-biz-sidebar">
                    <div class="wa-biz-side-head">
                        <div class="wa-biz-side-title">
                            <span style="width:9px;height:9px;border-radius:50%;background:#25D366;display:inline-block;"></span>
                            <span>Chats</span>
                        </div>
                        <span id="waListSummary" style="font-size:11px;color:#667781;font-weight:600;">0 threads</span>
                    </div>
                    <div class="wa-biz-search-wrap">
                        <div class="wa-biz-search-box">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#667781" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <input type="search" id="waInboxSearch" placeholder="Search name, phone or message" oninput="waInboxLoadList()">
                        </div>
                    </div>
                    <div class="wa-biz-filters">
                        <button type="button" class="wa-chip active" data-status="all" onclick="waInboxSetFilter('all', this)">All <span id="cntAll">(0)</span></button>
                        <button type="button" class="wa-chip" data-status="open" onclick="waInboxSetFilter('open', this)">Open <span id="cntOpen">(0)</span></button>
                        <button type="button" class="wa-chip" data-status="unread" onclick="waInboxSetFilter('unread', this)">Unread <span id="cntUnread">(0)</span></button>
                        <button type="button" class="wa-chip" data-status="closed" onclick="waInboxSetFilter('closed', this)">Closed</button>
                    </div>
                    <div id="waInboxListBody" class="wa-biz-list">
                        <div style="padding:28px 16px; text-align:center; color:#667781; font-size:12.5px;">Loading conversations...</div>
                    </div>
                </aside>

                <!-- Right Active Chat Pane -->
                <section class="wa-biz-main" id="waThreadPanel">
                    <div class="wa-biz-header">
                        <div class="wa-biz-peer">
                            <button type="button" class="wa-mobile-back" onclick="waInboxCloseMobile()" title="Back to chats" aria-label="Back to chats">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                            </button>
                            <div class="wa-avatar sm" id="waActiveAvatar" style="background:#008069; display:none;">?</div>
                            <div style="min-width:0;">
                                <div class="wa-peer-title" id="waActiveTitle">DT Brand's WhatsApp Business</div>
                                <div class="wa-peer-sub" id="waActiveSub">Select a conversation to view messages, photos, videos, audio &amp; files.</div>
                            </div>
                        </div>
                        <div class="wa-header-actions" id="waThreadControls" style="display:none;">
                            <button type="button" class="wa-hdr-pill" id="btnClaimHuman" onclick="waInboxClaimHuman()" title="Toggle AI auto-reply lock">AI Active</button>
                            <button type="button" class="wa-hdr-pill" id="btnToggleOptIn" onclick="waInboxToggleOpt()" title="Toggle opt-in consent">Opt Status</button>
                            <button type="button" class="wa-hdr-pill" id="btnCloseThread" onclick="waInboxToggleClosed()">Close</button>
                            <button type="button" class="wa-hdr-icon" id="btnToggleNotes" onclick="waToggleNotesBar()" title="Internal Staff Notes">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                <span class="wa-notes-dot" id="waNotesDot" style="display:none;"></span>
                            </button>
                            <a id="waManualDeepLink" href="#" target="_blank" rel="noopener" class="wa-hdr-icon" title="Open in WhatsApp (wa.me)">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#008069" stroke-width="2.1"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                            </a>
                        </div>
                    </div>

                    <!-- Honest Inbound Webhook Banner -->
                    <div id="waInboundNotice" class="wa-inbound-banner">
                        <span>
                            <strong>No inbound messages received yet.</strong> To receive customer texts, photos, videos, voice notes &amp; PDFs here, verify your Meta Webhook URL and subscribe to the <code>messages</code> field in Meta Developers.
                        </span>
                        <span style="display:flex; gap:10px; flex-shrink:0;">
                            <a href="/admin/integrations/logs.php">Check Webhook Logs</a>
                            <a href="/admin/integrations/">API Settings</a>
                        </span>
                    </div>

                    <!-- Collapsible Staff Notes Bar -->
                    <div id="waNotesBar" class="wa-notes-bar">
                        <span style="font-size:11px;font-weight:700;color:#92400E;white-space:nowrap;">Staff Note:</span>
                        <input type="text" id="waInternalNotes" placeholder="Private internal note (never sent to customer)...">
                        <button type="button" class="wa-btn-gold" onclick="waInboxSaveNotes()" style="padding:5px 11px; font-size:11.5px;">Save</button>
                    </div>

                    <!-- Messages Stream -->
                    <div id="waMsgStream" class="wa-stream">
                        <div class="wa-empty-state">
                            <div class="wa-empty-icon">
                                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            </div>
                            <strong style="font-size:15.5px; color:#111B21; display:block; margin-bottom:6px;">WhatsApp Business Inbox</strong>
                            <div style="font-size:12.8px; line-height:1.5;">
                                Choose a conversation on the left or click <strong>New Chat</strong> to send &amp; receive messages, photos, videos, voice notes, and PDFs directly via Meta Cloud API.
                            </div>
                        </div>
                    </div>

                    <!-- Composer -->
                    <div id="waReplyBox" class="wa-composer-shell">
                        <div id="waStageBar" class="wa-stage-bar">
                            <div class="wa-stage-thumb" id="waStageThumb">FILE</div>
                            <div style="flex:1; min-width:0;">
                                <div id="waStageName" style="font-size:12.5px; font-weight:700; color:#111B21; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
                                <div id="waStageMeta" style="font-size:11px; color:#54656F;"></div>
                            </div>
                            <button type="button" onclick="waClearStagedFile()" title="Remove attachment" style="border:none; background:#FFFFFF; color:#B91C1C; width:28px; height:28px; border-radius:50%; cursor:pointer; font-size:16px; font-weight:700; display:flex; align-items:center; justify-content:center;">&times;</button>
                        </div>
                        <div id="waStageWarn" class="wa-stage-warn">
                            <span id="waStageWarnText"></span>
                            <label id="waSendAsDocWrap" style="display:none;">
                                <input type="checkbox" id="waSendAsDocChk" onchange="waUpdateStageWarn()">
                                <span>Send as Document (&le;100 MB)</span>
                            </label>
                        </div>

                        <div id="waEmojiTray" class="wa-emoji-tray"></div>

                        <div class="wa-composer-row">
                            <button type="button" class="wa-cmp-icon-btn" onclick="waToggleEmojiTray()" title="Insert emoji" aria-label="Insert emoji">
                                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
                            </button>
                            <button type="button" class="wa-cmp-icon-btn" onclick="document.getElementById('waMediaInput').click()" title="Attach photo, video, audio or PDF" aria-label="Attach file">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                            </button>
                            <input type="file" id="waMediaInput" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" style="display:none;" onchange="waStageFile(this.files && this.files[0])">

                            <button type="button" class="wa-cmp-icon-btn ai" onclick="waInboxAiDraft()" title="Generate grounded AI reply draft" aria-label="AI Draft">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            </button>
                            <button type="button" class="wa-cmp-icon-btn" onclick="waInboxSendCatalog()" title="Send interactive sliding category catalog" aria-label="Send Catalog" style="color:#008069; background:#E7FCE3; border:1px solid #86EFAC;">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                            </button>

                            <div class="wa-cmp-input-wrap">
                                <textarea id="waReplyText" rows="1" placeholder="Type a message" oninput="waAutoGrow(this)" onkeydown="waComposerKeydown(event)"></textarea>
                            </div>

                            <button type="button" class="wa-send-fab" id="waSendReplyBtn" onclick="waInboxSendReply()" title="Send message (Enter)" aria-label="Send message">
                                <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"></path></svg>
                            </button>
                        </div>
                    </div>
                </section>
            </div>

        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<!-- Start Conversation Modal -->
<div id="waStartConvModal" style="display:none; position:fixed; inset:0; background:rgba(17,27,33,0.55); z-index:9999; align-items:center; justify-content:center; padding:16px;">
    <div style="background:#fff; border-radius:14px; max-width:420px; width:100%; padding:18px 20px; border:1.5px solid #00A884; box-shadow:0 16px 40px rgba(0,0,0,0.2);">
        <h3 style="margin:0 0 12px; font-size:15px; font-weight:800; color:#111B21;">Start WhatsApp Chat</h3>
        <div style="display:flex; flex-direction:column; gap:10px;">
            <input type="text" id="waNewPhone" class="wa-input" placeholder="10-digit or 91-prefixed WhatsApp phone *" style="height:38px; border:1px solid #CBD5E1; border-radius:8px; padding:0 11px;">
            <input type="text" id="waNewName" class="wa-input" placeholder="Contact or Firm Name" style="height:38px; border:1px solid #CBD5E1; border-radius:8px; padding:0 11px;">
            <select id="waNewOpt" class="wa-select" style="height:38px; border:1px solid #CBD5E1; border-radius:8px; padding:0 10px;">
                <option value="opted_in">Opted In (Consent Confirmed)</option>
                <option value="unknown">Consent Unknown</option>
            </select>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
            <button type="button" class="wa-btn-pale" onclick="document.getElementById('waStartConvModal').style.display='none'">Cancel</button>
            <button type="button" class="wa-btn-emerald" onclick="waInboxCreateThread()">Open Chat</button>
        </div>
    </div>
</div>

<!-- Catalog Sync Modal -->
<div id="waCatalogModal" style="display:none; position:fixed; inset:0; background:rgba(17,27,33,0.58); z-index:9999; align-items:center; justify-content:center; padding:16px;" onclick="if(event.target===this) this.style.display='none'">
    <div style="background:#fff; border-radius:14px; max-width:520px; width:100%; padding:20px 22px; border:1.5px solid #00A884; box-shadow:0 16px 40px rgba(0,0,0,0.2);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="margin:0; font-size:15.5px; font-weight:800; color:#111B21;">WhatsApp Shopping Catalog Sync</h3>
            <button type="button" onclick="document.getElementById('waCatalogModal').style.display='none'" style="border:none;background:none;font-size:20px;cursor:pointer;color:#64748B;">&times;</button>
        </div>
        <p style="margin:0 0 12px; font-size:12.2px; color:#475569; line-height:1.45;">
            Interactive category-wise buttons &amp; product photo cards work <strong>LIVE right now</strong>! To enable Meta's native horizontal <strong>WhatsApp Shopping Cart</strong> slider, paste this auto-synced Feed URL into <strong>Meta Commerce Manager &rarr; Data Sources &rarr; Data Feed</strong> and link it to your WABA.
        </p>
        <div id="waCatalogStats" style="font-size:12px; font-weight:700; color:#065F46; background:#ECFDF5; border:1px solid #A7F3D0; border-radius:8px; padding:8px 11px; margin-bottom:12px;">Loading live catalog status...</div>
        <label style="font-size:11.5px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">Meta Commerce XML Feed URL (Public Retail Only)</label>
        <div style="display:flex; gap:6px; margin-bottom:10px;">
            <input type="text" id="waFeedXmlUrl" readonly value="https://dt.dt-brands.workers.dev/api/whatsapp/catalog-feed.xml" style="flex:1; height:34px; border:1px solid #CBD5E1; border-radius:6px; padding:0 9px; font-size:11.5px; background:#F8FAFC;">
            <button type="button" class="wa-btn-pale" onclick="navigator.clipboard.writeText(document.getElementById('waFeedXmlUrl').value); if(window.showToast) showToast('Feed URL copied!');" style="padding:0 11px; font-size:11.5px;">Copy</button>
        </div>
        <label style="font-size:11.5px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">Linked Meta Catalog ID (Optional — for Native Sliding Cart)</label>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
            <input type="text" id="waCatalogIdInput" placeholder="e.g. 123456789012345" style="flex:1; min-width:160px; height:36px; border:1px solid #CBD5E1; border-radius:6px; padding:0 10px; font-size:12.5px;">
            <button type="button" class="wa-btn-emerald" onclick="waSaveCatalogId()" style="padding:0 12px; font-size:12px;">Save ID</button>
            <button type="button" class="wa-btn-gold" onclick="waAutoSyncCatalogId()" style="padding:0 12px; font-size:12px;">Auto-Detect</button>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:11px; color:#64748B;">
            <a href="/api/whatsapp/catalog-feed.xml" target="_blank" rel="noopener" style="color:#008069; font-weight:700;">Preview XML Feed &nearr;</a>
            <a href="/api/whatsapp/catalog-feed.csv" target="_blank" rel="noopener" style="color:#008069; font-weight:700;">Download CSV Feed &nearr;</a>
        </div>
    </div>
</div>

<!-- Image Lightbox Modal -->
<div id="waLightbox" class="wa-lightbox" onclick="if(event.target===this) waCloseLightbox()">
    <div class="wa-lightbox-bar">
        <a id="waLightboxDownload" href="#" download class="wa-lightbox-btn">Download</a>
        <button type="button" class="wa-lightbox-btn" onclick="waCloseLightbox()">Close &times;</button>
    </div>
    <img id="waLightboxImg" src="" alt="WhatsApp media preview">
</div>

<script src="/admin/assets/js/admin.js?v=<?= @filemtime(__DIR__ . '/../assets/js/admin.js') ?: '3.3.0' ?>"></script>
<script>
let waInboxFilter = 'all';
let waActiveConv = null;
let waStagedFile = null;
let waStagedOriginalSize = 0;
let waStagedObjectUrl = '';
let waInboundGlobalCount = null;
let waSending = false;
let waLastMsgId = 0;
let waLastDayKey = '';
let waLastMsgDir = '';
let waSyncInFlight = false;
let waListInFlight = false;
let waTempSeq = 0;

const WA_AVATAR_COLORS = ['#008069', '#0284C7', '#7C3AED', '#B45309', '#BE123C', '#0F766E', '#4338CA', '#15803D'];
const WA_EMOJIS = ['😊','🙏','👍','❤️','🎉','✅','📦','🚚','💰','✨','🔥','📞','💬','🧾','⭐','👌','🤝','💎'];

function waEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

function waSafeUrl(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    if (s.startsWith('/api/whatsapp.php?') || s.startsWith('/uploads/')) return s;
    if (/^https?:\/\//i.test(s)) return s;
    return '';
}

function waAvatarColor(seed) {
    const str = String(seed || '?');
    let h = 0;
    for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return WA_AVATAR_COLORS[Math.abs(h) % WA_AVATAR_COLORS.length];
}

function waInitials(name, phone) {
    const n = String(name || '').trim();
    if (n) {
        const parts = n.split(/\s+/).filter(Boolean);
        return (parts.length >= 2 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
    }
    const p = String(phone || '').replace(/\D+/g, '');
    return p ? p.slice(-2) : 'WA';
}

function waFormatSize(bytes) {
    const b = Number(bytes || 0);
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
}

function waParseDate(sqlDate) {
    if (!sqlDate) return null;
    const norm = String(sqlDate).replace(' ', 'T');
    const d = new Date(norm.endsWith('Z') ? norm : norm + 'Z');
    return isNaN(d.getTime()) ? null : d;
}

function waShortTime(sqlDate) {
    const s = String(sqlDate || '');
    if (s.length >= 16) return s.slice(11, 16);
    return '';
}

function waDayKey(sqlDate) {
    const s = String(sqlDate || '');
    return s.length >= 10 ? s.slice(0, 10) : '';
}

function waDayLabel(dayKey) {
    if (!dayKey) return '';
    const today = new Date().toISOString().slice(0, 10);
    const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (dayKey === today) return 'TODAY';
    if (dayKey === yest) return 'YESTERDAY';
    const d = new Date(dayKey + 'T00:00:00Z');
    if (isNaN(d.getTime())) return dayKey;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function waFormatBody(raw) {
    // 1. Escape ALL untrusted HTML first (strict XSS protection)
    let html = waEsc(raw);
    // 2. Inline code `...`
    html = html.replace(/`([^`\n]+)`/g, '<code class="wa-inline-code">$1</code>');
    // 3. Markdown **bold**
    html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    // 4. WhatsApp *bold*
    html = html.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,!?:;)])/g, '$1<strong>$2</strong>');
    // 5. WhatsApp _italic_
    html = html.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?:;)])/g, '$1<em>$2</em>');
    // 6. Auto-link safe http(s) URLs
    html = html.replace(/(https?:\/\/[^\s<>"']+)/g, function(m) {
        const clean = m.replace(/[).,;]+$/, '');
        const trail = m.slice(clean.length);
        return '<a href="' + clean + '" target="_blank" rel="noopener noreferrer">' + clean + '</a>' + trail;
    });
    // 7. Newlines
    html = html.replace(/\n/g, '<br>');
    return html;
}

function waTickSvg(dst) {
    if (dst === 'read') {
        return '<span class="wa-tick read" title="Read"><svg width="15" height="10" viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 5.5l3.5 3.5L11 2"></path><path d="M6.5 5.5L10 9l6.5-7"></path></svg></span>';
    }
    if (dst === 'delivered') {
        return '<span class="wa-tick delivered" title="Delivered"><svg width="15" height="10" viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 5.5l3.5 3.5L11 2"></path><path d="M6.5 5.5L10 9l6.5-7"></path></svg></span>';
    }
    if (dst === 'sent') {
        return '<span class="wa-tick sent" title="Sent"><svg width="11" height="10" viewBox="0 0 13 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 5.5l3.5 3.5L11.5 2"></path></svg></span>';
    }
    if (dst === 'failed') {
        return '<span class="wa-tick failed" title="Failed">&#x2715;</span>';
    }
    if (dst === 'queued' || dst === 'sending') {
        return '<span class="wa-tick sent" title="Sending"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline></svg></span>';
    }
    return '';
}

function waRenderMediaBlock(m) {
    const type = String(m.media_type || '').toLowerCase();
    const mime = String(m.media_mime || '').toLowerCase();
    const url = waSafeUrl(m.media_url || (m.media_id ? '/api/whatsapp.php?action=media&media_id=' + encodeURIComponent(m.media_id) : ''));
    const filename = String(m.media_filename || '').trim();

    const inferredType = type || (
        mime.startsWith('image/') ? 'image' :
        mime.startsWith('video/') ? 'video' :
        mime.startsWith('audio/') ? 'audio' :
        (url && /maps\.google\.com/i.test(url)) ? 'location' :
        url ? 'document' : ''
    );
    if (!inferredType || !url) return { html: '', hasMedia: false };

    const dlUrl = url.startsWith('/api/whatsapp.php?')
        ? url + '&download=1' + (filename ? '&filename=' + encodeURIComponent(filename) : '')
        : url;

    if (inferredType === 'image') {
        return {
            hasMedia: true,
            html: `<div class="wa-media-img-wrap" onclick="waOpenLightbox('${waEsc(url)}', '${waEsc(dlUrl)}')"><img src="${waEsc(url)}" alt="${waEsc(filename || 'Photo')}" loading="lazy"></div>`
        };
    }
    if (inferredType === 'video') {
        return {
            hasMedia: true,
            html: `<video class="wa-media-video" controls playsinline preload="metadata" src="${waEsc(url)}"></video><div style="margin-bottom:3px;"><a href="${waEsc(dlUrl)}" download style="font-size:11px;font-weight:700;color:#008069;text-decoration:none;">&#x2B07; Download Video</a></div>`
        };
    }
    if (inferredType === 'audio') {
        const isVoice = String(m.body || '').includes('Voice message');
        return {
            hasMedia: true,
            html: `<div class="wa-media-audio-box"><div class="wa-media-audio-label">${isVoice ? '&#x1F3A4; Voice message' : '&#x1F3B5; Audio message'}</div><audio controls preload="metadata" src="${waEsc(url)}"></audio></div>`
        };
    }
    if (inferredType === 'location') {
        return {
            hasMedia: true,
            html: `<a class="wa-loc-card" href="${waEsc(url)}" target="_blank" rel="noopener noreferrer"><span style="font-size:22px;">&#x1F4CD;</span><div style="min-width:0;"><div style="font-size:12.5px;font-weight:700;">Shared Location</div><div style="font-size:11px;color:#008069;font-weight:600;">Open in Google Maps &rarr;</div></div></a>`
        };
    }
    // Document / PDF / file
    const ext = (filename.split('.').pop() || '').toUpperCase().slice(0, 4);
    const badgeLabel = ext || (mime.includes('pdf') ? 'PDF' : mime.includes('word') ? 'DOC' : mime.includes('sheet') || mime.includes('excel') ? 'XLS' : 'FILE');
    const badgeCls = badgeLabel.startsWith('DOC') ? 'doc' : (badgeLabel.startsWith('XLS') || badgeLabel === 'CSV') ? 'xls' : badgeLabel === 'PDF' ? '' : 'file';
    const displayName = filename || 'Document';
    return {
        hasMedia: true,
        html: `<div class="wa-doc-card">
            <div class="wa-doc-badge ${badgeCls}">${waEsc(badgeLabel)}</div>
            <div class="wa-doc-info">
                <div class="wa-doc-name" title="${waEsc(displayName)}">${waEsc(displayName)}</div>
                <div class="wa-doc-meta">${waEsc(mime || 'File attachment')}</div>
                <div class="wa-doc-actions">
                    <a href="${waEsc(url)}" target="_blank" rel="noopener noreferrer">Open</a>
                    <a href="${waEsc(dlUrl)}" download>Download</a>
                </div>
            </div>
        </div>`
    };
}

function waIsPlaceholderBody(body, mediaType, mediaFilename) {
    const b = String(body || '').trim();
    if (!b) return true;
    const placeholders = ['📷 Photo', '🎥 Video', '🎵 Audio', '🎤 Voice message', '🏷️ Sticker', 'Attachment'];
    if (placeholders.includes(b)) return true;
    if (mediaType === 'document' && mediaFilename && b === `📄 ${mediaFilename}`) return true;
    return false;
}

function waGetCsrf() {
    return (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') ||
        (document.querySelector('meta[name="csrf-token"]')?.content || '');
}

async function waApiCall(payload) {
    const csrf = waGetCsrf();
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const f = window.dtAdminFetch || fetch;
    const res = await f('/api/whatsapp.php', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
}

function waUpdateInboundBanner(cnt) {
    if (typeof cnt === 'number') waInboundGlobalCount = cnt;
    const banner = document.getElementById('waInboundNotice');
    if (!banner) return;
    banner.style.display = waInboundGlobalCount === 0 ? 'flex' : 'none';
}

function waInboxSetFilter(status, btn) {
    waInboxFilter = status;
    document.querySelectorAll('.wa-chip').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    waInboxLoadList();
}

function waInboxCloseMobile() {
    document.getElementById('waBizShell')?.classList.remove('thread-open');
}

async function waInboxLoadList(showToastOnDone) {
    if (waListInFlight && !showToastOnDone) return;
    waListInFlight = true;
    try {
        const q = (document.getElementById('waInboxSearch')?.value || '').trim();
        const res = await fetch('/api/whatsapp.php?action=inbox_list&status=' + encodeURIComponent(waInboxFilter) + '&q=' + encodeURIComponent(q), { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        const body = document.getElementById('waInboxListBody');
        const badge = document.getElementById('inboxMetaStateBadge');
        if (badge) {
            badge.textContent = data.meta_configured ? 'Meta Cloud Live' : 'Manual wa.me Outbox';
            badge.style.background = data.meta_configured ? '#DCFCE7' : '';
            badge.style.color = data.meta_configured ? '#166534' : '';
        }
        const aiBadge = document.getElementById('inboxAiStateBadge');
        if (aiBadge && data.ai_status) {
            const st = data.ai_status;
            aiBadge.style.display = 'inline-flex';
            if (st.configured && st.last_status !== 'error') {
                aiBadge.textContent = `AI: ${st.provider_key || 'Ready'}`;
                aiBadge.style.background = '#DCFCE7';
                aiBadge.style.color = '#166534';
                aiBadge.title = `Model: ${st.model_id || 'auto'} • Status: ${st.last_status || 'ok'}`;
            } else {
                const reason = st.last_error || (st.configured ? st.last_status : 'Missing API key');
                aiBadge.textContent = `AI Fallback (${st.provider_key || 'none'})`;
                aiBadge.style.background = '#FEF3C7';
                aiBadge.style.color = '#92400E';
                aiBadge.title = `${reason} — Click to configure in AI Command Center`;
            }
        }
        if (typeof data.inbound_count === 'number') waUpdateInboundBanner(data.inbound_count);
        if (!res.ok || !data.success) {
            body.innerHTML = `<div style="padding:22px; text-align:center; color:#DC2626; font-size:12.5px;">${waEsc(data.message || 'Inbox unavailable')}</div>`;
            return;
        }
        const c = data.counts || {};
        document.getElementById('cntAll').textContent = `(${c.total || 0})`;
        document.getElementById('cntOpen').textContent = `(${c.open || 0})`;
        document.getElementById('cntUnread').textContent = `(${c.unread || 0})`;
        document.getElementById('waListSummary').textContent = `${c.total || 0} thread${Number(c.total || 0) === 1 ? '' : 's'}`;

        const rows = data.conversations || [];
        if (!rows.length) {
            body.innerHTML = '<div style="padding:28px 16px; text-align:center; color:#667781; font-size:12.5px;">No conversations match this filter.</div>';
            return;
        }
        body.innerHTML = rows.map(r => {
            const bg = waAvatarColor(r.phone || r.contact_name);
            const init = waInitials(r.contact_name, r.phone);
            const unread = Number(r.unread_count || 0);
            const optedOut = String(r.opt_in_status || '').toLowerCase() === 'opted_out';
            const preview = String(r.last_message_preview || 'No messages yet').replace(/\*\*/g, '').replace(/`/g, '');
            return `
            <button type="button" class="wa-chat-row ${waActiveConv && Number(waActiveConv.id) === Number(r.id) ? 'active' : ''}" onclick="waInboxOpenThread(${Number(r.id)})">
                <div class="wa-avatar" style="background:${bg};">
                    ${waEsc(init)}
                    <span class="wa-avatar-dot ${optedOut ? 'off' : ''}" title="${optedOut ? 'Opted out' : 'Opted in / active'}"></span>
                </div>
                <div class="wa-chat-row-main">
                    <div class="wa-chat-row-top">
                        <span class="wa-chat-name">${waEsc(r.contact_name || '+' + r.phone)}</span>
                        <span class="wa-chat-time ${unread > 0 ? 'unread' : ''}">${waEsc(waShortTime(r.last_message_at || r.updated_at))}</span>
                    </div>
                    <div class="wa-chat-row-bot">
                        <span class="wa-chat-preview">${waEsc(preview)}</span>
                        ${unread > 0 ? `<span class="wa-unread-pill">${unread}</span>` : ''}
                    </div>
                    <div class="wa-chat-tags">
                        <span style="font-size:10.5px;color:#667781;">+${waEsc(r.phone)}</span>
                        <span class="wa-mini-tag">${waEsc(r.channel_role || 'retail')}</span>
                        <span class="wa-mini-tag ${optedOut ? 'out' : r.opt_in_status === 'opted_in' ? 'in' : ''}">${waEsc(String(r.opt_in_status || 'unknown').replace('_', ' '))}</span>
                    </div>
                </div>
            </button>`;
        }).join('');
        if (showToastOnDone && typeof window.showToast === 'function') window.showToast('Inbox refreshed');
    } finally {
        waListInFlight = false;
    }
}

function waBuildMsgRowHtml(m, isFirst) {
    const dir = m.direction === 'inbound' ? 'inbound' : 'outbound';
    const dst = String(m.delivery_status || '').toLowerCase();
    const media = waRenderMediaBlock(m);
    const hideText = media.hasMedia && waIsPlaceholderBody(m.body, m.media_type, m.media_filename);
    const textHtml = hideText ? '' : `<div class="wa-bubble-text">${waFormatBody(m.body)}</div>`;
    const errHtml = m.error_message ? `<div class="wa-bubble-err">${waEsc(m.error_message)}</div>` : '';
    const senderLabel = m.sender_type === 'customer' ? '' : (m.sender_type + (Number(m.is_ai_generated) ? ' · AI' : ''));
    const dataAttr = m.id ? `data-msg-id="${Number(m.id)}"` : (m._tempId ? `data-temp-id="${waEsc(m._tempId)}"` : '');
    const progHtml = m._showProgress
        ? `<div class="wa-upload-prog-wrap"><div class="wa-upload-prog-track"><div class="wa-upload-prog-fill"></div></div><div class="wa-upload-prog-label">Preparing upload…</div></div>`
        : '';
    return `
    <div class="wa-msg-row ${dir}" ${dataAttr}>
        <div class="wa-bubble-v2 ${isFirst ? 'first' : ''} ${m._tempId ? 'pending' : ''}">
            ${media.html}
            ${textHtml}
            ${progHtml}
            ${errHtml}
            <div class="wa-bubble-foot">
                ${senderLabel ? `<span class="wa-sender-tag">${waEsc(senderLabel)}</span>` : ''}
                <span class="wa-msg-time">${waEsc(waShortTime(m.created_at) || 'Now')}</span>
                ${dir === 'outbound' ? `<span class="wa-tick-slot">${waTickSvg(dst)}</span>` : ''}
            </div>
        </div>
    </div>`;
}

function waAppendMessageRow(m) {
    const stream = document.getElementById('waMsgStream');
    if (!stream) return;
    const empty = stream.querySelector('.wa-empty-state');
    if (empty) empty.remove();
    if (m.id && stream.querySelector(`.wa-msg-row[data-msg-id="${Number(m.id)}"]`)) return;
    const dk = waDayKey(m.created_at) || new Date().toISOString().slice(0, 10);
    if (dk && dk !== waLastDayKey) {
        stream.insertAdjacentHTML('beforeend', `<div class="wa-date-pill">${waEsc(waDayLabel(dk))}</div>`);
        waLastDayKey = dk;
        waLastMsgDir = '';
    }
    const dir = m.direction === 'inbound' ? 'inbound' : 'outbound';
    const isFirst = dir !== waLastMsgDir;
    waLastMsgDir = dir;
    stream.insertAdjacentHTML('beforeend', waBuildMsgRowHtml(m, isFirst));
    if (Number(m.id || 0) > waLastMsgId) waLastMsgId = Number(m.id);
}

function waPatchMessageStatuses(statuses) {
    const stream = document.getElementById('waMsgStream');
    if (!stream || !Array.isArray(statuses)) return;
    for (const st of statuses) {
        const row = stream.querySelector(`.wa-msg-row[data-msg-id="${Number(st.id)}"]`);
        if (!row) continue;
        const slot = row.querySelector('.wa-tick-slot');
        const dst = String(st.delivery_status || '').toLowerCase();
        if (slot && slot.dataset.status !== dst) {
            slot.dataset.status = dst;
            slot.innerHTML = waTickSvg(dst);
        }
        const bubble = row.querySelector('.wa-bubble-v2');
        const existingErr = bubble?.querySelector('.wa-bubble-err');
        if (st.error_message) {
            if (existingErr) {
                existingErr.textContent = st.error_message;
            } else if (bubble) {
                const foot = bubble.querySelector('.wa-bubble-foot');
                const errEl = document.createElement('div');
                errEl.className = 'wa-bubble-err';
                errEl.textContent = st.error_message;
                bubble.insertBefore(errEl, foot || null);
            }
        }
    }
}

function waUpdateHeaderFromConv(conv, ordersCount) {
    const av = document.getElementById('waActiveAvatar');
    av.style.display = 'flex';
    av.style.background = waAvatarColor(conv.phone || conv.contact_name);
    av.textContent = waInitials(conv.contact_name, conv.phone);

    document.getElementById('waActiveTitle').textContent = conv.contact_name || ('+' + conv.phone);
    const ordPart = typeof ordersCount === 'number' ? ` • ${ordersCount} order(s)` : '';
    document.getElementById('waActiveSub').textContent = `+${conv.phone} • ${conv.channel_role || 'retail'}${ordPart} • ${conv.status}`;

    const btnBot = document.getElementById('btnClaimHuman');
    const botOn = Number(conv.bot_enabled) === 1;
    btnBot.textContent = botOn ? 'AI Bot On' : 'Human Locked';
    btnBot.className = 'wa-hdr-pill ' + (botOn ? 'emerald' : 'amber');

    const btnOpt = document.getElementById('btnToggleOptIn');
    const optedOut = conv.opt_in_status === 'opted_out';
    btnOpt.textContent = optedOut ? 'Opted Out' : 'Opted In';
    btnOpt.className = 'wa-hdr-pill ' + (optedOut ? 'danger' : 'emerald');

    document.getElementById('btnCloseThread').textContent = conv.status === 'closed' ? 'Reopen' : 'Close';
    document.getElementById('waNotesDot').style.display = conv.notes ? 'block' : 'none';
}

async function waInboxOpenThread(id, silent = false) {
    const targetId = Number(id);
    if (!targetId) return;
    if (silent && waSyncInFlight) return;
    const isSameConv = waActiveConv && Number(waActiveConv.id) === targetId;
    const useIncremental = Boolean(silent && isSameConv && waLastMsgId > 0);
    waSyncInFlight = true;
    try {
        const url = `/api/whatsapp.php?action=inbox_thread&conversation_id=${targetId}${useIncremental ? '&since_id=' + waLastMsgId : ''}`;
        const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
            if (!silent && typeof window.showToast === 'function') window.showToast(data.message || 'Could not load thread', 'error');
            return;
        }
        if (typeof data.inbound_count === 'number') waUpdateInboundBanner(data.inbound_count);

        const prevUnread = Number(data.conversation?.unread_count || 0);
        waActiveConv = data.conversation;
        document.getElementById('waBizShell')?.classList.add('thread-open');
        document.getElementById('waThreadControls').style.display = 'flex';
        document.getElementById('waReplyBox').style.display = 'flex';
        waUpdateHeaderFromConv(waActiveConv, data.customer_orders_count);
        if (!silent) {
            document.getElementById('waInternalNotes').value = waActiveConv.notes || '';
        }
        document.getElementById('waManualDeepLink').href = data.wa_me_link || '#';

        const stream = document.getElementById('waMsgStream');
        const wasNearBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 140;
        const msgs = data.messages || [];

        if (useIncremental) {
            // Zero-flicker incremental patch: NEVER wipe innerHTML so playing video/audio is never interrupted!
            let appended = false;
            for (const m of msgs) {
                waAppendMessageRow(m);
                appended = true;
            }
            if (Array.isArray(data.statuses)) waPatchMessageStatuses(data.statuses);
            if (appended && wasNearBottom) stream.scrollTop = stream.scrollHeight;
            if (appended) waInboxLoadList();
        } else {
            waLastMsgId = 0;
            waLastDayKey = '';
            waLastMsgDir = '';
            if (!msgs.length) {
                stream.innerHTML = '<div class="wa-empty-state"><div style="font-size:13px;">No messages in this conversation yet. Type below or attach a photo, video, audio or PDF.</div></div>';
            } else {
                stream.innerHTML = '';
                for (const m of msgs) waAppendMessageRow(m);
            }
            stream.scrollTop = stream.scrollHeight;
        }

        if (!silent && prevUnread > 0) {
            waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, mark_read: true }).then(() => waInboxLoadList());
        }
    } finally {
        waSyncInFlight = false;
    }
}

async function waCompressImageForWhatsApp(file) {
    const t = String(file?.type || '').toLowerCase();
    if (!t.startsWith('image/') || t === 'image/gif' || t === 'image/webp' && file.size < 450 * 1024) return file;
    if (file.size <= 550 * 1024) return file;
    try {
        const bitmap = await createImageBitmap(file);
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0, w, h);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
        if (blob && blob.size > 0 && blob.size < file.size) {
            const safeBase = String(file.name || 'photo').replace(/\.[^.]+$/, '');
            return new File([blob], `${safeBase}.jpg`, { type: 'image/jpeg' });
        }
    } catch (_) {}
    return file;
}

function waUpdateStageWarn() {
    const warn = document.getElementById('waStageWarn');
    const warnTxt = document.getElementById('waStageWarnText');
    const docWrap = document.getElementById('waSendAsDocWrap');
    const docChk = document.getElementById('waSendAsDocChk');
    if (!warn || !waStagedFile) {
        if (warn) warn.style.display = 'none';
        return;
    }
    const t = String(waStagedFile.type || '').toLowerCase();
    const isVideo = t.startsWith('video/') || /\.(mp4|3gp|mov|webm)$/i.test(waStagedFile.name || '');
    const isAudio = t.startsWith('audio/') || /\.(mp3|ogg|opus|m4a|aac|amr|wav)$/i.test(waStagedFile.name || '');
    const isImg = t.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(waStagedFile.name || '');
    const mb = waStagedFile.size / 1048576;

    if ((isVideo || isAudio) && mb > 16) {
        warn.style.display = 'flex';
        docWrap.style.display = 'inline-flex';
        if (docChk.checked) {
            warn.style.background = '#ECFDF5';
            warn.style.borderColor = '#A7F3D0';
            warn.style.color = '#065F46';
            warnTxt.textContent = `Ready to send ${mb.toFixed(1)} MB as a WhatsApp Document (≤100 MB limit).`;
        } else {
            warn.style.background = '#FFFBEB';
            warn.style.borderColor = '#FDE68A';
            warn.style.color = '#92400E';
            warnTxt.textContent = `Meta caps inline WhatsApp ${isVideo ? 'video' : 'audio'} at 16 MB (${mb.toFixed(1)} MB selected).`;
        }
    } else if (isImg && mb > 5) {
        warn.style.display = 'flex';
        docWrap.style.display = 'inline-flex';
        warnTxt.textContent = `Photo is ${mb.toFixed(1)} MB (Meta image cap is 5 MB). Tick Document to send full quality.`;
    } else if (mb > 100) {
        warn.style.display = 'flex';
        docWrap.style.display = 'none';
        warnTxt.textContent = `File is ${mb.toFixed(1)} MB — exceeds Meta's 100 MB maximum.`;
    } else {
        warn.style.display = 'none';
        docWrap.style.display = 'none';
    }
}

async function waStageFile(file) {
    if (!file) return;
    waClearStagedFile();
    waStagedOriginalSize = file.size || 0;
    const processed = await waCompressImageForWhatsApp(file);
    waStagedFile = processed;
    const bar = document.getElementById('waStageBar');
    const thumb = document.getElementById('waStageThumb');
    const nameEl = document.getElementById('waStageName');
    const metaEl = document.getElementById('waStageMeta');
    const docChk = document.getElementById('waSendAsDocChk');
    const t = String(processed.type || '').toLowerCase();
    const isVideo = t.startsWith('video/') || /\.(mp4|3gp|mov|webm)$/i.test(processed.name || '');
    const isAudio = t.startsWith('audio/') || /\.(mp3|ogg|opus|m4a|aac|amr|wav)$/i.test(processed.name || '');
    if (docChk) docChk.checked = (isVideo || isAudio) && processed.size > 16 * 1024 * 1024;
    if (t.startsWith('image/')) {
        waStagedObjectUrl = URL.createObjectURL(processed);
        thumb.innerHTML = `<img src="${waStagedObjectUrl}" alt="preview">`;
    } else if (isVideo) {
        thumb.textContent = 'VIDEO';
    } else if (isAudio) {
        thumb.textContent = 'AUDIO';
    } else {
        const ext = (String(processed.name || '').split('.').pop() || 'FILE').toUpperCase().slice(0, 4);
        thumb.textContent = ext;
    }
    nameEl.textContent = processed.name || 'attachment';
    const savedTag = waStagedOriginalSize > processed.size * 1.1
        ? ` (optimized from ${waFormatSize(waStagedOriginalSize)})`
        : '';
    metaEl.textContent = `${waFormatSize(processed.size)}${savedTag} • ${processed.type || 'File attachment'}`;
    bar.style.display = 'flex';
    waUpdateStageWarn();
    document.getElementById('waReplyText').placeholder = 'Add a caption...';
    document.getElementById('waReplyText').focus();
}

function waClearStagedFile() {
    waStagedFile = null;
    waStagedOriginalSize = 0;
    if (waStagedObjectUrl) {
        URL.revokeObjectURL(waStagedObjectUrl);
        waStagedObjectUrl = '';
    }
    const input = document.getElementById('waMediaInput');
    if (input) input.value = '';
    const bar = document.getElementById('waStageBar');
    if (bar) bar.style.display = 'none';
    const warn = document.getElementById('waStageWarn');
    if (warn) warn.style.display = 'none';
    const docChk = document.getElementById('waSendAsDocChk');
    if (docChk) docChk.checked = false;
    const txt = document.getElementById('waReplyText');
    if (txt) txt.placeholder = 'Type a message';
}

function waAutoGrow(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function waComposerKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        waInboxSendReply();
    }
}

function waToggleEmojiTray() {
    const tray = document.getElementById('waEmojiTray');
    if (!tray) return;
    if (!tray.children.length) {
        tray.innerHTML = WA_EMOJIS.map(em => `<button type="button" class="wa-emoji-btn" onclick="waInsertEmoji('${em}')">${em}</button>`).join('');
    }
    tray.style.display = tray.style.display === 'flex' ? 'none' : 'flex';
}

function waInsertEmoji(em) {
    const box = document.getElementById('waReplyText');
    const start = box.selectionStart || box.value.length;
    const end = box.selectionEnd || box.value.length;
    box.value = box.value.slice(0, start) + em + box.value.slice(end);
    box.focus();
    box.selectionStart = box.selectionEnd = start + em.length;
    waAutoGrow(box);
}

function waToggleNotesBar() {
    const bar = document.getElementById('waNotesBar');
    if (!bar) return;
    bar.style.display = bar.style.display === 'flex' ? 'none' : 'flex';
    if (bar.style.display === 'flex') document.getElementById('waInternalNotes')?.focus();
}

function waOpenLightbox(src, dlUrl) {
    const lb = document.getElementById('waLightbox');
    document.getElementById('waLightboxImg').src = src;
    document.getElementById('waLightboxDownload').href = dlUrl || src;
    lb.classList.add('open');
}

function waCloseLightbox() {
    document.getElementById('waLightbox').classList.remove('open');
    document.getElementById('waLightboxImg').src = '';
}

function waUploadMediaWithProgress(formData, onProgress) {
    return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/whatsapp.php?action=inbox_send_media', true);
        xhr.withCredentials = true;
        const csrf = waGetCsrf();
        if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
        xhr.upload.onprogress = function(ev) {
            if (ev.lengthComputable && typeof onProgress === 'function') {
                onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)), ev.loaded, ev.total);
            }
        };
        xhr.onload = function() {
            let json = {};
            try { json = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
            resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json });
        };
        xhr.onerror = function() {
            resolve({ ok: false, status: 0, json: { message: 'Network upload error. Please try again.' } });
        };
        xhr.send(formData);
    });
}

function waReplaceTempBubble(tempId, realMsg, errMessage) {
    const stream = document.getElementById('waMsgStream');
    if (!stream) return;
    const tempEl = stream.querySelector(`.wa-msg-row[data-temp-id="${tempId}"]`);
    if (realMsg && realMsg.id) {
        if (tempEl) tempEl.remove();
        waAppendMessageRow(realMsg);
        stream.scrollTop = stream.scrollHeight;
        return;
    }
    if (tempEl) {
        const bubble = tempEl.querySelector('.wa-bubble-v2');
        bubble?.classList.remove('pending');
        const prog = tempEl.querySelector('.wa-upload-prog-wrap');
        if (prog) prog.remove();
        const tickSlot = tempEl.querySelector('.wa-tick-slot');
        if (tickSlot) tickSlot.innerHTML = waTickSvg('failed');
        if (errMessage && bubble) {
            const errEl = document.createElement('div');
            errEl.className = 'wa-bubble-err';
            errEl.textContent = errMessage;
            bubble.insertBefore(errEl, bubble.querySelector('.wa-bubble-foot'));
        }
    }
}

async function waInboxSendReply() {
    if (!waActiveConv || waSending) return;
    const box = document.getElementById('waReplyText');
    const msg = (box.value || '').trim();
    if (!msg && !waStagedFile) return;

    const btn = document.getElementById('waSendReplyBtn');
    const convId = Number(waActiveConv.id);
    const stream = document.getElementById('waMsgStream');
    const tempId = 'tmp_' + (++waTempSeq);
    const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (waStagedFile) {
        const fileToSend = waStagedFile;
        const sendAsDoc = Boolean(document.getElementById('waSendAsDocChk')?.checked);
        const fType = String(fileToSend.type || '').toLowerCase();
        const isImg = fType.startsWith('image/');
        const isVid = fType.startsWith('video/');
        const isAud = fType.startsWith('audio/');
        const maxCapMb = sendAsDoc ? 100 : (isImg ? 5 : (isVid || isAud) ? 16 : 100);
        if (fileToSend.size > maxCapMb * 1024 * 1024) {
            if (typeof window.showToast === 'function') {
                window.showToast(`File exceeds ${maxCapMb} MB limit. Tick "Send as Document (≤100 MB)" first.`, 'error');
            }
            return;
        }

        const fd = new FormData();
        fd.append('action', 'inbox_send_media');
        fd.append('conversation_id', String(convId));
        fd.append('caption', msg);
        if (sendAsDoc) fd.append('send_as_document', '1');
        fd.append('file', fileToSend, fileToSend.name || 'attachment');

        // Instant optimistic bubble with live upload progress bar
        waAppendMessageRow({
            _tempId: tempId,
            _showProgress: true,
            direction: 'outbound',
            sender_type: 'agent',
            body: msg || (isImg ? '📷 Photo' : isVid ? '🎥 Video' : isAud ? '🎵 Audio' : `📄 ${fileToSend.name}`),
            delivery_status: 'sending',
            created_at: nowIso,
        });
        stream.scrollTop = stream.scrollHeight;
        waClearStagedFile();
        box.value = '';
        box.style.height = 'auto';
        document.getElementById('waEmojiTray').style.display = 'none';

        waSending = true;
        btn.disabled = true;
        try {
            const out = await waUploadMediaWithProgress(fd, (pct, loaded, total) => {
                const el = stream.querySelector(`.wa-msg-row[data-temp-id="${tempId}"]`);
                if (!el) return;
                const fill = el.querySelector('.wa-upload-prog-fill');
                const lbl = el.querySelector('.wa-upload-prog-label');
                if (fill) fill.style.width = pct + '%';
                if (lbl) lbl.textContent = pct >= 99 ? 'Sending via Meta Cloud…' : `Uploading ${pct}% (${waFormatSize(loaded)} / ${waFormatSize(total)})`;
            });
            if (!out.ok || !out.json.success) {
                waReplaceTempBubble(tempId, null, out.json.message || 'Media send failed');
                if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Media send failed', 'error');
                return;
            }
            waReplaceTempBubble(tempId, out.json.message_row || null);
            if (!out.json.message_row) await waInboxOpenThread(convId, true);
            waInboxLoadList();
        } finally {
            waSending = false;
            btn.disabled = false;
        }
        return;
    }

    // Instant optimistic text bubble (0ms perceived send!)
    waAppendMessageRow({
        _tempId: tempId,
        direction: 'outbound',
        sender_type: 'agent',
        body: msg,
        delivery_status: 'sending',
        created_at: nowIso,
    });
    stream.scrollTop = stream.scrollHeight;
    box.value = '';
    box.style.height = 'auto';
    document.getElementById('waEmojiTray').style.display = 'none';

    waSending = true;
    btn.disabled = true;
    try {
        const out = await waApiCall({ action: 'inbox_reply', conversation_id: convId, message: msg });
        if (!out.ok || !out.json.success) {
            waReplaceTempBubble(tempId, null, out.json.message || 'Send failed');
            if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Send failed', 'error');
            return;
        }
        waReplaceTempBubble(tempId, out.json.message_row || null);
        if (!out.json.message_row) await waInboxOpenThread(convId, true);
        waInboxLoadList();
    } finally {
        waSending = false;
        btn.disabled = false;
    }
}

async function waInboxSendCatalog() {
    if (!waActiveConv || waSending) return;
    const btn = document.getElementById('waSendReplyBtn');
    waSending = true;
    btn.disabled = true;
    try {
        const out = await waApiCall({ action: 'send_catalog', conversation_id: waActiveConv.id });
        if (!out.ok || !out.json.success) {
            if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Could not send catalog', 'error');
            return;
        }
        if (typeof window.showToast === 'function') window.showToast('Interactive sliding category catalog sent!');
        await waInboxOpenThread(waActiveConv.id, true);
        waInboxLoadList();
    } finally {
        waSending = false;
        btn.disabled = false;
    }
}

async function waOpenCatalogModal() {
    const modal = document.getElementById('waCatalogModal');
    if (modal) modal.style.display = 'flex';
    const stat = document.getElementById('waCatalogStats');
    try {
        const res = await fetch('/api/whatsapp.php?action=catalog_status', { credentials: 'same-origin', cache: 'no-store' });
        const d = await res.json().catch(() => ({}));
        if (d.success) {
            document.getElementById('waCatalogIdInput').value = d.catalog_id || '';
            document.getElementById('waFeedXmlUrl').value = d.feed_xml_url || 'https://dt.dt-brands.workers.dev/api/whatsapp/catalog-feed.xml';
            stat.textContent = `${d.active_products} live products • ${d.categories_count} categories • ${d.native_sliding_ready ? 'Native Meta Cart LINKED (' + d.catalog_id + ')' : 'Interactive List + Photo Buttons LIVE (link Catalog ID for native cart)'}`;
        } else {
            stat.textContent = d.message || 'Could not load catalog status.';
        }
    } catch (_) {
        stat.textContent = 'Could not load catalog status.';
    }
}

async function waSaveCatalogId() {
    const cid = (document.getElementById('waCatalogIdInput')?.value || '').trim();
    const out = await waApiCall({ action: 'save_catalog_id', catalog_id: cid });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || (out.ok ? 'Saved' : 'Error'), out.ok ? undefined : 'error');
    if (out.ok) await waOpenCatalogModal();
}

async function waAutoSyncCatalogId() {
    const out = await waApiCall({ action: 'sync_catalog_id' });
    if (typeof window.showToast === 'function') window.showToast(out.json.message || (out.ok ? 'Synced!' : 'Not linked yet'), out.ok ? undefined : 'error');
    await waOpenCatalogModal();
}

async function waInboxAiDraft() {
    if (!waActiveConv) return;
    const out = await waApiCall({ action: 'inbox_ai_suggest', conversation_id: waActiveConv.id });
    if (out.ok && out.json.success) {
        const box = document.getElementById('waReplyText');
        box.value = out.json.draft_reply || '';
        waAutoGrow(box);
        if (typeof window.showToast === 'function') {
            const src = out.json.llm_used && out.json.provider ? ` via ${out.json.provider}` : '';
            window.showToast(`Grounded AI draft ready${src}.`);
        }
    } else if (typeof window.showToast === 'function') {
        window.showToast((out.json && out.json.message) || 'Could not generate draft.', 'error');
    }
}

async function waInboxClaimHuman() {
    if (!waActiveConv) return;
    const claim = Number(waActiveConv.bot_enabled) === 1;
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, claim_human: claim, release_to_bot: !claim });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxToggleOpt() {
    if (!waActiveConv) return;
    const next = waActiveConv.opt_in_status === 'opted_out' ? 'opted_in' : 'opted_out';
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, opt_in_status: next });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxToggleClosed() {
    if (!waActiveConv) return;
    const next = waActiveConv.status === 'closed' ? 'open' : 'closed';
    await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, status: next });
    await waInboxOpenThread(waActiveConv.id);
}

async function waInboxSaveNotes() {
    if (!waActiveConv) return;
    const notes = document.getElementById('waInternalNotes').value || '';
    const out = await waApiCall({ action: 'inbox_update', conversation_id: waActiveConv.id, notes });
    if (out.ok && out.json.success) {
        document.getElementById('waNotesDot').style.display = notes.trim() ? 'block' : 'none';
        if (typeof window.showToast === 'function') window.showToast('Staff note saved.');
    }
}

function waInboxOpenStartModal() {
    document.getElementById('waStartConvModal').style.display = 'flex';
}

async function waInboxCreateThread() {
    const phone = document.getElementById('waNewPhone').value.trim();
    const contact_name = document.getElementById('waNewName').value.trim();
    const opt_in_status = document.getElementById('waNewOpt').value;
    const out = await waApiCall({ action: 'inbox_start', phone, contact_name, opt_in_status });
    if (!out.ok || !out.json.success) {
        if (typeof window.showToast === 'function') window.showToast(out.json.message || 'Invalid phone', 'error');
        return;
    }
    document.getElementById('waStartConvModal').style.display = 'none';
    await waInboxLoadList();
    if (out.json.conversation?.id) await waInboxOpenThread(out.json.conversation.id);
}

// Drag & Drop media upload onto chat panel
(function initDragDrop() {
    document.addEventListener('DOMContentLoaded', function() {
        const panel = document.getElementById('waThreadPanel');
        if (!panel) return;
        let dragCounter = 0;
        panel.addEventListener('dragenter', function(e) {
            if (!waActiveConv) return;
            e.preventDefault();
            dragCounter++;
            panel.classList.add('drag-over');
        });
        panel.addEventListener('dragover', function(e) {
            if (!waActiveConv) return;
            e.preventDefault();
        });
        panel.addEventListener('dragleave', function() {
            dragCounter = Math.max(0, dragCounter - 1);
            if (!dragCounter) panel.classList.remove('drag-over');
        });
        panel.addEventListener('drop', function(e) {
            dragCounter = 0;
            panel.classList.remove('drag-over');
            if (!waActiveConv) return;
            e.preventDefault();
            const f = e.dataTransfer?.files?.[0];
            if (f) waStageFile(f);
        });
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') waCloseLightbox();
        });
    });
})();

document.addEventListener('DOMContentLoaded', async function() {
    await waInboxLoadList();
    try {
        const sp = new URLSearchParams(window.location.search);
        const ph = (sp.get('phone') || '').replace(/\D+/g, '');
        if (ph.length >= 10) {
            const norm = ph.length === 10 ? '91' + ph : ph;
            const out = await waApiCall({ action: 'inbox_start', phone: norm, opt_in_status: 'opted_in' });
            if (out.ok && out.json && out.json.conversation && out.json.conversation.id) {
                await waInboxLoadList();
                await waInboxOpenThread(out.json.conversation.id);
            }
        }
    } catch (_) {}
    // Fast adaptive real-time sync (2.5s when active, paused when hidden, instant on focus)
    let pollTick = 0;
    setInterval(function() {
        if (document.visibilityState !== 'visible') return;
        pollTick++;
        if (waActiveConv && waActiveConv.id) waInboxOpenThread(waActiveConv.id, true);
        if (pollTick % 2 === 0 || !waActiveConv) waInboxLoadList();
    }, 2500);
    document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'visible') {
            waInboxLoadList();
            if (waActiveConv && waActiveConv.id) waInboxOpenThread(waActiveConv.id, true);
        }
    });
    window.addEventListener('focus', function() {
        if (waActiveConv && waActiveConv.id) waInboxOpenThread(waActiveConv.id, true);
    });
});
</script>
</body>
</html>
