<?php
/**
 * account.php — Dedicated Ultra-Luxury Customer Account Hub
 * DT Brand's & Jai Hanuman Tex — Master Architecture Standard
 * 100% Fluid Responsive with Editorial Split-Hero Layout, Next-Gen Auth Studio,
 * Dynamic Real-Time Live Order History, and Official Shop Header/Footer Integration.
 */

require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';
require_once __DIR__ . '/src/ProductCatalog.php';

\DTBrand\Auth::initSession();
$acAuthContext = \DTBrand\Auth::resolveVerifiedUserRole();
$acUser = $acAuthContext['user'];
$acCsrf = \DTBrand\Auth::generateCsrfToken();

$page_title = "My Account — DT Brand's | Ethnic Luxury";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?php echo htmlspecialchars($page_title); ?></title>

    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">

    <!-- Google Fonts: Inter & Plus Jakarta Sans & Cinzel -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800;900&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">

    <!-- Master Brand Theme CSS -->
    <link rel="stylesheet" href="/assets/css/home.css?v=<?php echo @filemtime(__DIR__ . '/assets/css/home.css') ?: '3.2.1'; ?>">

    <style>
        :root {
            --dt-gold: #8A681F;
            --dt-gold-bright: #D4AF37;
            --dt-gold-light: #E6CA65;
            --dt-gold-pale: #FAF5E8;
            --dt-gold-border: rgba(138, 104, 31, 0.25);
            --dt-dark: #181512;
            --dt-dark-soft: #2A241E;
            --dt-text-main: #111827;
            --dt-text-sub: #4B5563;
            --dt-text-muted: #64748B;
            --dt-bg-canvas: #F8FAF9;
            --dt-white: #FFFFFF;
            --font-serif: 'Cinzel', Georgia, serif;
            --font-sans: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            --radius-lg: 16px;
            --radius-xl: 22px;
            --shadow-subtle: 0 4px 20px rgba(0,0,0,0.06);
            --shadow-gold: 0 10px 30px rgba(138,104,31,0.18);
        }

        @property --dt-border-angle {
            syntax: "<angle>";
            inherits: false;
            initial-value: 0deg;
        }
        @keyframes dtBorderRotate {
            to { --dt-border-angle: 360deg; }
        }
        @keyframes dtGoldPlatinumGlow {
            0% { box-shadow: 0 0 8px rgba(212, 175, 55, 0.35); }
            100% { box-shadow: 0 0 18px rgba(212, 175, 55, 0.65); }
        }

        html {
            min-height: 100%;
            overflow-x: hidden;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch;
        }

        body {
            font-family: var(--font-sans);
            background: radial-gradient(circle at 50% 0%, #FDFBF5 0%, #F7F3EA 45%, #F4F5F6 100%);
            color: var(--dt-text-main);
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            margin: 0;
            padding: 0 !important;
            overflow-x: hidden;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch;
        }

        .page-wrapper {
            flex: 1 0 auto;
            width: 100%;
            display: flex;
            flex-direction: column;
        }

        /* ── Main Canvas Wrapper ── */
        .ac-main-canvas {
            width: 100%;
            max-width: 1200px;
            margin: 0 auto;
            padding: clamp(14px, 3vw, 32px) clamp(14px, 3vw, 28px) clamp(28px, 4vw, 44px);
            box-sizing: border-box;
            flex: 1;
        }

        /* ── Completely Hide Floating Mobile Footer on Account Page ── */
        .shop-smart-bottom-footer,
        #shopSmartBottomFooter,
        .mf-overlay,
        #mfOverlay,
        .bottom-sheet,
        .sheet-overlay,
        #sortOverlay,
        #moreOverlay {
            display: none !important;
            visibility: hidden !important;
            pointer-events: none !important;
            opacity: 0 !important;
            height: 0 !important;
            position: absolute !important;
            top: -9999px !important;
        }

        /* ── Breadcrumb Bar ── */
        .ac-breadcrumb-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: clamp(14px, 2.5vw, 24px);
            font-size: 0.80rem;
            gap: 12px;
        }
        .ac-breadcrumb-list {
            display: flex;
            align-items: center;
            gap: 8px;
            color: var(--dt-text-muted);
            font-weight: 600;
        }
        .ac-breadcrumb-list a {
            color: var(--dt-text-muted);
            text-decoration: none;
            transition: color 0.15s ease;
        }
        .ac-breadcrumb-list a:hover {
            color: var(--dt-gold);
        }
        .ac-breadcrumb-sep {
            color: #CBD5E1;
        }
        .ac-breadcrumb-current {
            color: var(--dt-gold);
            font-weight: 700;
        }
        .ac-back-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 14px;
            border-radius: 999px;
            border: 1px solid rgba(138, 104, 31, 0.28);
            background: rgba(255, 255, 255, 0.92);
            color: var(--dt-gold);
            font-size: 0.76rem;
            font-weight: 700;
            text-decoration: none;
            box-shadow: 0 2px 8px rgba(138, 104, 31, 0.06);
            transition: all 0.2s ease;
        }
        .ac-back-btn:hover {
            background: var(--dt-gold-pale);
            border-color: var(--dt-gold);
            transform: translateY(-1px);
        }
        @media (max-width: 767px) {
            /* Shop header already renders a sticky Back-to-Home pill on mobile */
            .ac-back-btn {
                display: none;
            }
            .ac-breadcrumb-bar {
                margin-bottom: 12px;
                padding: 0 2px;
            }
        }

        /* ═══════════════════════════════════════════════════════════════════
           VIEW 1: NEXT-GEN LUXURY SPLIT AUTH EXPERIENCE (GUEST USERS)
        ═══════════════════════════════════════════════════════════════════ */
        .ac-auth-split-grid {
            display: grid;
            grid-template-columns: 1fr;
            gap: 28px;
            align-items: stretch;
            max-width: 520px;
            margin: 0 auto;
        }
        @media (min-width: 960px) {
            .ac-auth-split-grid {
                grid-template-columns: 1.05fr 1fr;
                gap: 36px;
                max-width: 100%;
                margin: 0;
            }
        }

        /* ── Left Designer E-Commerce Showcase (Hidden on Mobile, Desktop Only) ── */
        .ac-hero-showcase {
            display: none !important;
            background: linear-gradient(145deg, #FFFFFF 0%, #FAF6EE 50%, #F5EDE0 100%);
            border-radius: var(--radius-xl);
            border: 1.5px solid var(--dt-gold-border);
            padding: clamp(24px, 4vw, 36px);
            color: var(--dt-text-main);
            flex-direction: column;
            justify-content: space-between;
            position: relative;
            overflow: hidden;
            box-shadow: 0 10px 30px rgba(138,104,31,0.08);
        }
        @media (min-width: 960px) {
            .ac-hero-showcase {
                display: flex !important;
            }
        }
        .ac-hero-showcase::before {
            content: '';
            position: absolute;
            top: 0; left: 0; right: 0;
            height: 3.5px;
            background: linear-gradient(90deg, #8A681F, #D4AF37, #E6CA65, #D4AF37, #8A681F);
        }

        /* ═══════════════════════════════════════════════════════════════════
           3D LUXURY WELCOME TO DT BRAND'S — LEFT UPPER CORNER 3D DESIGN
        ═══════════════════════════════════════════════════════════════════ */
        .ac-3d-welcome-card {
            position: relative;
            background: linear-gradient(145deg, #FFFFFF 0%, #FAF6EE 50%, #F4EAD7 100%);
            border: 2px solid #D4AF37;
            border-radius: 18px;
            padding: clamp(18px, 3.2vw, 24px);
            margin-bottom: 20px;
            box-shadow:
                0 2px 0 rgba(255, 255, 255, 0.95) inset,
                0 -2px 0 #B8860B inset,
                0 8px 24px rgba(138, 104, 31, 0.16),
                0 16px 36px rgba(0, 0, 0, 0.07);
            transform: perspective(700px) rotateX(2deg) rotateY(-1deg);
            transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
            overflow: hidden;
        }
        .ac-3d-welcome-card:hover {
            transform: perspective(700px) rotateX(0deg) rotateY(0deg) translateY(-3px);
            box-shadow:
                0 2px 0 rgba(255, 255, 255, 0.95) inset,
                0 -2px 0 #D4AF37 inset,
                0 14px 32px rgba(138, 104, 31, 0.26),
                0 22px 48px rgba(0, 0, 0, 0.12);
        }
        .ac-3d-welcome-card::after {
            content: '';
            position: absolute;
            top: -50%;
            left: -120%;
            width: 70%;
            height: 200%;
            background: linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent);
            transform: rotate(25deg);
            animation: acGleamSweep 4.5s ease-in-out infinite;
            pointer-events: none;
        }
        @keyframes acGleamSweep {
            0%, 50% { left: -120%; }
            100% { left: 220%; }
        }

        /* Upper Left Corner 3D Heritage Ribbon */
        .ac-3d-corner-kicker {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 12px;
            border-radius: 20px;
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            border: 1.2px solid #D4AF37;
            color: #FAF5E8;
            font-size: 0.68rem;
            font-weight: 800;
            letter-spacing: 0.1em;
            text-transform: uppercase;
            margin-bottom: 10px;
            box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(212,175,55,0.5);
            transform: translateZ(12px);
        }
        .ac-3d-corner-kicker svg {
            color: #D4AF37;
        }

        /* 3D "WELCOME TO" Text Line */
        .ac-3d-welcome-line {
            font-family: var(--font-serif);
            font-size: clamp(1rem, 2.2vw, 1.25rem);
            font-weight: 900;
            letter-spacing: 0.18em;
            color: #8A681F;
            text-transform: uppercase;
            line-height: 1.1;
            margin: 0 0 4px 0;
            display: block;
            text-shadow:
                1px 1px 0px #FFFFFF,
                2px 2px 0px rgba(212, 175, 55, 0.45);
        }

        /* 3D "DT BRAND'S" Bold Extruded Lettering */
        .ac-3d-brand-title {
            font-family: var(--font-serif);
            font-size: clamp(1.85rem, 3.8vw, 2.5rem);
            font-weight: 900;
            letter-spacing: 0.03em;
            line-height: 1.08;
            margin: 0 0 10px 0;
            color: #181512;
            text-transform: uppercase;
            display: block;

            /* Ultra-Crisp 3D Bevel & Extrusion */
            text-shadow:
                1px 1px 0px #FFFFFF,
                2px 2px 0px #E6CA65,
                3px 3px 0px #D4AF37,
                4px 4px 0px #B8860B,
                5px 5px 0px #8A681F,
                6px 6px 1px rgba(0, 0, 0, 0.22),
                0 8px 18px rgba(138, 104, 31, 0.35);
            transform: translateZ(16px);
        }

        /* 3D Gold Accent Bar with Center Sparkling Crest */
        .ac-3d-gold-divider {
            display: flex;
            align-items: center;
            gap: 10px;
            margin: 10px 0 12px 0;
            max-width: 320px;
        }
        .ac-3d-divider-beam {
            flex: 1;
            height: 3px;
            background: linear-gradient(90deg, #8A681F 0%, #D4AF37 50%, #FAF5E8 100%);
            border-radius: 3px;
            box-shadow: 0 1px 2px rgba(0,0,0,0.15), 0 0 6px rgba(212,175,55,0.4);
        }
        .ac-3d-divider-beam.right {
            background: linear-gradient(90deg, #FAF5E8 0%, #D4AF37 50%, #8A681F 100%);
        }
        .ac-3d-crest-node {
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: linear-gradient(135deg, #FAF5E8 0%, #D4AF37 100%);
            border: 1.5px solid #8A681F;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 6px rgba(138,104,31,0.4), inset 0 1px 0 #FFFFFF;
            animation: acGemPulse 3s infinite;
        }
        @keyframes acGemPulse {
            0%, 100% { transform: scale(1); box-shadow: 0 2px 6px rgba(138,104,31,0.4); }
            50% { transform: scale(1.15); box-shadow: 0 0 14px rgba(212,175,55,0.8); }
        }

        .ac-3d-subtitle {
            font-size: 0.88rem;
            color: #475569;
            font-weight: 700;
            line-height: 1.45;
            margin: 0;
        }
        .ac-benefits-list {
            display: flex;
            flex-direction: column;
            gap: 12px;
            margin-bottom: 22px;
        }
        .ac-benefit-card {
            display: flex;
            align-items: center;
            gap: 14px;
            background: #FFFFFF;
            border: 1.2px solid rgba(138,104,31,0.2);
            border-radius: 12px;
            padding: 12px 16px;
            transition: all 0.2s ease;
            box-shadow: 0 2px 8px rgba(0,0,0,0.03);
        }
        .ac-benefit-card:hover {
            background: #FAF8F4;
            border-color: var(--dt-gold);
            transform: translateX(3px);
            box-shadow: 0 4px 14px rgba(138,104,31,0.1);
        }
        .ac-benefit-icon {
            width: 38px;
            height: 38px;
            border-radius: 10px;
            background: linear-gradient(135deg, #FAF5E8 0%, #F5ECCE 100%);
            border: 1.2px solid var(--dt-gold);
            color: var(--dt-gold);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(138,104,31,0.15);
        }
        .ac-benefit-icon svg {
            width: 18px;
            height: 18px;
            stroke: var(--dt-gold);
            stroke-width: 2.2;
            fill: none;
        }
        .ac-benefit-title {
            font-size: 0.88rem;
            font-weight: 800;
            color: #181512;
            margin-bottom: 2px;
        }
        .ac-benefit-desc {
            font-size: 0.76rem;
            color: #64748B;
            font-weight: 500;
            line-height: 1.35;
        }
        .ac-showcase-footer {
            border-top: 1px dashed var(--dt-gold-border);
            padding-top: 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 0.75rem;
            color: #64748B;
            font-weight: 600;
        }
        .ac-trust-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #16A34A;
            display: inline-block;
            margin-right: 6px;
            box-shadow: 0 0 8px #16A34A;
        }

        /* ── Right Auth Studio Card ── */
        .ac-auth-card {
            position: relative;
            background: #FFFFFF;
            border-radius: clamp(18px, 2.8vw, 22px);
            border: 1px solid rgba(184, 134, 11, 0.34);
            box-shadow:
                0 22px 50px rgba(24, 21, 18, 0.08),
                0 6px 18px rgba(138, 104, 31, 0.09),
                inset 0 1px 0 rgba(255, 255, 255, 0.9);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            width: 100%;
        }
        .ac-auth-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 3px;
            background: linear-gradient(90deg, #8A681F 0%, #D4AF37 35%, #F2DC86 50%, #D4AF37 65%, #8A681F 100%);
            z-index: 2;
        }
        .ac-auth-card-head {
            padding: clamp(18px, 3vw, 24px) clamp(16px, 3vw, 24px) clamp(14px, 2.2vw, 18px);
            border-bottom: 1px solid rgba(138, 104, 31, 0.14);
            background: linear-gradient(180deg, #FDFBF7 0%, #F7EFE0 100%);
            display: flex;
            flex-direction: column;
            gap: clamp(12px, 2.2vw, 16px);
        }
        .ac-brand-lockup {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            gap: 8px;
            width: 100%;
            padding: 2px 0;
        }
        .ac-brand-logo-container {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 2px;
        }
        .ac-brand-logo-img {
            height: clamp(46px, 6vw, 58px);
            width: auto;
            max-width: 200px;
            object-fit: contain;
            filter: drop-shadow(0 4px 10px rgba(138,104,31,0.16));
            transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.3s ease;
            display: block;
        }
        .ac-brand-logo-img:hover {
            transform: scale(1.04);
            filter: drop-shadow(0 6px 18px rgba(212,175,55,0.40));
        }
        .ac-brand-atelier-tagline {
            font-size: 0.72rem;
            font-weight: 600;
            color: #6B5B3E;
            letter-spacing: 0.03em;
            margin: 0;
        }

        /* Animated Luxury Design Under Logo */
        .ac-logo-ornament-wrap {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            width: 100%;
            max-width: 240px;
            margin: 0 auto;
            position: relative;
        }
        .ac-logo-laser-line {
            flex: 1;
            height: 2px;
            background: linear-gradient(90deg, transparent 0%, rgba(184,134,11,0.28) 30%, #D4AF37 80%, #FFF5D0 100%);
            position: relative;
            overflow: hidden;
            border-radius: 2px;
        }
        .ac-logo-laser-line.right {
            background: linear-gradient(90deg, #FFF5D0 0%, #D4AF37 20%, rgba(184,134,11,0.28) 70%, transparent 100%);
        }
        .ac-logo-laser-line::after {
            content: '';
            position: absolute;
            top: 0;
            left: -100%;
            width: 100%;
            height: 100%;
            background: linear-gradient(90deg, transparent, #FFFFFF, transparent);
            animation: acLaserBeam 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        }
        .ac-logo-center-crest {
            width: 22px;
            height: 22px;
            border-radius: 50%;
            background: linear-gradient(135deg, #FAF5E8 0%, #F5ECCE 100%);
            border: 1.2px solid #D4AF37;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 10px rgba(212,175,55,0.35);
            animation: acCrestPulse 2.8s ease-in-out infinite;
            flex-shrink: 0;
        }
        @keyframes acLaserBeam {
            0% { left: -100%; }
            50%, 100% { left: 100%; }
        }
        @keyframes acCrestPulse {
            0%, 100% { transform: scale(1); box-shadow: 0 0 6px rgba(212,175,55,0.35); }
            50% { transform: scale(1.12); box-shadow: 0 0 14px rgba(212,175,55,0.75); }
        }
        .ac-logo-sub-badge-wrap {
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .ac-portal-status-badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 0.65rem;
            font-weight: 800;
            color: #166534;
            background: rgba(220, 252, 231, 0.85);
            padding: 3.5px 11px;
            border-radius: 999px;
            border: 1px solid rgba(34, 197, 94, 0.42);
            text-transform: uppercase;
            letter-spacing: 0.07em;
            box-shadow: 0 2px 6px rgba(21,128,61,0.08);
        }
        .ac-pulse-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #16A34A;
            display: inline-block;
            box-shadow: 0 0 8px #16A34A;
            animation: dtPulseGlow 1.8s infinite;
        }
        .ac-security-badge {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-size: 0.65rem;
            font-weight: 700;
            color: #15803D;
            background: #DCFCE7;
            padding: 2.5px 8px;
            border-radius: 12px;
            border: 1px solid #86EFAC;
        }

        /* ── Segmented Gold Pill Switcher (Sign In | Create Account) ── */
        .ac-pill-switcher {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px;
            background: rgba(235, 226, 206, 0.85);
            border-radius: 999px;
            padding: 4px;
            border: 1px solid rgba(138, 104, 31, 0.2);
            box-shadow: inset 0 1px 3px rgba(90, 66, 16, 0.08);
        }
        .ac-pill-btn {
            padding: clamp(8px, 1.5vw, 10px) clamp(10px, 2vw, 16px);
            border: none;
            border-radius: 999px;
            background: transparent;
            font-family: var(--font-sans);
            font-size: clamp(0.74rem, 1.6vw, 0.80rem);
            font-weight: 800;
            color: #6B5D45;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            cursor: pointer;
            transition: all 0.24s cubic-bezier(0.34, 1.4, 0.64, 1);
            text-align: center;
            -webkit-tap-highlight-color: transparent;
        }
        .ac-pill-btn:hover:not(.active) {
            color: #2A241E;
            background: rgba(255, 255, 255, 0.45);
        }
        .ac-pill-btn.active {
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 52%, #E8CF72 100%);
            color: #181512;
            box-shadow: 0 3px 10px rgba(168, 121, 14, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.55);
        }

        /* ── Form Body & Auto-Sized Fluid Inputs ── */
        .ac-auth-card-body {
            padding: clamp(18px, 3vw, 24px);
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: clamp(12px, 2vw, 16px);
        }
        .ac-form-pane {
            display: none;
            flex-direction: column;
            gap: clamp(13px, 2vw, 16px);
            animation: acFadeIn 0.22s ease-out;
        }
        .ac-form-pane.active {
            display: flex;
        }
        @keyframes acFadeIn {
            from { opacity: 0; transform: translateY(4px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .ac-field-group {
            display: flex;
            flex-direction: column;
            gap: 5px;
            position: relative;
        }
        .ac-field-label {
            font-size: clamp(0.78rem, 1.6vw, 0.82rem);
            font-weight: 700;
            color: #1F2937;
            letter-spacing: -0.01em;
            text-transform: none;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .ac-field-label-text {
            display: inline-flex;
            align-items: center;
            gap: 2px;
        }
        .ac-field-label .req {
            color: #DC2626;
            font-weight: 800;
            margin-left: 2px;
        }

        .ac-input-wrapper {
            position: relative;
            width: 100%;
            display: flex;
            align-items: center;
        }
        .ac-input-icon {
            position: absolute;
            left: 13px;
            width: 16px;
            height: 16px;
            stroke: #9A772A;
            stroke-width: 2.1;
            fill: none;
            pointer-events: none;
            opacity: 0.85;
            transition: stroke 0.2s ease, opacity 0.2s ease, transform 0.2s ease;
        }
        .ac-input-wrapper:focus-within .ac-input-icon {
            stroke: #8A681F;
            opacity: 1;
            transform: scale(1.05);
        }
        .ac-text-input {
            width: 100%;
            height: clamp(42px, 4.6vw, 46px);
            border-radius: 10px;
            border: 1.5px solid #D5DBE3;
            background: #FAFBFD;
            padding: 0 14px 0 39px;
            font-family: var(--font-sans);
            font-size: clamp(0.84rem, 1.8vw, 0.90rem);
            font-weight: 600;
            color: var(--dt-text-main);
            outline: none;
            transition: border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;
            box-sizing: border-box;
        }
        .ac-text-input::placeholder {
            color: #94A3B8;
            font-weight: 500;
        }
        .ac-text-input.has-toggle {
            padding-right: 42px;
        }
        .ac-text-input.no-icon {
            padding-left: 13px;
        }
        .ac-text-input:focus {
            outline: none !important;
            border-color: #B8860B !important;
            background: #FFFFFF !important;
            box-shadow: 0 0 0 3.5px rgba(212, 175, 55, 0.16), 0 2px 8px rgba(138, 104, 31, 0.08) !important;
            color: #111827 !important;
        }

        .ac-pwd-toggle {
            position: absolute;
            right: 8px;
            width: 32px;
            height: 32px;
            border-radius: 8px;
            background: transparent;
            border: none;
            cursor: pointer;
            color: var(--dt-text-muted);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
            transition: background-color 0.15s ease, color 0.15s ease;
        }
        .ac-pwd-toggle:hover {
            background: #F1ECE1;
            color: var(--dt-gold);
        }
        .ac-pwd-toggle svg {
            width: 16px;
            height: 16px;
            stroke: currentColor;
            stroke-width: 2;
            fill: none;
        }

        /* ── Login Footer & Forgot Password / Quick Switch Links ── */
        .ac-login-footer-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 2px;
            padding: 2px 0;
        }
        .ac-forgot-link {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 0.78rem;
            font-weight: 700;
            color: #8A681F;
            text-decoration: none;
            padding: 4px 8px;
            margin-left: -8px;
            border-radius: 8px;
            transition: all 0.2s cubic-bezier(0.34, 1.25, 0.64, 1);
        }
        .ac-forgot-link:hover {
            color: #5A4210;
            background: #FAF5E8;
        }
        .ac-forgot-link svg {
            stroke: #8A681F;
            transition: transform 0.2s ease;
        }
        .ac-forgot-link:hover svg {
            stroke: #5A4210;
            transform: rotate(-15deg);
        }
        .ac-switch-hint-btn {
            background: none;
            border: none;
            padding: 4px 0;
            font-family: var(--font-sans);
            font-size: 0.76rem;
            font-weight: 700;
            color: #475569;
            cursor: pointer;
            transition: color 0.15s ease;
        }
        .ac-switch-hint-btn span {
            color: #8A681F;
            text-decoration: underline;
            text-underline-offset: 3px;
        }
        .ac-switch-hint-btn:hover span {
            color: #5A4210;
        }

        /* ── Country Flag Dropdown ── */
        /* ── Master Luxury Country & State Dropdown ── */
        .ac-custom-select {
            position: relative;
            width: 100%;
        }
        .ac-select-trigger {
            width: 100%;
            height: clamp(40px, 4.5vw, 44px);
            border: 1.5px solid #D5D9E0;
            border-radius: 8px;
            padding: 0 12px;
            background: #FFFFFF;
            color: var(--dt-text-main);
            font-size: clamp(0.84rem, 1.8vw, 0.88rem);
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: space-between;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.34, 1.25, 0.64, 1);
            box-sizing: border-box;
            user-select: none;
        }
        .ac-select-trigger:hover, .ac-custom-select.active .ac-select-trigger {
            border-color: var(--dt-gold);
            box-shadow: 0 0 0 3px rgba(138,104,31,0.14);
        }
        .ac-custom-select.active .ac-select-trigger svg {
            transform: rotate(180deg);
        }
        .ac-select-trigger svg {
            transition: transform 0.2s ease;
        }
        .ac-select-menu {
            position: absolute;
            top: calc(100% + 4px);
            left: 0;
            right: 0;
            background: #FFFFFF;
            border: 1.5px solid var(--dt-gold);
            border-radius: 10px;
            box-shadow: 0 12px 32px rgba(138,104,31,0.18), 0 4px 12px rgba(0,0,0,0.10);
            max-height: 280px;
            z-index: 1050;
            display: none;
            flex-direction: column;
            overflow: hidden;
            animation: acDropFade 0.2s cubic-bezier(0.34, 1.25, 0.64, 1);
        }
        @keyframes acDropFade {
            from { opacity: 0; transform: translateY(-4px) scale(0.98); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .ac-custom-select.active .ac-select-menu {
            display: flex;
        }
        .ac-select-search {
            padding: 8px 10px;
            background: #FAF8F4;
            border-bottom: 1px solid var(--dt-gold-border);
        }
        .ac-search-input-wrap {
            position: relative;
            display: flex;
            align-items: center;
            width: 100%;
        }
        .ac-search-input-wrap svg {
            position: absolute;
            left: 9px;
            pointer-events: none;
        }
        .ac-select-search input {
            width: 100%;
            height: 34px;
            border: 1.2px solid #CBD5E1;
            border-radius: 6px;
            padding: 0 8px 0 30px;
            font-size: 0.82rem;
            font-weight: 600;
            font-family: var(--font-sans);
            color: #111827;
            outline: none;
            box-sizing: border-box;
            background: #FFFFFF;
            transition: all 0.2s ease;
        }
        .ac-select-search input:focus {
            border-color: var(--dt-gold);
            box-shadow: 0 0 0 2.5px rgba(138,104,31,0.15);
        }
        .ac-select-options {
            overflow-y: auto;
            flex: 1;
            max-height: 220px;
            scrollbar-width: thin;
            scrollbar-color: var(--dt-gold-border) #FAF8F4;
        }
        .ac-select-options::-webkit-scrollbar {
            width: 5px;
        }
        .ac-select-options::-webkit-scrollbar-thumb {
            background: var(--dt-gold);
            border-radius: 4px;
        }
        .ac-select-option {
            padding: 9px 12px;
            font-size: 0.83rem;
            font-weight: 600;
            color: #1F2937;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            transition: background 0.15s ease, color 0.15s ease;
            border-bottom: 1px solid #F1F5F9;
        }
        .ac-select-option:last-child {
            border-bottom: none;
        }
        .ac-select-option:hover {
            background: #FAF5E8;
            color: #705114;
        }
        .ac-select-option.selected {
            background: #FAF5E8;
            color: #8A681F;
            font-weight: 800;
        }
        .ac-opt-left {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .ac-opt-name {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .ac-opt-right {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-shrink: 0;
        }
        .ac-dial-pill {
            font-size: 0.72rem;
            font-weight: 800;
            color: var(--dt-gold);
            background: #FFFFFF;
            border: 1px solid var(--dt-gold-border);
            padding: 1.5px 6px;
            border-radius: 4px;
            letter-spacing: 0.01em;
        }
        .ac-flag-img {
            width: 22px;
            height: 15px;
            border-radius: 2px;
            object-fit: cover;
            border: 1px solid rgba(0,0,0,0.12);
            flex-shrink: 0;
        }

        /* ── WhatsApp Phone Input Group ── */
        .ac-phone-input-group {
            display: flex;
            border: 1.5px solid #D5D9E0;
            border-radius: 8px;
            overflow: hidden;
            background: #FFFFFF;
            transition: all 0.2s ease;
        }
        .ac-phone-input-group:focus-within {
            border-color: var(--dt-gold);
            box-shadow: 0 0 0 3px rgba(138,104,31,0.15);
        }
        .ac-phone-prefix {
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 0 10px;
            background: #FAF5E8;
            border-right: 1.5px solid #E2DFD7;
            font-size: 0.82rem;
            font-weight: 800;
            color: var(--dt-gold);
            user-select: none;
            flex-shrink: 0;
            height: clamp(40px, 4.5vw, 44px);
        }
        .ac-phone-input {
            flex: 1;
            height: clamp(40px, 4.5vw, 44px);
            border: none;
            outline: none;
            padding: 0 12px;
            font-family: var(--font-sans);
            font-size: clamp(0.84rem, 1.8vw, 0.90rem);
            font-weight: 600;
            color: var(--dt-text-main);
            width: 100%;
            background: transparent;
        }

        /* ── Role Selection Master Luxury Cards ── */
        .ac-role-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
        }
        .ac-role-card {
            position: relative;
            border: 1.5px solid #D5D9E0;
            background: #FFFFFF;
            border-radius: 10px;
            padding: 10px 6px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 5px;
            cursor: pointer;
            transition: all 0.22s cubic-bezier(0.34, 1.25, 0.64, 1);
            text-align: center;
            user-select: none;
            box-shadow: 0 1px 3px rgba(0,0,0,0.04);
            min-height: 72px;
        }
        .ac-role-card:hover {
            border-color: var(--dt-gold);
            background: #FAF8F4;
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(138,104,31,0.12);
        }
        .ac-role-card.active {
            border: 2px solid #8A681F !important;
            background: linear-gradient(135deg, #FAF5E8 0%, #FFFDF8 100%) !important;
            box-shadow: 0 6px 16px rgba(138,104,31,0.22), inset 0 0 0 1px #D4AF37 !important;
            transform: translateY(-2px);
        }
        .ac-role-check {
            position: absolute;
            top: -6px;
            right: -6px;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background: linear-gradient(135deg, #15803D 0%, #16A34A 100%);
            border: 1.5px solid #FFFFFF;
            box-shadow: 0 2px 5px rgba(21,128,61,0.35);
            display: none;
            align-items: center;
            justify-content: center;
            z-index: 2;
        }
        .ac-role-card.active .ac-role-check {
            display: flex;
            animation: dtPopIn 0.25s cubic-bezier(0.34, 1.5, 0.64, 1);
        }
        @keyframes dtPopIn {
            0% { transform: scale(0); }
            100% { transform: scale(1); }
        }
        .ac-role-icon {
            width: 32px;
            height: 32px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: transform 0.2s ease;
        }
        .ac-role-card:hover .ac-role-icon, .ac-role-card.active .ac-role-icon {
            transform: scale(1.10);
        }
        .ac-role-icon.blue-icon {
            background: #EFF6FF;
            color: #1D4ED8;
            border: 1px solid rgba(29,78,216,0.18);
        }
        .ac-role-icon.amber-icon {
            background: #FEF3C7;
            color: #B45309;
            border: 1px solid rgba(180,83,9,0.20);
        }
        .ac-role-icon.emerald-icon {
            background: #DCFCE7;
            color: #15803D;
            border: 1px solid rgba(21,128,61,0.20);
        }
        .ac-role-icon svg {
            width: 18px;
            height: 18px;
            stroke-width: 2.2;
        }
        .ac-role-name {
            font-size: 0.82rem;
            font-weight: 800;
            color: #1F2937;
            letter-spacing: -0.01em;
            line-height: 1.1;
            transition: color 0.2s ease;
        }
        .ac-role-card.active .ac-role-name {
            color: #705114;
            font-weight: 900;
        }
        .ac-role-sub {
            font-size: 0.66rem;
            font-weight: 600;
            color: #64748B;
            line-height: 1;
        }
        .ac-role-card.active .ac-role-sub {
            color: #8A681F;
            font-weight: 700;
        }

        /* ── 100% Styled Master Primary Button ── */
        .dt-btn-gold {
            width: 100%;
            height: clamp(44px, 5vw, 48px);
            border-radius: 10px;
            border: 1px solid rgba(138, 104, 31, 0.72);
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 48%, #EAD074 100%);
            color: #181512;
            font-family: var(--font-sans);
            font-size: clamp(0.86rem, 1.8vw, 0.90rem);
            font-weight: 800;
            letter-spacing: 0.01em;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            box-shadow: inset 0 1px 0 rgba(255,255,255,0.55), 0 4px 14px rgba(184,134,11,0.28);
            transition: all 0.22s cubic-bezier(0.34, 1.35, 0.64, 1);
            text-decoration: none;
        }
        .dt-btn-gold:hover {
            background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F2DB83 100%);
            transform: translateY(-1.5px);
            box-shadow: inset 0 1px 0 rgba(255,255,255,0.65), 0 8px 20px rgba(184,134,11,0.38);
        }
        .dt-btn-gold:active {
            transform: translateY(0) scale(0.99);
        }
        .dt-btn-emerald {
            width: 100%;
            height: 44px;
            border-radius: 10px;
            border: 1px solid #15803D;
            background: linear-gradient(135deg, #15803D 0%, #16A34A 100%);
            color: #FFFFFF;
            font-family: var(--font-sans);
            font-size: 0.86rem;
            font-weight: 800;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            box-shadow: 0 2px 8px rgba(21,128,61,0.3);
            transition: all 0.2s ease;
            text-decoration: none;
        }
        .dt-btn-emerald:hover {
            background: linear-gradient(135deg, #166534 0%, #15803D 100%);
            transform: translateY(-1px);
            box-shadow: 0 4px 14px rgba(21,128,61,0.42);
        }

        /* ── Master Luxury Profile Selection Tiles (Step 1) ── */
        .ac-choice-pane-header {
            text-align: center;
            margin-bottom: 2px;
        }
        .ac-choice-pane-title {
            font-family: var(--font-serif);
            font-size: clamp(1rem, 2.2vw, 1.12rem);
            font-weight: 800;
            color: #181512;
            margin: 0 0 4px 0;
            letter-spacing: 0.01em;
        }
        .ac-choice-pane-sub {
            font-size: 0.78rem;
            color: #64748B;
            margin: 0;
            font-weight: 500;
            line-height: 1.4;
        }
        .ac-choice-pane-wrap {
            display: flex;
            flex-direction: column;
            gap: 12px;
            padding: 2px 0;
        }
        .ac-profile-tile {
            position: relative;
            display: flex;
            align-items: center;
            gap: 13px;
            padding: 15px 15px 15px 18px;
            background: linear-gradient(135deg, #FFFFFF 0%, #FDFCF9 100%);
            border: 1.5px solid rgba(138, 104, 31, 0.26);
            border-radius: 14px;
            cursor: pointer;
            text-align: left;
            transition: all 0.22s cubic-bezier(0.34, 1.25, 0.64, 1);
            overflow: hidden;
            box-shadow: 0 3px 12px rgba(138, 104, 31, 0.06);
            user-select: none;
            -webkit-tap-highlight-color: transparent;
        }
        .ac-profile-tile:hover {
            border-color: var(--dt-gold);
            transform: translateY(-2px);
            box-shadow: 0 8px 24px rgba(138,104,31,0.16);
            background: linear-gradient(135deg, #FFFFFF 0%, #FAF5EA 100%);
        }
        .ac-profile-tile:active {
            transform: translateY(0) scale(0.99);
        }
        .ac-profile-tile.business-tile {
            border-color: rgba(30, 41, 59, 0.22);
            background: linear-gradient(135deg, #FFFFFF 0%, #F8FAFC 100%);
            box-shadow: 0 3px 12px rgba(15, 23, 42, 0.05);
        }
        .ac-profile-tile.business-tile:hover {
            border-color: #1E293B;
            box-shadow: 0 8px 24px rgba(15,23,42,0.13);
            background: linear-gradient(135deg, #FFFFFF 0%, #F1F5F9 100%);
        }
        .ac-tile-accent {
            position: absolute;
            left: 0;
            top: 0;
            bottom: 0;
            width: 4px;
        }
        .ac-tile-accent.gold-accent {
            background: linear-gradient(180deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
        }
        .ac-tile-accent.dark-accent {
            background: linear-gradient(180deg, #1E293B 0%, #334155 50%, #D4AF37 100%);
        }
        .ac-tile-icon-wrap {
            width: 46px;
            height: 46px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: all 0.2s ease;
        }
        .ac-tile-icon-wrap.gold-icon-wrap {
            background: linear-gradient(135deg, #FAF5E8 0%, #F4E7C1 100%);
            border: 1.2px solid rgba(184, 134, 11, 0.55);
            color: var(--dt-gold);
            box-shadow: 0 3px 8px rgba(138,104,31,0.14);
        }
        .ac-tile-icon-wrap.dark-icon-wrap {
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            border: 1.2px solid rgba(212, 175, 55, 0.55);
            color: #EED479;
            box-shadow: 0 3px 8px rgba(15,23,42,0.20);
        }
        .ac-profile-tile:hover .ac-tile-icon-wrap.gold-icon-wrap {
            transform: scale(1.06);
            border-color: #8A681F;
        }
        .ac-profile-tile:hover .ac-tile-icon-wrap.dark-icon-wrap {
            transform: scale(1.06);
            border-color: #D4AF37;
        }
        .ac-tile-content {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .ac-tile-top-line {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .ac-tile-title {
            font-size: clamp(0.92rem, 2.2vw, 1rem);
            font-weight: 800;
            color: #111827;
            letter-spacing: -0.015em;
            white-space: nowrap;
        }
        .ac-tile-badge {
            font-size: 0.60rem;
            font-weight: 800;
            padding: 2px 7px;
            border-radius: 999px;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            white-space: nowrap;
        }
        .ac-tile-badge.gold-badge {
            color: #166534;
            background: #DCFCE7;
            border: 1px solid #86EFAC;
        }
        .ac-tile-badge.blue-badge {
            color: #1E40AF;
            background: #EFF6FF;
            border: 1px solid #BFDBFE;
        }
        .ac-tile-desc {
            font-size: clamp(0.72rem, 1.6vw, 0.76rem);
            color: #64748B;
            font-weight: 500;
            line-height: 1.38;
        }
        .ac-tile-perks {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 5px;
            margin-top: 2px;
        }
        .ac-tile-perk-pill {
            font-size: 0.64rem;
            font-weight: 700;
            color: #6B5B3E;
            background: #FAF5E8;
            border: 1px solid rgba(138, 104, 31, 0.18);
            padding: 1.5px 6px;
            border-radius: 5px;
        }
        .business-tile .ac-tile-perk-pill {
            color: #334155;
            background: #F1F5F9;
            border-color: #CBD5E1;
        }
        .ac-tile-arrow-btn {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: all 0.2s cubic-bezier(0.34, 1.25, 0.64, 1);
        }
        .ac-tile-arrow-btn.gold-arrow-btn {
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 100%);
            color: #111827;
            box-shadow: 0 2px 6px rgba(184,134,11,0.30);
        }
        .ac-tile-arrow-btn.dark-arrow-btn {
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            color: #FAF5E8;
            border: 1px solid #334155;
            box-shadow: 0 2px 6px rgba(0,0,0,0.25);
        }
        .ac-profile-tile:hover .ac-tile-arrow-btn {
            transform: translateX(4px);
        }

        /* Dark Obsidian Master Button for Business Card */
        .dt-btn-dark {
            width: 100%;
            height: clamp(42px, 4.8vw, 46px);
            border-radius: 8px;
            border: 1.2px solid #334155;
            background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
            color: #FAF5E8;
            font-family: var(--font-sans);
            font-size: clamp(0.84rem, 1.8vw, 0.88rem);
            font-weight: 800;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.25);
            transition: all 0.2s ease;
            text-decoration: none;
        }
        .dt-btn-dark:hover {
            border-color: #D4AF37;
            transform: translateY(-1px);
            box-shadow: 0 4px 14px rgba(0,0,0,0.35);
        }

        /* ── Profile Indicator in Active Form ── */
        .ac-flow-indicator {
            background: #FAF8F4;
            border: 1px solid var(--dt-gold-border);
            border-radius: 9px;
            padding: 8px 12px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 4px;
        }
        .ac-flow-info {
            display: flex;
            flex-direction: column;
            gap: 1px;
            text-align: left;
        }
        .ac-flow-tag {
            font-size: 0.80rem;
            font-weight: 800;
            color: #111827;
        }
        .ac-flow-sub {
            font-size: 0.68rem;
            color: #64748B;
            font-weight: 600;
        }
        .ac-flow-change-btn {
            background: #FFFFFF;
            border: 1px solid var(--dt-gold);
            color: var(--dt-gold);
            font-family: var(--font-sans);
            font-size: 0.72rem;
            font-weight: 800;
            padding: 4px 9px;
            border-radius: 6px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            transition: all 0.15s ease;
            flex-shrink: 0;
        }
        .ac-flow-change-btn:hover {
            background: var(--dt-gold-pale);
            color: #5A4210;
        }

        /* ── Luxury Security & Trust Footer Bar inside Auth Card ── */
        .ac-auth-card-footer {
            background: linear-gradient(180deg, #FAF8F4 0%, #F5ECCE 100%);
            border-top: 1.5px solid #F1ECE1;
            padding: clamp(14px, 2.5vw, 18px) clamp(16px, 3vw, 22px);
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .ac-sec-headline-strip {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding-bottom: 10px;
            border-bottom: 1px dashed rgba(138, 104, 31, 0.25);
            flex-wrap: wrap;
        }

        .ac-sec-title-wrap {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .ac-sec-shield-icon {
            width: 26px;
            height: 26px;
            border-radius: 7px;
            background: #DCFCE7;
            border: 1px solid #86EFAC;
            color: #15803D;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(21,128,61,0.15);
        }

        .ac-sec-title-text {
            font-size: clamp(0.78rem, 1.8vw, 0.84rem);
            font-weight: 800;
            color: #111827;
            letter-spacing: -0.01em;
            line-height: 1.25;
        }

        .ac-sec-subtitle-text {
            font-size: 0.67rem;
            color: #64748B;
            font-weight: 600;
            line-height: 1.2;
        }

        .ac-sec-live-badge {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 0.65rem;
            font-weight: 800;
            color: #15803D;
            background: #DCFCE7;
            padding: 3px 8px;
            border-radius: 12px;
            border: 1px solid #86EFAC;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }

        .ac-pulse-dot {
            width: 6.5px;
            height: 6.5px;
            border-radius: 50%;
            background: #16A34A;
            box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.7);
            animation: acSecPulse 1.8s infinite;
        }

        @keyframes acSecPulse {
            0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.7); }
            70% { transform: scale(1.2); box-shadow: 0 0 0 6px rgba(22, 163, 74, 0); }
            100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(22, 163, 74, 0); }
        }

        /* 4-Item Security Micro Grid */
        .ac-sec-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 8px;
        }
        @media (max-width: 350px) {
            .ac-sec-grid {
                grid-template-columns: 1fr;
            }
        }

        .ac-sec-item {
            display: flex;
            align-items: center;
            gap: 8px;
            background: #FFFFFF;
            border: 1px solid rgba(138, 104, 31, 0.2);
            border-radius: 8px;
            padding: 7px 10px;
            transition: all 0.2s ease;
            box-shadow: 0 1px 4px rgba(0,0,0,0.02);
            cursor: pointer;
            text-decoration: none;
            user-select: none;
        }
        .ac-sec-item:hover {
            border-color: var(--dt-gold);
            background: #FAF5E8;
            transform: translateY(-1px);
            box-shadow: 0 3px 10px rgba(138,104,31,0.12);
        }

        .ac-sec-item-icon {
            width: 24px;
            height: 24px;
            border-radius: 6px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .ac-sec-item-icon.gold {
            background: #FAF5E8;
            border: 1px solid #D4AF37;
            color: #8A681F;
        }
        .ac-sec-item-icon.green {
            background: #DCFCE7;
            border: 1px solid #86EFAC;
            color: #15803D;
        }
        .ac-sec-item-icon.blue {
            background: #EFF6FF;
            border: 1px solid #BFDBFE;
            color: #1D4ED8;
        }
        .ac-sec-item-icon.amber {
            background: #FEF3C7;
            border: 1px solid #FCD34D;
            color: #B45309;
        }

        .ac-sec-item-text {
            display: flex;
            flex-direction: column;
            min-width: 0;
        }
        .ac-sec-item-title {
            font-size: 0.74rem;
            font-weight: 800;
            color: #111827;
            line-height: 1.2;
        }
        .ac-sec-item-desc {
            font-size: 0.64rem;
            color: #64748B;
            font-weight: 600;
            line-height: 1.2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        /* Policy & Trust Links Row */
        .ac-policy-row {
            display: flex;
            align-items: center;
            justify-content: center;
            flex-wrap: wrap;
            gap: 6px 10px;
            padding-top: 8px;
            border-top: 1px dashed rgba(138, 104, 31, 0.20);
        }
        .ac-policy-link {
            font-size: 0.70rem;
            font-weight: 700;
            color: #705114;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 3.5px 9px;
            border-radius: 12px;
            background: #FFFFFF;
            border: 1px solid rgba(138,104,31,0.25);
            transition: all 0.18s ease;
            cursor: pointer;
        }
        .ac-policy-link:hover {
            background: linear-gradient(135deg, #FAF5E8 0%, #F5ECCE 100%);
            border-color: #8A681F;
            color: #111827;
            transform: translateY(-1px);
            box-shadow: 0 2px 8px rgba(138,104,31,0.15);
        }
        .ac-policy-link svg {
            width: 12px;
            height: 12px;
            stroke: currentColor;
            stroke-width: 2.2;
            fill: none;
        }

        /* ── Interactive Quick View Policy Modal ── */
        .ac-modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(15, 23, 42, 0.65);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            z-index: 99999;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 16px;
            animation: acModalFade 0.2s ease-out;
        }
        .ac-modal-overlay.active {
            display: flex;
        }
        @keyframes acModalFade {
            from { opacity: 0; }
            to { opacity: 1; }
        }

        .ac-policy-modal-card {
            background: #FFFFFF;
            border: 1.5px solid var(--dt-gold);
            border-radius: 18px;
            width: 100%;
            max-width: 540px;
            max-height: 85vh;
            display: flex;
            flex-direction: column;
            box-shadow: 0 20px 50px rgba(0,0,0,0.30), 0 0 0 1px rgba(255,255,255,0.6) inset;
            animation: acModalScale 0.25s cubic-bezier(0.34, 1.35, 0.64, 1);
            overflow: hidden;
        }
        @keyframes acModalScale {
            from { transform: scale(0.92); opacity: 0; }
            to { transform: scale(1); opacity: 1; }
        }

        .ac-policy-modal-head {
            padding: 14px 18px;
            background: linear-gradient(135deg, #FAF8F4 0%, #F5ECCE 100%);
            border-bottom: 1.5px solid rgba(138,104,31,0.25);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        }
        .ac-policy-modal-title-wrap {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .ac-policy-modal-icon {
            width: 32px;
            height: 32px;
            border-radius: 8px;
            background: #FFFFFF;
            border: 1.2px solid var(--dt-gold);
            color: var(--dt-gold);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(138,104,31,0.15);
        }
        .ac-policy-modal-title {
            font-family: var(--font-sans);
            font-size: 0.96rem;
            font-weight: 800;
            color: #111827;
            margin: 0;
            letter-spacing: -0.015em;
        }
        .ac-policy-close-btn {
            width: 30px;
            height: 30px;
            border-radius: 50%;
            background: #FFFFFF;
            border: 1px solid rgba(138,104,31,0.3);
            color: #64748B;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.18s ease;
            flex-shrink: 0;
        }
        .ac-policy-close-btn:hover {
            background: #DC2626;
            border-color: #DC2626;
            color: #FFFFFF;
            transform: rotate(90deg);
        }

        .ac-policy-modal-body {
            padding: 18px 20px;
            overflow-y: auto;
            color: #334155;
            font-size: 0.83rem;
            line-height: 1.55;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .ac-policy-modal-foot {
            padding: 12px 18px;
            background: #FAF8F4;
            border-top: 1px solid #F1ECE1;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
        }

        /* ═══════════════════════════════════════════════════════════════════
           VIEW 2: LOGGED-IN CUSTOMER DASHBOARD
        ═══════════════════════════════════════════════════════════════════ */
        .ac-dashboard-wrap {
            display: none;
            flex-direction: column;
            gap: 24px;
        }
        .ac-dashboard-wrap.active {
            display: flex;
        }

        .ac-profile-card {
            background: linear-gradient(145deg, #181512 0%, #2A241E 60%, #15120E 100%);
            border-radius: var(--radius-xl);
            border: 1.5px solid var(--dt-gold);
            padding: clamp(20px, 4vw, 32px);
            color: #FFFFFF;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 20px;
            box-shadow: 0 12px 36px rgba(0,0,0,0.18);
            position: relative;
            overflow: hidden;
        }
        .ac-profile-left {
            display: flex;
            align-items: center;
            gap: 16px;
        }
        .ac-avatar-ring {
            width: clamp(56px, 10vw, 72px);
            height: clamp(56px, 10vw, 72px);
            border-radius: 50%;
            background: linear-gradient(135deg, #B8860B 0%, #D4AF37 100%);
            color: #111827;
            font-family: var(--font-serif);
            font-size: clamp(1.4rem, 3.5vw, 1.8rem);
            font-weight: 800;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 2px solid #FFFFFF;
            box-shadow: 0 4px 16px rgba(184,134,11,0.4);
            flex-shrink: 0;
        }
        .ac-profile-name {
            font-family: var(--font-serif);
            font-size: clamp(1.2rem, 3.5vw, 1.5rem);
            font-weight: 800;
            color: #FAF5E8;
            margin: 0 0 4px 0;
        }
        .ac-profile-phone {
            font-size: 0.85rem;
            color: #D6CCA8;
            font-weight: 600;
        }
        .ac-tier-badge {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 3px 10px;
            border-radius: 12px;
            background: rgba(212, 175, 55, 0.2);
            border: 1px solid var(--dt-gold-bright);
            color: #E6CA65;
            font-size: 0.7rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            margin-top: 6px;
        }
        .ac-logout-btn {
            padding: 8px 18px;
            border-radius: 20px;
            border: 1.2px solid rgba(255,255,255,0.4);
            background: rgba(255,255,255,0.08);
            color: #FFFFFF;
            font-size: 0.78rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        .ac-logout-btn:hover {
            background: #DC2626;
            border-color: #DC2626;
        }

        /* Dashboard Grid */
        .ac-dash-grid {
            display: grid;
            grid-template-columns: 1fr;
            gap: 24px;
        }
        @media (min-width: 900px) {
            .ac-dash-grid {
                grid-template-columns: 2fr 1fr;
            }
        }

        .ac-card-panel {
            background: #FFFFFF;
            border: 1.5px solid var(--dt-gold-border);
            border-radius: var(--radius-lg);
            padding: clamp(18px, 3.5vw, 24px);
            box-shadow: var(--shadow-subtle);
        }
        .ac-card-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-bottom: 14px;
            margin-bottom: 18px;
            border-bottom: 1.5px dashed var(--dt-gold-border);
        }
        .ac-card-title {
            font-family: var(--font-serif);
            font-size: 1.1rem;
            font-weight: 800;
            color: var(--dt-gold);
            display: flex;
            align-items: center;
            gap: 8px;
            margin: 0;
        }
        .ac-card-title svg {
            width: 18px;
            height: 18px;
            stroke: currentColor;
            stroke-width: 2.2;
            fill: none;
        }

        /* Order Box Styling */
        .order-box {
            background: #FAF8F4;
            border: 1.2px solid #E2DFD7;
            border-radius: 12px;
            padding: 16px;
            margin-bottom: 14px;
            transition: all 0.2s ease;
        }
        .order-box:hover {
            border-color: var(--dt-gold);
            background: #FFFFFF;
            box-shadow: 0 4px 14px rgba(138,104,31,0.08);
        }
        .order-top {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 10px;
            border-bottom: 1px solid #EAE6DC;
            margin-bottom: 12px;
        }
        .order-id {
            font-family: var(--font-serif);
            font-size: 0.95rem;
            font-weight: 800;
            color: #111827;
        }
        .order-status-badge {
            padding: 3px 10px;
            border-radius: 14px;
            font-size: 0.68rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .status-pending { background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; }
        .status-confirmed { background: #EFF6FF; color: #1E40AF; border: 1px solid #BFDBFE; }
        .status-processing { background: #FFF3E0; color: #E65100; border: 1px solid #FFE082; }
        .status-packed { background: #FAF5E8; color: #8A681F; border: 1px solid #D4AF37; }
        .status-shipped { background: #F0FDF4; color: #166534; border: 1px solid #BBF7D0; }
        .status-out-for-delivery, .status-out_for_delivery { background: #EEF2FF; color: #3730A3; border: 1px solid #C7D2FE; }
        .status-delivered { background: #E8F5E9; color: #2E7D32; border: 1px solid #A5D6A7; }
        .status-cancelled { background: #FEF2F2; color: #991B1B; border: 1px solid #FECACA; }
        .status-refunded { background: #F5F3FF; color: #5B21B6; border: 1px solid #DDD6FE; }

        .order-thumb {
            width: 48px;
            height: 62px;
            aspect-ratio: 3 / 4;
            border-radius: 6px;
            object-fit: cover;
            border: 1px solid #E2DFD7;
        }

        /* Stat tiles */
        .ac-stat-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
            margin-bottom: 20px;
        }
        .ac-stat-card {
            background: #FFFFFF;
            border: 1.5px solid var(--dt-gold-border);
            border-radius: 12px;
            padding: 16px;
            text-align: center;
            text-decoration: none;
            color: var(--dt-text-main);
            transition: all 0.2s ease;
        }
        .ac-stat-card:hover {
            border-color: var(--dt-gold);
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(138,104,31,0.12);
        }
        .ac-stat-num {
            font-family: var(--font-serif);
            font-size: 1.6rem;
            font-weight: 800;
            color: var(--dt-gold);
            margin-bottom: 2px;
        }
        .ac-stat-lbl {
            font-size: 0.76rem;
            font-weight: 700;
            color: var(--dt-text-muted);
            text-transform: uppercase;
        }

        /* ═══════════════════════════════════════════════════════════════════
           SEAMLESS 3D MASTER TYPOGRAPHY FOR "WELCOME TO DT BRAND'S"
        ═══════════════════════════════════════════════════════════════════ */
        .ac-hero-showcase .ac-3d-welcome-card {
            position: relative !important;
            background: transparent !important;
            border: none !important;
            border-radius: 0 !important;
            padding: 0 0 16px 0 !important;
            margin-bottom: 18px !important;
            box-shadow: none !important;
            transform: none !important;
            overflow: visible !important;
            display: block !important;
        }
        .ac-hero-showcase .ac-3d-welcome-card:hover {
            transform: none !important;
            box-shadow: none !important;
        }
        .ac-hero-showcase .ac-3d-welcome-card::after {
            display: none !important;
        }

        .ac-hero-showcase .ac-3d-corner-kicker {
            display: inline-flex !important;
            align-items: center !important;
            gap: 6px !important;
            padding: 3.5px 12px !important;
            border-radius: 20px !important;
            background: #FAF5E8 !important;
            border: 1.2px solid var(--dt-gold) !important;
            color: #8A681F !important;
            font-size: 0.68rem !important;
            font-weight: 800 !important;
            letter-spacing: 0.08em !important;
            text-transform: uppercase !important;
            margin-bottom: 10px !important;
            box-shadow: 0 2px 6px rgba(138,104,31,0.12) !important;
        }
        .ac-hero-showcase .ac-3d-corner-kicker svg {
            color: #8A681F !important;
        }

        .ac-hero-showcase .ac-3d-welcome-line {
            font-family: 'Cinzel', Georgia, serif !important;
            font-size: clamp(1rem, 2vw, 1.2rem) !important;
            font-weight: 800 !important;
            letter-spacing: 0.16em !important;
            color: #8A681F !important;
            text-transform: uppercase !important;
            line-height: 1.15 !important;
            margin: 0 0 2px 0 !important;
            display: block !important;
            text-shadow: 1px 1px 0px #FFFFFF, 2px 2px 0px rgba(212, 175, 55, 0.4) !important;
        }

        .ac-hero-showcase .ac-3d-brand-title {
            font-family: 'Cinzel', Georgia, serif !important;
            font-size: clamp(1.75rem, 3.5vw, 2.35rem) !important;
            font-weight: 900 !important;
            letter-spacing: 0.03em !important;
            line-height: 1.1 !important;
            margin: 0 0 8px 0 !important;
            color: #181512 !important;
            text-transform: uppercase !important;
            display: block !important;
            text-shadow:
                1px 1px 0px #FFFFFF,
                2px 2px 0px #E6CA65,
                3px 3px 0px #D4AF37,
                4px 4px 0px #B8860B,
                5px 5px 0px #8A681F,
                6px 6px 1px rgba(0, 0, 0, 0.20),
                0 6px 16px rgba(138, 104, 31, 0.30) !important;
        }

        .ac-hero-showcase .ac-3d-gold-divider {
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
            margin: 8px 0 10px 0 !important;
            max-width: 300px !important;
        }

        .ac-hero-showcase .ac-3d-divider-beam {
            flex: 1 !important;
            height: 2.5px !important;
            background: linear-gradient(90deg, #8A681F 0%, #D4AF37 50%, #FAF5E8 100%) !important;
            border-radius: 3px !important;
            box-shadow: 0 1px 2px rgba(0,0,0,0.12), 0 0 6px rgba(212,175,55,0.3) !important;
        }
        .ac-hero-showcase .ac-3d-divider-beam.right {
            background: linear-gradient(90deg, #FAF5E8 0%, #D4AF37 50%, #8A681F 100%) !important;
        }

        .ac-hero-showcase .ac-3d-crest-node {
            width: 20px !important;
            height: 20px !important;
            border-radius: 50% !important;
            background: linear-gradient(135deg, #FAF5E8 0%, #D4AF37 100%) !important;
            border: 1.2px solid #8A681F !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            box-shadow: 0 2px 6px rgba(138,104,31,0.4), inset 0 1px 0 #FFFFFF !important;
            animation: acGemPulse 3s infinite !important;
        }

        .ac-hero-showcase .ac-3d-subtitle {
            font-size: 0.85rem !important;
            color: #64748B !important;
            font-weight: 600 !important;
            line-height: 1.4 !important;
            margin: 0 !important;
        }
    </style>
</head>
<body>

    <!-- ════════════ OFFICIAL MASTER SHOP HEADER ════════════ -->
    <?php include_once __DIR__ . '/includes/shopheader.php'; ?>

    <div class="page-wrapper">
        <!-- ════════════ MAIN CONTENT CANVAS ════════════ -->
        <main class="ac-main-canvas">

            <!-- Breadcrumb & Return Bar -->
            <div class="ac-breadcrumb-bar">
                <div class="ac-breadcrumb-list">
                    <a href="/">Home</a>
                    <span class="ac-breadcrumb-sep">/</span>
                    <span class="ac-breadcrumb-current" id="acBreadcrumbTitle">My Account</span>
                </div>
                <a href="/" class="ac-back-btn">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                    <span>Back to Home</span>
                </a>
            </div>

            <!-- ════════════ VIEW 1: AUTHENTICATION FOR GUESTS ════════════ -->
            <div id="authCardWrap" class="ac-auth-split-grid">

                <!-- Left Designer E-Commerce Showcase -->
                <div class="ac-hero-showcase">
                    <div>
                        <!-- 3D Luxury Plaque Box in Left Upper Corner -->
                        <div class="ac-3d-welcome-card">
                            <!-- Upper Left Corner 3D Heritage Ribbon -->
                            <div class="ac-3d-corner-kicker">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                                <span>Royal Ethnic Heritage • Surat Mill</span>
                            </div>

                            <span class="ac-3d-welcome-line">Welcome To</span>
                            <h1 class="ac-3d-brand-title">DT Brand's</h1>

                            <!-- 3D Gold Accent Divider -->
                            <div class="ac-3d-gold-divider">
                                <span class="ac-3d-divider-beam"></span>
                                <span class="ac-3d-crest-node" title="Certified Pure Handloom">
                                    <svg width="11" height="11" viewBox="0 0 24 24" fill="#8A681F" stroke="#FAF5E8" stroke-width="1.8">
                                        <path d="M12 2L2 12l10 10 10-10L12 2z"></path>
                                    </svg>
                                </span>
                                <span class="ac-3d-divider-beam right"></span>
                            </div>

                            <p class="ac-3d-subtitle">Surat's Premier Silk Handloom &amp; Wholesale Depot</p>
                        </div>

                        <div class="ac-benefits-list">
                            <div class="ac-benefit-card">
                                <div class="ac-benefit-icon">
                                    <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                                </div>
                                <div>
                                    <div class="ac-benefit-title">100% Silk Mark Certified</div>
                                    <div class="ac-benefit-desc">Authentic pure handloom weaves with tested zari.</div>
                                </div>
                            </div>

                            <div class="ac-benefit-card">
                                <div class="ac-benefit-icon">
                                    <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                </div>
                                <div>
                                    <div class="ac-benefit-title">Wholesale &amp; Reseller Margins</div>
                                    <div class="ac-benefit-desc">Exclusive direct mill-rate bulk pricing &amp; GST invoices.</div>
                                </div>
                            </div>

                            <div class="ac-benefit-card">
                                <div class="ac-benefit-icon">
                                    <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                </div>
                                <div>
                                    <div class="ac-benefit-title">Express Dispatch &amp; Live Tracking</div>
                                    <div class="ac-benefit-desc">Instant live courier AWB updates via WhatsApp.</div>
                                </div>
                            </div>

                            <div class="ac-benefit-card">
                                <div class="ac-benefit-icon">
                                    <svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                </div>
                                <div>
                                    <div class="ac-benefit-title">Personal Fashion Concierge</div>
                                    <div class="ac-benefit-desc">1-on-1 styling, custom tailoring &amp; video lot view.</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="ac-showcase-footer">
                        <div><span class="ac-trust-dot"></span> 25,000+ Happy Clients • 1,400+ Boutiques</div>
                        <div style="font-weight: 800; color: #8A681F;">Surat Loom Depot</div>
                    </div>
                </div>

                <!-- Right Auth Studio Form Card -->
                <div class="ac-auth-card">
                    <div class="ac-auth-card-head">
                        <div class="ac-brand-lockup">
                            <!-- Prominent Centered Logo -->
                            <div class="ac-brand-logo-container">
                                <img src="/assets/images/logo.png" onerror="this.src='/assets/images/logo.png';" alt="DT Brand's" class="ac-brand-logo-img">
                            </div>

                            <!-- Animated Luxury Laser & Crest Accent Under Logo -->
                            <div class="ac-logo-ornament-wrap">
                                <div class="ac-logo-laser-line"></div>
                                <div class="ac-logo-center-crest" title="DT Brand's Certified">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.4">
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                    </svg>
                                </div>
                                <div class="ac-logo-laser-line right"></div>
                            </div>

                            <!-- Centered Member Studio Pill -->
                            <div class="ac-logo-sub-badge-wrap">
                                <span class="ac-portal-status-badge">
                                    <span class="ac-pulse-dot"></span>
                                    <span>Official Member Studio</span>
                                </span>
                            </div>
                            <p class="ac-brand-atelier-tagline">Surat Silk Looms &bull; Retail &amp; B2B Portal</p>
                        </div>

                        <!-- Smooth Segmented Pill Switcher -->
                        <div class="ac-pill-switcher" role="tablist" aria-label="Account Access Mode">
                            <button type="button" class="dt-btn ac-pill-btn active" id="tabBtnLogin" role="tab" aria-selected="true" onclick="switchAuthTab('login')">Sign In</button>
                            <button type="button" class="dt-btn ac-pill-btn" id="tabBtnRegister" role="tab" aria-selected="false" onclick="switchAuthTab('register')">Create Account</button>
                        </div>
                    </div>

                    <div class="ac-auth-card-body">
                        <div id="acInlineAlert" role="alert" style="display:none; padding:11px 14px; border-radius:10px; font-size:0.82rem; font-weight:700; margin-bottom:14px; align-items:flex-start; gap:8px; line-height:1.45;"></div>

                        <!-- 1. SIGN IN FORM -->
                        <form id="loginForm" class="ac-form-pane active" onsubmit="event.preventDefault(); handleLoginSubmit();">
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="loginPhone">
                                    <span class="ac-field-label-text">WhatsApp Number or Email <span class="req">*</span></span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                    <input type="text" id="loginPhone" class="ac-text-input" placeholder="e.g. 70463***** or client@example.com" required autocomplete="username">
                                </div>
                            </div>

                            <div class="ac-field-group">
                                <label class="ac-field-label" for="loginPass">
                                    <span class="ac-field-label-text">Password <span class="req">*</span></span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    <input type="password" id="loginPass" class="ac-text-input has-toggle" placeholder="Enter your password" required autocomplete="current-password">
                                    <button type="button" class="ac-pwd-toggle" onclick="togglePwdVisibility('loginPass', this)" aria-label="Show or hide password" title="Show/Hide Password">
                                        <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    </button>
                                </div>
                            </div>

                            <button type="submit" class="dt-btn dt-btn-gold" id="loginSubmitBtn">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>
                                <span>Sign In to Account</span>
                            </button>

                            <button type="button" class="dt-btn dt-btn-pale" id="loginOtpToggleBtn" onclick="toggleLoginOtpBox()" style="border-color:#86EFAC; color:#15803D; background:#F0FDF4;">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>Sign In with WhatsApp OTP</span>
                            </button>

                            <div id="loginOtpBox" style="display:none; flex-direction:column; gap:9px; padding:12px; background:#F0FDF4; border:1px solid #86EFAC; border-radius:10px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                                    <span style="font-size:0.78rem; font-weight:800; color:#166534;">WhatsApp OTP Verification</span>
                                    <span id="loginOtpBadge" style="display:none; font-size:0.7rem; font-weight:800; color:#15803D; background:#DCFCE7; padding:2px 8px; border-radius:999px;">&#x2713; Verified</span>
                                </div>
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <input type="text" id="loginOtpCode" class="ac-text-input no-icon" placeholder="6-digit WhatsApp OTP" maxlength="6" inputmode="numeric" style="flex:1; min-width:140px; letter-spacing:3px; font-weight:800; background:#fff;">
                                    <button type="button" class="dt-btn dt-btn-gold" id="loginSendOtpBtn" onclick="sendWhatsAppAuthOtp('login')" style="width:auto; padding:0 14px; font-size:0.78rem; white-space:nowrap;">Send OTP</button>
                                </div>
                                <button type="button" class="dt-btn dt-btn-gold" id="loginVerifyOtpBtn" onclick="verifyAndLoginWithOtp()" style="background:linear-gradient(135deg,#15803D,#16A34A); color:#fff; border-color:#15803D;">Verify OTP &amp; Sign In</button>
                            </div>

                            <div class="ac-login-footer-row">
                                <a href="javascript:void(0)" onclick="switchAuthTab('forgot')" class="ac-forgot-link">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                        <circle cx="7.5" cy="15.5" r="5.5"></circle>
                                        <path d="m21 2-9.6 9.6"></path>
                                        <path d="m15.5 7.5 3 3L22 7l-3-3"></path>
                                    </svg>
                                    <span>Forgot Password?</span>
                                </a>
                                <button type="button" class="ac-switch-hint-btn" onclick="switchAuthTab('register')">
                                    New member? <span>Register</span>
                                </button>
                            </div>
                        </form>

                        <!-- 2A. CHOOSE ACCOUNT PROFILE PANE (FIRST STEP) -->
                        <div id="regProfileChoicePane" class="ac-form-pane">
                            <div class="ac-choice-pane-header">
                                <h3 class="ac-choice-pane-title">Select Account Type</h3>
                                <p class="ac-choice-pane-sub">Choose how you want to shop or partner with DT Brand's</p>
                            </div>

                            <div class="ac-choice-pane-wrap">
                                <!-- Option 1: Customer (Retail Shopper) -->
                                <div class="ac-profile-tile customer-tile" onclick="selectRegFlow('customer')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectRegFlow('customer');}" role="button" tabindex="0">
                                    <div class="ac-tile-accent gold-accent"></div>
                                    <div class="ac-tile-icon-wrap gold-icon-wrap">
                                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                            <circle cx="12" cy="7" r="4"></circle>
                                        </svg>
                                    </div>
                                    <div class="ac-tile-content">
                                        <div class="ac-tile-top-line">
                                            <span class="ac-tile-title">Customer Account</span>
                                            <span class="ac-tile-badge gold-badge">Instant</span>
                                        </div>
                                        <span class="ac-tile-desc">Personal shopping, saved wishlist &amp; express tracking</span>
                                        <div class="ac-tile-perks">
                                            <span class="ac-tile-perk-pill">Retail Checkout</span>
                                            <span class="ac-tile-perk-pill">Live AWB</span>
                                        </div>
                                    </div>
                                    <div class="ac-tile-arrow-btn gold-arrow-btn">
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                            <line x1="5" y1="12" x2="19" y2="12"></line>
                                            <polyline points="12 5 19 12 12 19"></polyline>
                                        </svg>
                                    </div>
                                </div>

                                <!-- Option 2: For Business (Wholesale, Retailer, Reseller) -->
                                <div class="ac-profile-tile business-tile" onclick="selectRegFlow('business')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectRegFlow('business');}" role="button" tabindex="0">
                                    <div class="ac-tile-accent dark-accent"></div>
                                    <div class="ac-tile-icon-wrap dark-icon-wrap">
                                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M3 21h18M3 7v14M21 7v14M6 11h4M6 15h4M14 11h4M14 15h4M9 21v-4h6v4M12 3l9 4H3l9-4z"></path>
                                        </svg>
                                    </div>
                                    <div class="ac-tile-content">
                                        <div class="ac-tile-top-line">
                                            <span class="ac-tile-title">For Business</span>
                                            <span class="ac-tile-badge blue-badge">B2B Trade</span>
                                        </div>
                                        <span class="ac-tile-desc">Direct Surat mill bulk rates, GST billing &amp; margins</span>
                                        <div class="ac-tile-perks">
                                            <span class="ac-tile-perk-pill">Wholesale</span>
                                            <span class="ac-tile-perk-pill">Retailers</span>
                                            <span class="ac-tile-perk-pill">Resellers</span>
                                        </div>
                                    </div>
                                    <div class="ac-tile-arrow-btn dark-arrow-btn">
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                            <line x1="5" y1="12" x2="19" y2="12"></line>
                                            <polyline points="12 5 19 12 12 19"></polyline>
                                        </svg>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 2B. CREATE ACCOUNT REGISTRATION FORM -->
                        <form id="registerForm" class="ac-form-pane" onsubmit="event.preventDefault(); handleRegisterSubmit();">

                            <!-- Flow Indicator Header -->
                            <div class="ac-flow-indicator" id="regFlowIndicator">
                                <div class="ac-flow-info">
                                    <span class="ac-flow-tag" id="regFlowTag">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align: -2px; margin-right: 4px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>Customer Account
                                    </span>
                                    <span class="ac-flow-sub" id="regFlowSub">Retail pricing &amp; instant order tracking</span>
                                </div>
                                <button type="button" class="dt-btn dt-btn-pale ac-flow-change-btn" onclick="resetRegFlow()">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
                                    <span>Switch Type</span>
                                </button>
                            </div>

                            <!-- Full Name -->
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="regName">
                                    <span class="ac-field-label-text">Full Name <span class="req">*</span></span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                    <input type="text" id="regName" class="ac-text-input" placeholder="e.g. Radhika Sharma" required autocomplete="name">
                                </div>
                            </div>

                            <!-- Email Address (Optional for receipts & password recovery) -->
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="regEmail">
                                    <span class="ac-field-label-text">Email Address</span>
                                    <span style="font-size:0.7rem; color:var(--dt-text-muted); font-weight:600;">Recommended for password reset</span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                                    <input type="email" id="regEmail" class="ac-text-input" placeholder="e.g. client@example.com (optional)" autocomplete="email">
                                </div>
                            </div>

                            <!-- Country Selection Dropdown -->
                            <div class="ac-field-group">
                                <label class="ac-field-label">
                                    <span class="ac-field-label-text">Country <span class="req">*</span></span>
                                </label>
                                <div class="ac-custom-select" id="countrySelectBox">
                                    <div class="ac-select-trigger" onclick="toggleDropdown('countrySelectBox')">
                                        <div style="display:flex; align-items:center; gap:8px;">
                                            <img src="https://flagcdn.com/w40/in.png" alt="India" class="ac-flag-img" id="displayCountryFlag">
                                            <span id="displayCountryText">India (IN)</span>
                                        </div>
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                    </div>
                                    <div class="ac-select-menu" id="countryDropdownMenu">
                                        <div class="ac-select-search">
                                            <div class="ac-search-input-wrap">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                                <input type="text" id="countrySearchInput" placeholder="Search country or code (IN, US, UK, India...)" oninput="filterCountryOptions(this.value)" onclick="event.stopPropagation()">
                                            </div>
                                        </div>
                                        <div class="ac-select-options" id="countryOptionsList">
                                            <!-- Dynamically Populated -->
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- City & State Row -->
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div class="ac-field-group">
                                    <label class="ac-field-label" for="regCity">
                                        <span class="ac-field-label-text">City <span class="req">*</span></span>
                                    </label>
                                    <input type="text" id="regCity" class="ac-text-input no-icon" placeholder="e.g. Surat" value="Surat" required>
                                </div>
                                <div class="ac-field-group">
                                    <label class="ac-field-label">
                                        <span class="ac-field-label-text">State <span class="req">*</span></span>
                                    </label>
                                    <div class="ac-custom-select" id="stateSelectBox">
                                        <div class="ac-select-trigger" onclick="toggleDropdown('stateSelectBox')">
                                            <span id="displayStateText" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Gujarat</span>
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                        </div>
                                        <div class="ac-select-menu" id="stateDropdownMenu">
                                            <div class="ac-select-search">
                                                <div class="ac-search-input-wrap">
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                                    <input type="text" id="stateSearchInput" placeholder="Search state / province..." oninput="filterStateOptions(this.value)" onclick="event.stopPropagation()">
                                                </div>
                                            </div>
                                            <div class="ac-select-options" id="stateOptionsList">
                                                <!-- Dynamically Populated -->
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Account Role Selector (Hidden for Customer Flow, Visible for Business Flow) -->
                            <div class="ac-field-group" id="regRoleGroup" style="display:none;">
                                <label class="ac-field-label">
                                    <span class="ac-field-label-text">Select Account Type <span class="req">*</span></span>
                                </label>
                                <input type="hidden" id="regRole" name="role" value="Retailer">
                                <div class="ac-role-grid">

                                    <!-- 1. Retailer Card -->
                                    <div class="ac-role-card active" data-role="Retailer" onclick="selectRole('Retailer')">
                                        <div class="ac-role-check">
                                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                        </div>
                                        <div class="ac-role-icon blue-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                                        </div>
                                        <span class="ac-role-name">Retailer</span>
                                        <span class="ac-role-sub">Boutique &amp; Shop</span>
                                    </div>

                                    <!-- 2. Wholesaler Card -->
                                    <div class="ac-role-card" data-role="Wholesaler" onclick="selectRole('Wholesaler')">
                                        <div class="ac-role-check">
                                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                        </div>
                                        <div class="ac-role-icon amber-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                                        </div>
                                        <span class="ac-role-name">Wholesale</span>
                                        <span class="ac-role-sub">Mill Rate Lots</span>
                                    </div>

                                    <!-- 3. Reseller Card -->
                                    <div class="ac-role-card" data-role="Reseller" onclick="selectRole('Reseller')">
                                        <div class="ac-role-check">
                                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                        </div>
                                        <div class="ac-role-icon emerald-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="12" y1="12" x2="12" y2="15"/></svg>
                                        </div>
                                        <span class="ac-role-name">Reseller</span>
                                        <span class="ac-role-sub">Online / Catalog</span>
                                    </div>

                                </div>
                                <div id="regBusinessFields" style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
                                    <div class="ac-field-group" style="margin-bottom:0;">
                                        <label class="ac-field-label" for="regBusinessName">
                                            <span class="ac-field-label-text">Firm / Boutique Name</span>
                                        </label>
                                        <input type="text" id="regBusinessName" class="ac-text-input no-icon" placeholder="e.g. Shree Laxmi Silks">
                                    </div>
                                    <div class="ac-field-group" style="margin-bottom:0;">
                                        <label class="ac-field-label" for="regGstin">
                                            <span class="ac-field-label-text">GSTIN (Optional)</span>
                                        </label>
                                        <input type="text" id="regGstin" class="ac-text-input no-icon" placeholder="e.g. 24AABCU9603R1ZM" maxlength="15" style="text-transform:uppercase;">
                                    </div>
                                </div>
                            </div>

                            <!-- Mobile / WhatsApp Number Input (Positioned before Password) -->
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="regPhone">
                                    <span class="ac-field-label-text">WhatsApp Number <span class="req">*</span></span>
                                    <span id="digitCountHint" style="font-size:0.7rem; color:var(--dt-text-muted); font-weight:600;">10-digit number</span>
                                </label>
                                <div class="ac-phone-input-group">
                                    <div class="ac-phone-prefix">
                                        <img id="waFlagImg" class="ac-flag-img" src="https://flagcdn.com/w40/in.png" alt="Flag">
                                        <span id="waDialCode">+91</span>
                                    </div>
                                    <input type="tel" id="regPhone" class="ac-phone-input" placeholder="e.g. 70463*****" maxlength="12" required autocomplete="tel" oninput="validateWhatsAppDigits()">
                                </div>
                                <div id="phoneErrorMsg" style="display:none; color:#DC2626; font-size:0.72rem; font-weight:700; margin-top:4px;">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align: -2px; margin-right: 4px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                    <span>Please enter a valid 10-digit WhatsApp number.</span>
                                </div>
                                <div id="regOtpWrap" style="margin-top:9px; padding:10px 11px; background:#F0FDF4; border:1px solid #BBF7D0; border-radius:9px; display:flex; flex-direction:column; gap:7px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                        <span style="font-size:0.74rem; font-weight:800; color:#166534;">WhatsApp OTP Verification <span id="regOtpReqTag" style="display:none; color:#DC2626;">*</span></span>
                                        <span id="regOtpVerifiedBadge" style="display:none; font-size:0.69rem; font-weight:800; color:#15803D; background:#DCFCE7; padding:2px 8px; border-radius:999px;">&#x2713; Verified</span>
                                    </div>
                                    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                                        <button type="button" class="dt-btn dt-btn-gold" id="regSendOtpBtn" onclick="sendWhatsAppAuthOtp('register')" style="width:auto; height:36px; padding:0 13px; font-size:0.75rem; font-weight:800; background:#15803D; color:#FFFFFF; border:1px solid #15803D; white-space:nowrap;">Send WhatsApp OTP</button>
                                        <input type="text" id="regOtpCode" class="ac-text-input no-icon" placeholder="6-digit OTP" maxlength="6" inputmode="numeric" style="flex:1; min-width:105px; height:36px; letter-spacing:2px; font-weight:800; background:#fff;">
                                        <button type="button" class="dt-btn dt-btn-gold" id="regVerifyOtpBtn" onclick="verifyRegWhatsAppOtp()" style="width:auto; height:36px; padding:0 12px; font-size:0.75rem; white-space:nowrap;">Verify</button>
                                    </div>
                                </div>
                            </div>

                            <!-- Password -->
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="regPass">
                                    <span class="ac-field-label-text">Choose Password <span class="req">*</span></span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    <input type="password" id="regPass" class="ac-text-input has-toggle" placeholder="Minimum 6 characters" required autocomplete="new-password">
                                    <button type="button" class="ac-pwd-toggle" onclick="togglePwdVisibility('regPass', this)" aria-label="Show or hide password" title="Show/Hide Password">
                                        <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    </button>
                                </div>
                            </div>

                            <button type="submit" class="dt-btn dt-btn-gold" id="regSubmitBtn">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                                <span id="regSubmitBtnSpan">Create Customer Account</span>
                            </button>
                        </form>

                        <!-- 3. FORGOT PASSWORD PANE -->
                        <form id="forgotForm" class="ac-form-pane" onsubmit="event.preventDefault(); handleForgotSubmit();">
                            <p style="font-size:0.84rem; color:var(--dt-text-sub); margin:0 0 10px 0; line-height:1.45;">
                                Enter your registered WhatsApp Number or Email to receive a 6-digit verification code on WhatsApp &amp; email, and reset your password below.
                            </p>
                            <div class="ac-field-group">
                                <label class="ac-field-label" for="forgotInput">
                                    <span class="ac-field-label-text">WhatsApp Number / Email <span class="req">*</span></span>
                                </label>
                                <div class="ac-input-wrapper">
                                    <svg class="ac-input-icon" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                    <input type="text" id="forgotInput" class="ac-text-input" placeholder="e.g. 70463***** or client@example.com" required>
                                </div>
                            </div>
                            <button type="submit" class="dt-btn dt-btn-gold" id="forgotSendBtn">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 2L11 13"></path><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                                <span>Send 6-Digit Reset Code</span>
                            </button>

                            <div id="forgotResetStep" style="display:none; flex-direction:column; gap:10px; margin-top:6px; padding:14px; background:#FAF8F4; border:1px solid #E5DEC9; border-radius:10px;">
                                <div class="ac-field-group" style="margin-bottom:0;">
                                    <label class="ac-field-label" for="forgotResetCode">
                                        <span class="ac-field-label-text">6-Digit Verification Code <span class="req">*</span></span>
                                    </label>
                                    <input type="text" id="forgotResetCode" class="ac-text-input no-icon" placeholder="Enter 6-digit WhatsApp / email OTP" maxlength="10" inputmode="numeric" style="letter-spacing:2px; font-weight:800;">
                                </div>
                                <div class="ac-field-group" style="margin-bottom:0;">
                                    <label class="ac-field-label" for="forgotResetNewPass">
                                        <span class="ac-field-label-text">New Password (6+ chars) <span class="req">*</span></span>
                                    </label>
                                    <div class="ac-input-wrapper">
                                        <svg class="ac-input-icon" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                        <input type="password" id="forgotResetNewPass" class="ac-text-input has-toggle" placeholder="Minimum 6 characters">
                                        <button type="button" class="ac-pwd-toggle" onclick="togglePwdVisibility('forgotResetNewPass', this)" aria-label="Show or hide password">
                                            <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                        </button>
                                    </div>
                                </div>
                                <button type="button" class="dt-btn dt-btn-gold" id="forgotResetBtn" onclick="handleResetPasswordSubmit()">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                    <span>Verify Code &amp; Sign In</span>
                                </button>
                            </div>

                            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-top:4px;">
                                <a href="javascript:void(0)" onclick="toggleForgotResetStep()" style="color:#5A4210; font-size:0.78rem; font-weight:700; text-decoration:underline;">Already have a reset code?</a>
                                <a href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%20DT%20Brand%27s%2C%20I%20need%20help%20resetting%20my%20account%20password" target="_blank" style="color:#15803D; font-size:0.78rem; font-weight:700; text-decoration:none;">WhatsApp Support</a>
                            </div>
                            <div style="text-align:center;">
                                <a href="javascript:void(0)" onclick="switchAuthTab('login')" style="color:var(--dt-gold); font-size:0.8rem; font-weight:700; text-decoration:none;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Back to Sign In</a>
                            </div>
                        </form>

                    </div>

                    <!-- Luxury Security & Policy Assurance Footer inside Auth Card -->
                    <div class="ac-auth-card-footer">
                        <div class="ac-sec-headline-strip">
                            <div class="ac-sec-title-wrap">
                                <div class="ac-sec-shield-icon">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>
                                </div>
                                <div>
                                    <div class="ac-sec-title-text">Verified &amp; Encrypted Access</div>
                                    <div class="ac-sec-subtitle-text">Tap any safeguard to inspect policy</div>
                                </div>
                            </div>
                            <span class="ac-sec-live-badge"><span class="ac-pulse-dot"></span>SSL Protected</span>
                        </div>

                        <div class="ac-sec-grid">
                            <button type="button" class="ac-sec-item" onclick="openPolicyModal('ssl')">
                                <div class="ac-sec-item-icon gold">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                </div>
                                <div class="ac-sec-item-text" style="text-align:left;">
                                    <span class="ac-sec-item-title">256-Bit SSL</span>
                                    <span class="ac-sec-item-desc">Encrypted login</span>
                                </div>
                            </button>

                            <button type="button" class="ac-sec-item" onclick="openPolicyModal('privacy')">
                                <div class="ac-sec-item-icon green">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                </div>
                                <div class="ac-sec-item-text" style="text-align:left;">
                                    <span class="ac-sec-item-title">DPDP Privacy</span>
                                    <span class="ac-sec-item-desc">Zero spam sharing</span>
                                </div>
                            </button>

                            <button type="button" class="ac-sec-item" onclick="openPolicyModal('payments')">
                                <div class="ac-sec-item-icon blue">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>
                                </div>
                                <div class="ac-sec-item-text" style="text-align:left;">
                                    <span class="ac-sec-item-title">Safe Payments</span>
                                    <span class="ac-sec-item-desc">NPCI UPI &amp; Cards</span>
                                </div>
                            </button>

                            <button type="button" class="ac-sec-item" onclick="openPolicyModal('authenticity')">
                                <div class="ac-sec-item-icon amber">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                </div>
                                <div class="ac-sec-item-text" style="text-align:left;">
                                    <span class="ac-sec-item-title">Silk Mark Mill</span>
                                    <span class="ac-sec-item-desc">Direct Surat quality</span>
                                </div>
                            </button>
                        </div>

                        <div class="ac-policy-row">
                            <button type="button" class="ac-policy-link" onclick="openPolicyModal('terms')">
                                <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                <span>Terms of Trade</span>
                            </button>
                            <button type="button" class="ac-policy-link" onclick="openPolicyModal('shipping')">
                                <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                <span>Shipping &amp; Returns</span>
                            </button>
                            <button type="button" class="ac-policy-link" onclick="openPolicyModal('privacy')">
                                <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                <span>Privacy</span>
                            </button>
                        </div>
                    </div>

                </div>

            </div>

            <!-- ════════════ VIEW 2: LOGGED-IN CUSTOMER DASHBOARD ════════════ -->
            <div id="dashboardWrap" class="ac-dashboard-wrap">

                <!-- Hero Profile Banner -->
                <div class="ac-profile-card">
                    <div class="ac-profile-left">
                        <div class="ac-avatar-ring" id="dashUserInitials">DT</div>
                        <div>
                            <h2 class="ac-profile-name" id="dashUserName">Valued Client</h2>
                            <div class="ac-profile-phone" id="dashUserPhone">+91 70463 63528</div>
                            <div class="ac-tier-badge" id="dashUserRoleBadge">Verified Member</div>
                        </div>
                    </div>

                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <a href="/wholesale.php" id="dashHeroPortalBtn" style="display:none;" class="dt-btn dt-btn-gold">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            <span>Open Wholesale Depot</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                        </a>
                        <button type="button" class="dt-btn dt-btn-pale ac-logout-btn" onclick="handleLogoutClick()">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                            <span>Sign Out</span>
                        </button>
                    </div>
                </div>

                <!-- 2-Column Dashboard Grid -->
                <div class="ac-dash-grid">

                    <!-- Left: Dynamic Live Orders -->
                    <div class="ac-card-panel">
                        <div class="ac-card-header">
                            <h3 class="ac-card-title">
                                <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                <span>Recent Orders &amp; Dispatches</span>
                            </h3>
                            <a href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%20DT%20Brand%27s%2C%20I%20would%20like%20to%20inquire%20about%20my%20orders" target="_blank" style="color:#15803D; font-size:0.78rem; font-weight:800; text-decoration:none; display:flex; align-items:center; gap:4px;">
                                <span>WhatsApp Support</span>
                            </a>
                        </div>

                        <div id="dashOrdersList">
                            <!-- Populated dynamically by window.loadCustomerLiveOrders() -->
                            <div style="padding: 24px; text-align: center; color: var(--dt-gold); font-weight: 700;">
                                <span>Loading your live orders...</span>
                            </div>
                        </div>
                    </div>

                    <!-- Right: Quick Stat Tiles & Concierge -->
                    <div style="display:flex; flex-direction:column; gap:20px;">

                        <div class="ac-stat-grid">
                            <a href="/cart.php" class="ac-stat-card" onclick="if(typeof window.openCartDrawer==='function'){window.openCartDrawer();return false;}">
                                <div class="ac-stat-num" id="dashCartCount">0</div>
                                <div class="ac-stat-lbl">Bag Items</div>
                            </a>
                            <a href="/wishlist.php" class="ac-stat-card" onclick="if(typeof window.openWishlistDrawer==='function'){window.openWishlistDrawer();return false;}">
                                <div class="ac-stat-num" id="dashWishCount">0</div>
                                <div class="ac-stat-lbl">Saved Items</div>
                            </a>
                        </div>

                        <!-- Personal Concierge Card -->
                        <div class="ac-card-panel" style="background: linear-gradient(135deg, #FAF8F4 0%, #FAF5EA 100%); border: 1.5px solid var(--dt-gold);">
                            <h4 style="font-family:var(--font-serif); color:var(--dt-gold); margin:0 0 6px 0; font-size:1.05rem;">Royal Fashion Concierge</h4>
                            <p style="font-size:0.8rem; color:#475569; margin:0 0 14px 0; line-height:1.45;">
                                Need custom saree blouse stitching, bridal lot matching, or direct wholesale GST invoicing? Our master fashion stylists are at your service.
                            </p>
                            <a href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%20DT%20Brand%27s%2C%20I%20would%20like%20custom%20styling%20support" target="_blank" class="dt-btn-emerald" style="text-decoration:none;">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>WhatsApp Fashion Stylist</span>
                            </a>
                        </div>

                        <a href="/shop.php" class="dt-btn-gold" style="text-decoration:none; text-align:center;">
                            Browse Luxury Catalog <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                        </a>

                    </div>

                </div>

                <!-- Account Settings: Profile, Address Book & Security -->
                <div class="ac-dash-grid" style="margin-top:20px;">
                    <div style="display:flex; flex-direction:column; gap:20px;">
                        <!-- Saved Delivery Addresses -->
                        <div class="ac-card-panel">
                            <div class="ac-card-header">
                                <h3 class="ac-card-title">
                                    <svg viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                    <span>Saved Delivery Addresses</span>
                                </h3>
                                <button type="button" class="dt-btn dt-btn-pale" style="padding:6px 12px; font-size:0.75rem;" id="dashToggleAddAddrBtn" onclick="toggleAddAddressForm()">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                    <span>Add Address</span>
                                </button>
                            </div>

                            <form id="dashAddressForm" style="display:none; flex-direction:column; gap:10px; background:#FAF8F4; border:1px solid #E5DEC9; border-radius:10px; padding:14px; margin-bottom:14px;" onsubmit="event.preventDefault(); handleSaveAddressSubmit();">
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                    <div>
                                        <label class="ac-field-label" for="addrLabel"><span class="ac-field-label-text">Address Label</span></label>
                                        <input type="text" id="addrLabel" class="ac-text-input no-icon" value="Home" placeholder="Home / Shop / Office">
                                    </div>
                                    <div>
                                        <label class="ac-field-label" for="addrRecipient"><span class="ac-field-label-text">Recipient Name *</span></label>
                                        <input type="text" id="addrRecipient" class="ac-text-input no-icon" required placeholder="Full Name">
                                    </div>
                                </div>
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                    <div>
                                        <label class="ac-field-label" for="addrPhone"><span class="ac-field-label-text">Contact Phone *</span></label>
                                        <input type="tel" id="addrPhone" class="ac-text-input no-icon" required placeholder="10-digit number">
                                    </div>
                                    <div>
                                        <label class="ac-field-label" for="addrPincode"><span class="ac-field-label-text">PIN Code *</span></label>
                                        <input type="text" id="addrPincode" class="ac-text-input no-icon" required maxlength="10" placeholder="e.g. 395002">
                                    </div>
                                </div>
                                <div>
                                    <label class="ac-field-label" for="addrLine1"><span class="ac-field-label-text">Street Address / Market / Floor *</span></label>
                                    <input type="text" id="addrLine1" class="ac-text-input no-icon" required placeholder="House / Shop no., Building, Road">
                                </div>
                                <div>
                                    <label class="ac-field-label" for="addrLine2"><span class="ac-field-label-text">Landmark (Optional)</span></label>
                                    <input type="text" id="addrLine2" class="ac-text-input no-icon" placeholder="Near Textile Market">
                                </div>
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                    <div>
                                        <label class="ac-field-label" for="addrCity"><span class="ac-field-label-text">City *</span></label>
                                        <input type="text" id="addrCity" class="ac-text-input no-icon" required placeholder="Surat">
                                    </div>
                                    <div>
                                        <label class="ac-field-label" for="addrState"><span class="ac-field-label-text">State *</span></label>
                                        <input type="text" id="addrState" class="ac-text-input no-icon" required placeholder="Gujarat">
                                    </div>
                                </div>
                                <label style="display:flex; align-items:center; gap:8px; font-size:0.78rem; font-weight:600; color:#334155; cursor:pointer;">
                                    <input type="checkbox" id="addrIsDefault" checked>
                                    <span>Set as my primary delivery address</span>
                                </label>
                                <div style="display:flex; gap:8px; justify-content:flex-end;">
                                    <button type="button" class="dt-btn dt-btn-pale" style="padding:8px 14px; font-size:0.78rem;" onclick="toggleAddAddressForm(false)">Cancel</button>
                                    <button type="submit" class="dt-btn dt-btn-gold" id="addrSaveBtn" style="padding:8px 18px; font-size:0.78rem;">Save Address</button>
                                </div>
                            </form>

                            <div id="dashAddressesList" style="display:flex; flex-direction:column; gap:10px;">
                                <div style="padding:18px; text-align:center; color:#64748B; font-size:0.82rem;">Loading saved addresses...</div>
                            </div>
                        </div>
                    </div>

                    <div style="display:flex; flex-direction:column; gap:20px;">
                        <!-- Member Profile Edit -->
                        <div class="ac-card-panel">
                            <div class="ac-card-header">
                                <h3 class="ac-card-title">
                                    <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                    <span>Profile &amp; Account Details</span>
                                </h3>
                            </div>
                            <form id="dashProfileForm" style="display:flex; flex-direction:column; gap:10px;" onsubmit="event.preventDefault(); handleProfileSaveSubmit();">
                                <div>
                                    <label class="ac-field-label" for="dashProfName"><span class="ac-field-label-text">Full Name *</span></label>
                                    <input type="text" id="dashProfName" class="ac-text-input no-icon" required>
                                </div>
                                <div>
                                    <label class="ac-field-label" for="dashProfEmail"><span class="ac-field-label-text">Email Address</span></label>
                                    <input type="email" id="dashProfEmail" class="ac-text-input no-icon" placeholder="email@example.com">
                                </div>
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                    <div>
                                        <label class="ac-field-label" for="dashProfCity"><span class="ac-field-label-text">City</span></label>
                                        <input type="text" id="dashProfCity" class="ac-text-input no-icon">
                                    </div>
                                    <div>
                                        <label class="ac-field-label" for="dashProfState"><span class="ac-field-label-text">State</span></label>
                                        <input type="text" id="dashProfState" class="ac-text-input no-icon">
                                    </div>
                                </div>
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                    <div>
                                        <label class="ac-field-label" for="dashProfBusiness"><span class="ac-field-label-text">Business / Firm Name</span></label>
                                        <input type="text" id="dashProfBusiness" class="ac-text-input no-icon" placeholder="Optional">
                                    </div>
                                    <div>
                                        <label class="ac-field-label" for="dashProfGstin"><span class="ac-field-label-text">GSTIN</span></label>
                                        <input type="text" id="dashProfGstin" class="ac-text-input no-icon" placeholder="Optional" maxlength="15" style="text-transform:uppercase;">
                                    </div>
                                </div>
                                <button type="submit" class="dt-btn dt-btn-gold" id="dashProfSaveBtn">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline></svg>
                                    <span>Save Profile Details</span>
                                </button>
                            </form>
                        </div>

                        <!-- Change Password -->
                        <div class="ac-card-panel">
                            <div class="ac-card-header">
                                <h3 class="ac-card-title">
                                    <svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    <span>Security &amp; Password</span>
                                </h3>
                            </div>
                            <form id="dashPasswordForm" style="display:flex; flex-direction:column; gap:10px;" onsubmit="event.preventDefault(); handleChangePasswordSubmit();">
                                <div>
                                    <label class="ac-field-label" for="dashCurPass"><span class="ac-field-label-text">Current Password *</span></label>
                                    <input type="password" id="dashCurPass" class="ac-text-input no-icon" required autocomplete="current-password">
                                </div>
                                <div>
                                    <label class="ac-field-label" for="dashNewPass"><span class="ac-field-label-text">New Password (6+ chars) *</span></label>
                                    <input type="password" id="dashNewPass" class="ac-text-input no-icon" required autocomplete="new-password" minlength="6">
                                </div>
                                <button type="submit" class="dt-btn dt-btn-pale" id="dashPassSaveBtn">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    <span>Update Password</span>
                                </button>
                            </form>
                        </div>
                    </div>
                </div>

                <!-- My Personal Private Link & Storefront Pass -->
                <div id="dtPersonalLinkAccountSlot" data-dt-personal-link-root="account" style="margin-top: 20px;"></div>

            </div>

        </main>
    </div>

    <!-- ════════════ OFFICIAL MASTER SHOP FOOTER ════════════ -->
    <?php include_once __DIR__ . '/includes/shopfooter.php'; ?>

    <!-- ════════════ JAVASCRIPT CONTROLLER ════════════ -->
    <script>
    (function() {
        'use strict';

        var ALL_WORLD_COUNTRIES = [
            {
                code: 'in', name: 'India', flagImg: 'https://flagcdn.com/w40/in.png', dial: '+91', digits: 10,
                states: [
                    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
                    'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
                    'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
                    'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
                    'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
                    'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi (NCT)',
                    'Jammu & Kashmir', 'Ladakh', 'Chandigarh', 'Puducherry', 'Dadra and Nagar Haveli and Daman and Diu'
                ]
            },
            { code: 'ae', name: 'United Arab Emirates', flagImg: 'https://flagcdn.com/w40/ae.png', dial: '+971', digits: 9, states: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'] },
            { code: 'us', name: 'United States', flagImg: 'https://flagcdn.com/w40/us.png', dial: '+1', digits: 10, states: ['California', 'Texas', 'New York', 'Florida', 'Illinois', 'New Jersey', 'Georgia', 'Washington', 'Ohio', 'Pennsylvania', 'North Carolina', 'Michigan', 'Virginia', 'Massachusetts', 'Arizona'] },
            { code: 'gb', name: 'United Kingdom', flagImg: 'https://flagcdn.com/w40/gb.png', dial: '+44', digits: 10, states: ['Greater London', 'England', 'Scotland', 'Wales', 'Northern Ireland', 'West Midlands', 'Greater Manchester', 'West Yorkshire'] },
            { code: 'ca', name: 'Canada', flagImg: 'https://flagcdn.com/w40/ca.png', dial: '+1', digits: 10, states: ['Ontario', 'British Columbia', 'Quebec', 'Alberta', 'Manitoba', 'Saskatchewan', 'Nova Scotia'] },
            { code: 'au', name: 'Australia', flagImg: 'https://flagcdn.com/w40/au.png', dial: '+61', digits: 9, states: ['New South Wales', 'Victoria', 'Queensland', 'Western Australia', 'South Australia', 'Tasmania', 'Australian Capital Territory'] },
            { code: 'sa', name: 'Saudi Arabia', flagImg: 'https://flagcdn.com/w40/sa.png', dial: '+966', digits: 9, states: ['Riyadh', 'Makkah', 'Eastern Province', 'Madinah', 'Jeddah', 'Asir', 'Tabuk', 'Al Qassim'] },
            { code: 'qa', name: 'Qatar', flagImg: 'https://flagcdn.com/w40/qa.png', dial: '+974', digits: 8, states: ['Doha', 'Al Rayyan', 'Al Wakrah', 'Al Khor', 'Umm Salal', 'Al Daayen'] },
            { code: 'kw', name: 'Kuwait', flagImg: 'https://flagcdn.com/w40/kw.png', dial: '+965', digits: 8, states: ['Al Asimah', 'Hawalli', 'Farwaniya', 'Ahmadi', 'Jahra', 'Mubarak Al-Kabeer'] },
            { code: 'om', name: 'Oman', flagImg: 'https://flagcdn.com/w40/om.png', dial: '+968', digits: 8, states: ['Muscat', 'Dhofar', 'Musandam', 'Al Batinah', 'Ad Dakhiliyah', 'Ash Sharqiyah'] },
            { code: 'bh', name: 'Bahrain', flagImg: 'https://flagcdn.com/w40/bh.png', dial: '+973', digits: 8, states: ['Capital Governorate', 'Muharraq', 'Northern Governorate', 'Southern Governorate'] },
            { code: 'sg', name: 'Singapore', flagImg: 'https://flagcdn.com/w40/sg.png', dial: '+65', digits: 8, states: ['Central Region', 'East Region', 'North Region', 'North-East Region', 'West Region'] },
            { code: 'my', name: 'Malaysia', flagImg: 'https://flagcdn.com/w40/my.png', dial: '+60', digits: 9, states: ['Kuala Lumpur', 'Selangor', 'Penang', 'Johor', 'Perak', 'Sabah', 'Sarawak', 'Melaka', 'Pahang', 'Kedah'] },
            { code: 'nz', name: 'New Zealand', flagImg: 'https://flagcdn.com/w40/nz.png', dial: '+64', digits: 9, states: ['Auckland', 'Wellington', 'Canterbury', 'Waikato', 'Bay of Plenty', 'Otago', 'Manawatu-Wanganui'] },
            { code: 'za', name: 'South Africa', flagImg: 'https://flagcdn.com/w40/za.png', dial: '+27', digits: 9, states: ['Gauteng', 'Western Cape', 'KwaZulu-Natal', 'Eastern Cape', 'Free State', 'Mpumalanga', 'Limpopo'] },
            { code: 'np', name: 'Nepal', flagImg: 'https://flagcdn.com/w40/np.png', dial: '+977', digits: 10, states: ['Bagmati', 'Gandaki', 'Koshi', 'Lumbini', 'Madhesh', 'Karnali', 'Sudurpashchim'] },
            { code: 'lk', name: 'Sri Lanka', flagImg: 'https://flagcdn.com/w40/lk.png', dial: '+94', digits: 9, states: ['Western Province', 'Central Province', 'Southern Province', 'Northern Province', 'Eastern Province', 'North Western Province'] },
            { code: 'bd', name: 'Bangladesh', flagImg: 'https://flagcdn.com/w40/bd.png', dial: '+880', digits: 10, states: ['Dhaka', 'Chittagong', 'Sylhet', 'Rajshahi', 'Khulna', 'Barisal', 'Rangpur', 'Mymensingh'] },
            { code: 'mu', name: 'Mauritius', flagImg: 'https://flagcdn.com/w40/mu.png', dial: '+230', digits: 8, states: ['Port Louis', 'Plaines Wilhems', 'Pamplemousses', 'Flacq', 'Grand Port', 'Riviere du Rempart', 'Black River'] },
            { code: 'fj', name: 'Fiji', flagImg: 'https://flagcdn.com/w40/fj.png', dial: '+679', digits: 7, states: ['Central Division', 'Western Division', 'Northern Division', 'Eastern Division'] },
            { code: 'de', name: 'Germany', flagImg: 'https://flagcdn.com/w40/de.png', dial: '+49', digits: 10, states: ['Bavaria', 'North Rhine-Westphalia', 'Baden-Württemberg', 'Lower Saxony', 'Hesse', 'Berlin', 'Saxony'] },
            { code: 'fr', name: 'France', flagImg: 'https://flagcdn.com/w40/fr.png', dial: '+33', digits: 9, states: ['Île-de-France', 'Auvergne-Rhône-Alpes', 'Nouvelle-Aquitaine', 'Occitanie', 'Provence-Alpes-Côte d\'Azur'] },
            { code: 'it', name: 'Italy', flagImg: 'https://flagcdn.com/w40/it.png', dial: '+39', digits: 10, states: ['Lombardy', 'Lazio', 'Campania', 'Veneto', 'Sicily', 'Piedmont', 'Emilia-Romagna', 'Tuscany'] },
            { code: 'es', name: 'Spain', flagImg: 'https://flagcdn.com/w40/es.png', dial: '+34', digits: 9, states: ['Madrid', 'Catalonia', 'Andalusia', 'Valencia', 'Galicia', 'Basque Country', 'Castile and León'] },
            { code: 'nl', name: 'Netherlands', flagImg: 'https://flagcdn.com/w40/nl.png', dial: '+31', digits: 9, states: ['North Holland', 'South Holland', 'North Brabant', 'Gelderland', 'Utrecht', 'Overijssel'] },
            { code: 'ch', name: 'Switzerland', flagImg: 'https://flagcdn.com/w40/ch.png', dial: '+41', digits: 9, states: ['Zurich', 'Bern', 'Vaud', 'Geneva', 'Aargau', 'St. Gallen', 'Lucerne'] },
            { code: 'be', name: 'Belgium', flagImg: 'https://flagcdn.com/w40/be.png', dial: '+32', digits: 9, states: ['Antwerp', 'East Flanders', 'Flemish Brabant', 'West Flanders', 'Brussels Capital'] },
            { code: 'se', name: 'Sweden', flagImg: 'https://flagcdn.com/w40/se.png', dial: '+46', digits: 9, states: ['Stockholm', 'Västra Götaland', 'Skåne', 'Östergötland', 'Uppsala'] },
            { code: 'no', name: 'Norway', flagImg: 'https://flagcdn.com/w40/no.png', dial: '+47', digits: 8, states: ['Oslo', 'Viken', 'Vestland', 'Rogaland', 'Trøndelag', 'Innlandet'] },
            { code: 'dk', name: 'Denmark', flagImg: 'https://flagcdn.com/w40/dk.png', dial: '+45', digits: 8, states: ['Capital Region', 'Central Denmark', 'Region of Southern Denmark', 'Zealand', 'North Denmark'] },
            { code: 'ie', name: 'Ireland', flagImg: 'https://flagcdn.com/w40/ie.png', dial: '+353', digits: 9, states: ['Dublin', 'Cork', 'Galway', 'Limerick', 'Waterford', 'Kildare'] },
            { code: 'ke', name: 'Kenya', flagImg: 'https://flagcdn.com/w40/ke.png', dial: '+254', digits: 9, states: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Kiambu'] },
            { code: 'tz', name: 'Tanzania', flagImg: 'https://flagcdn.com/w40/tz.png', dial: '+255', digits: 9, states: ['Dar es Salaam', 'Mwanza', 'Arusha', 'Dodoma', 'Zanzibar', 'Kilimanjaro'] },
            { code: 'ug', name: 'Uganda', flagImg: 'https://flagcdn.com/w40/ug.png', dial: '+256', digits: 9, states: ['Kampala', 'Wakiso', 'Mukono', 'Jinja', 'Gulu', 'Mbarara'] },
            { code: 'ng', name: 'Nigeria', flagImg: 'https://flagcdn.com/w40/ng.png', dial: '+234', digits: 10, states: ['Lagos', 'Kano', 'Rivers', 'Kaduna', 'Oyo', 'Abuja (FCT)', 'Ogun'] },
            { code: 'gh', name: 'Ghana', flagImg: 'https://flagcdn.com/w40/gh.png', dial: '+233', digits: 9, states: ['Greater Accra', 'Ashanti', 'Western', 'Eastern', 'Central'] },
            { code: 'th', name: 'Thailand', flagImg: 'https://flagcdn.com/w40/th.png', dial: '+66', digits: 9, states: ['Bangkok', 'Chiang Mai', 'Phuket', 'Chonburi', 'Nonthaburi', 'Samut Prakan'] },
            { code: 'id', name: 'Indonesia', flagImg: 'https://flagcdn.com/w40/id.png', dial: '+62', digits: 10, states: ['Jakarta', 'West Java', 'East Java', 'Central Java', 'Bali', 'North Sumatra'] },
            { code: 'ph', name: 'Philippines', flagImg: 'https://flagcdn.com/w40/ph.png', dial: '+63', digits: 10, states: ['Metro Manila', 'Calabarzon', 'Central Luzon', 'Central Visayas', 'Western Visayas', 'Davao'] },
            { code: 'hk', name: 'Hong Kong', flagImg: 'https://flagcdn.com/w40/hk.png', dial: '+852', digits: 8, states: ['Hong Kong Island', 'Kowloon', 'New Territories'] },
            { code: 'jp', name: 'Japan', flagImg: 'https://flagcdn.com/w40/jp.png', dial: '+81', digits: 10, states: ['Tokyo', 'Osaka', 'Kanagawa', 'Aichi', 'Saitama', 'Chiba', 'Hyogo', 'Hokkaido'] },
            { code: 'kr', name: 'South Korea', flagImg: 'https://flagcdn.com/w40/kr.png', dial: '+82', digits: 10, states: ['Seoul', 'Gyeonggi', 'Busan', 'Incheon', 'Daegu', 'Daejeon'] },
            { code: 'br', name: 'Brazil', flagImg: 'https://flagcdn.com/w40/br.png', dial: '+55', digits: 11, states: ['São Paulo', 'Rio de Janeiro', 'Minas Gerais', 'Bahia', 'Paraná', 'Rio Grande do Sul'] },
            { code: 'mx', name: 'Mexico', flagImg: 'https://flagcdn.com/w40/mx.png', dial: '+52', digits: 10, states: ['Mexico City', 'Jalisco', 'Nuevo León', 'Puebla', 'Guanajuato', 'Veracruz'] }
        ];

        var selectedCountry = ALL_WORLD_COUNTRIES[0];
        var selectedState = 'Gujarat';
        var selectedRole = 'Retailer';

        window.toggleDropdown = function(boxId) {
            var box = document.getElementById(boxId);
            if (!box) return;
            var isActive = box.classList.contains('active');
            document.querySelectorAll('.ac-custom-select').forEach(function(el){ el.classList.remove('active'); });

            if (!isActive) {
                box.classList.add('active');
                if (boxId === 'countrySelectBox') {
                    var cSearch = document.getElementById('countrySearchInput');
                    if (cSearch) {
                        cSearch.value = '';
                        renderCountryDropdown(ALL_WORLD_COUNTRIES);
                        setTimeout(function() { cSearch.focus(); }, 40);
                    }
                } else if (boxId === 'stateSelectBox') {
                    var sSearch = document.getElementById('stateSearchInput');
                    if (sSearch) {
                        sSearch.value = '';
                        renderStatesDropdown(selectedCountry);
                        setTimeout(function() { sSearch.focus(); }, 40);
                    }
                }
            }
        };

        document.addEventListener('click', function(e) {
            if (!e.target.closest('.ac-custom-select')) {
                document.querySelectorAll('.ac-custom-select').forEach(function(el){ el.classList.remove('active'); });
            }
        });

        function renderCountryDropdown(list) {
            var listEl = document.getElementById('countryOptionsList');
            if (!listEl) return;
            var countries = list || ALL_WORLD_COUNTRIES;
            if (countries.length === 0) {
                listEl.innerHTML = '<div style="padding:14px; text-align:center; font-size:0.8rem; color:#64748B;">No matching countries found</div>';
                return;
            }
            var html = '';
            countries.forEach(function(c) {
                var isSelected = (selectedCountry && selectedCountry.code === c.code);
                html += '<div class="ac-select-option ' + (isSelected ? 'selected' : '') + '" onclick="selectCountry(\'' + c.code + '\')">' +
                    '<div class="ac-opt-left">' +
                        '<img src="' + c.flagImg + '" alt="' + c.name + '" class="ac-flag-img">' +
                        '<span class="ac-opt-name">' + c.name + '</span>' +
                    '</div>' +
                    '<div class="ac-opt-right">' +
                        '<span class="ac-dial-pill">' + c.code.toUpperCase() + '</span>' +
                        (isSelected ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>' : '') +
                    '</div>' +
                '</div>';
            });
            listEl.innerHTML = html;
        }

        function renderStatesDropdown(country, filterText) {
            var listEl = document.getElementById('stateOptionsList');
            if (!listEl) return;
            var states = (country && country.states) ? country.states : ['Central Province', 'Region 1'];
            if (filterText) {
                var q = filterText.toLowerCase().trim();
                states = states.filter(function(st) { return st.toLowerCase().includes(q); });
            }
            if (states.length === 0) {
                listEl.innerHTML = '<div style="padding:14px; text-align:center; font-size:0.8rem; color:#64748B;">No matching states found</div>';
                return;
            }
            var html = '';
            states.forEach(function(st) {
                var isSelected = (selectedState === st);
                html += '<div class="ac-select-option ' + (isSelected ? 'selected' : '') + '" onclick="selectState(\'' + st.replace(/'/g, "\\'") + '\')">' +
                    '<span class="ac-opt-name">' + st + '</span>' +
                    (isSelected ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>' : '') +
                '</div>';
            });
            listEl.innerHTML = html;
        }

        window.selectCountry = function(code) {
            var c = ALL_WORLD_COUNTRIES.find(function(item) { return item.code === code; }) || ALL_WORLD_COUNTRIES[0];
            selectedCountry = c;

            var dFlag = document.getElementById('displayCountryFlag');
            var dText = document.getElementById('displayCountryText');
            var wFlag = document.getElementById('waFlagImg');
            var wDial = document.getElementById('waDialCode');
            var dHint = document.getElementById('digitCountHint');

            if (dFlag) dFlag.src = c.flagImg;
            if (dText) dText.textContent = c.name + ' (' + c.code.toUpperCase() + ')';
            if (wFlag) wFlag.src = c.flagImg;
            if (wDial) wDial.textContent = c.dial;
            if (dHint) dHint.textContent = c.digits + '-digit number';

            var phoneInput = document.getElementById('regPhone');
            if (phoneInput) {
                phoneInput.placeholder = (c.code === 'in') ? 'e.g. 70463*****' : ('e.g. ' + c.digits + '-digit number');
                phoneInput.maxLength = c.digits + 2;
            }

            renderStatesDropdown(c);
            selectedState = (c.states && c.states[0]) ? c.states[0] : (c.code === 'in' ? 'Gujarat' : 'Region 1');
            var sText = document.getElementById('displayStateText');
            if (sText) sText.textContent = selectedState;
            var regCity = document.getElementById('regCity');
            if (regCity && c.code === 'in' && (!regCity.value || regCity.value === 'Surat')) {
                regCity.value = 'Surat';
            }

            var cBox = document.getElementById('countrySelectBox');
            if (cBox) cBox.classList.remove('active');
        };

        window.selectState = function(st) {
            selectedState = st;
            var sText = document.getElementById('displayStateText');
            if (sText) sText.textContent = st;
            var sBox = document.getElementById('stateSelectBox');
            if (sBox) sBox.classList.remove('active');
        };

        window.filterCountryOptions = function(query) {
            var q = (query || '').toLowerCase().trim();
            if (!q) {
                renderCountryDropdown(ALL_WORLD_COUNTRIES);
                return;
            }
            var filtered = ALL_WORLD_COUNTRIES.filter(function(c) {
                return c.name.toLowerCase().includes(q) ||
                       c.dial.includes(q) ||
                       c.code.toLowerCase().includes(q);
            });
            renderCountryDropdown(filtered);
        };

        window.filterStateOptions = function(query) {
            renderStatesDropdown(selectedCountry, query);
        };

        window.selectRole = function(role) {
            selectedRole = role;
            document.querySelectorAll('.ac-role-card').forEach(function(el) {
                el.classList.toggle('active', el.getAttribute('data-role') === role);
            });
            var roleInput = document.getElementById('regRole');
            if (roleInput) roleInput.value = role;
        };

        window.togglePwdVisibility = function(inputId, btn) {
            var input = document.getElementById(inputId);
            if (!input) return;
            if (input.type === 'password') {
                input.type = 'text';
                btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';
            } else {
                input.type = 'password';
                btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
            }
        };

        window.currentRegFlow = null;

        window.selectRegFlow = function(flow, presetRole) {
            window.currentRegFlow = flow;
            var choicePane = document.getElementById('regProfileChoicePane');
            var regForm = document.getElementById('registerForm');
            var roleGroup = document.getElementById('regRoleGroup');
            var tagEl = document.getElementById('regFlowTag');
            var subEl = document.getElementById('regFlowSub');
            var submitSpan = document.getElementById('regSubmitBtnSpan');

            if (choicePane) {
                choicePane.classList.remove('active');
                choicePane.style.display = 'none';
            }
            if (regForm) {
                regForm.classList.add('active');
                regForm.style.display = 'flex';
            }

            if (flow === 'customer') {
                if (roleGroup) roleGroup.style.display = 'none';
                if (tagEl) tagEl.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align: -2px; margin-right: 4px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>Customer Account';
                if (subEl) subEl.textContent = 'Personal Shopping & instant order tracking';
                if (submitSpan) submitSpan.textContent = 'Create Customer Account';
                var regRole = document.getElementById('regRole');
                if (regRole) regRole.value = 'Customer';
                selectedRole = 'Customer';
                window.selectedRole = 'Customer';
            } else {
                if (roleGroup) roleGroup.style.display = 'block';
                if (tagEl) tagEl.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align: -2px; margin-right: 4px;"><path d="M3 21h18M3 7v14M21 7v14M6 11h4M6 15h4M14 11h4M14 15h4M9 21v-4h6v4M12 3l9 4H3l9-4z"></path></svg>Business Trade Account';
                if (subEl) subEl.textContent = 'Wholesale, B2B retailer & reseller portal';
                if (submitSpan) submitSpan.textContent = 'Create Business Account';
                selectRole(presetRole || 'Retailer');
            }
        };

        window.resetRegFlow = function() {
            window.currentRegFlow = null;
            var choicePane = document.getElementById('regProfileChoicePane');
            var regForm = document.getElementById('registerForm');
            if (regForm) {
                regForm.classList.remove('active');
                regForm.style.display = 'none';
            }
            if (choicePane) {
                choicePane.classList.add('active');
                choicePane.style.display = 'flex';
            }
        };

        window.switchAuthTab = function(tab) {
            var alertBox = document.getElementById('acInlineAlert');
            if (alertBox) alertBox.style.display = 'none';
            var btnLogin = document.getElementById('tabBtnLogin');
            var btnReg = document.getElementById('tabBtnRegister');
            var loginForm = document.getElementById('loginForm');
            var regForm = document.getElementById('registerForm');
            var choicePane = document.getElementById('regProfileChoicePane');
            var forgotForm = document.getElementById('forgotForm');

            if (btnLogin) {
                btnLogin.classList.toggle('active', tab === 'login');
                btnLogin.setAttribute('aria-selected', tab === 'login' ? 'true' : 'false');
            }
            if (btnReg) {
                btnReg.classList.toggle('active', tab === 'register');
                btnReg.setAttribute('aria-selected', tab === 'register' ? 'true' : 'false');
            }

            if (loginForm) {
                loginForm.classList.toggle('active', tab === 'login');
                loginForm.style.display = (tab === 'login') ? 'flex' : 'none';
            }
            if (forgotForm) {
                forgotForm.classList.toggle('active', tab === 'forgot');
                forgotForm.style.display = (tab === 'forgot') ? 'flex' : 'none';
            }

            if (tab === 'register') {
                if (window.currentRegFlow) {
                    if (choicePane) {
                        choicePane.classList.remove('active');
                        choicePane.style.display = 'none';
                    }
                    if (regForm) {
                        regForm.classList.add('active');
                        regForm.style.display = 'flex';
                    }
                } else {
                    if (regForm) {
                        regForm.classList.remove('active');
                        regForm.style.display = 'none';
                    }
                    if (choicePane) {
                        choicePane.classList.add('active');
                        choicePane.style.display = 'flex';
                    }
                }
                renderCountryDropdown();
            } else {
                if (choicePane) {
                    choicePane.classList.remove('active');
                    choicePane.style.display = 'none';
                }
                if (regForm) {
                    regForm.classList.remove('active');
                    regForm.style.display = 'none';
                }
            }
        };

        window.validateWhatsAppDigits = function() {
            var phoneEl = document.getElementById('regPhone');
            var errorEl = document.getElementById('phoneErrorMsg');
            if (!phoneEl) return;
            var val = phoneEl.value.replace(/\D/g, '');
            phoneEl.value = val;
            var expected = selectedCountry.digits || 10;
            if (val.length > 0 && val.length !== expected) {
                if (errorEl) errorEl.style.display = 'block';
            } else {
                if (errorEl) errorEl.style.display = 'none';
            }
        };

        window.checkUserAuth = function() {
            var user = null;
            try {
                user = JSON.parse(localStorage.getItem('dtbrands_user'));
            } catch(e) {}

            var authWrap = document.getElementById('authCardWrap');
            var dashWrap = document.getElementById('dashboardWrap');
            var breadcrumbTitle = document.getElementById('acBreadcrumbTitle');

            if (user && (user.id || user.phone)) {
                if (authWrap) authWrap.style.display = 'none';
                if (dashWrap) {
                    dashWrap.style.display = 'flex';
                    dashWrap.classList.add('active');
                }
                if (breadcrumbTitle) breadcrumbTitle.textContent = 'Member Dashboard';

                var nameEl = document.getElementById('dashUserName');
                var phoneEl = document.getElementById('dashUserPhone');
                var roleEl = document.getElementById('dashUserRoleBadge');
                var initEl = document.getElementById('dashUserInitials');

                if (nameEl) nameEl.textContent = user.name || 'Valued Member';
                if (phoneEl) phoneEl.textContent = user.phone || '+91 70463 63528';
                if (roleEl) roleEl.textContent = (user.role || 'Verified') + ' Member';

                if (initEl) {
                    var parts = (user.name || 'Member').split(' ');
                    var initials = parts[0].charAt(0) + (parts[1] ? parts[1].charAt(0) : '');
                    initEl.textContent = initials.toUpperCase();
                }

                // Update Bag / Saved Counts
                var cart = JSON.parse(localStorage.getItem('dtbrands_cart') || '[]');
                var wish = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]');
                var cEl = document.getElementById('dashCartCount');
                var wEl = document.getElementById('dashWishCount');
                if (cEl) cEl.textContent = cart.reduce(function(s, i){ return s + (i.qty||1); }, 0);
                if (wEl) wEl.textContent = wish.length;

                // Portal button
                var heroBtn = document.getElementById('dashHeroPortalBtn');
                var roleLower = (user.role || '').toLowerCase();
                if (heroBtn) {
                    if (roleLower.includes('wholesale')) {
                        heroBtn.style.display = 'inline-flex';
                        heroBtn.href = '/wholesale.php';
                        heroBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg><span>Open Wholesale Depot</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
                    } else if (roleLower.includes('reseller')) {
                        heroBtn.style.display = 'inline-flex';
                        heroBtn.href = '/reseller.php';
                        heroBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg><span>Open Reseller Hub</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
                    } else if (roleLower.includes('retailer')) {
                        heroBtn.style.display = 'inline-flex';
                        heroBtn.href = '/retailer.php';
                        heroBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg><span>Open Retailer Hub</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
                    } else {
                        heroBtn.style.display = 'none';
                    }
                }

                // Load real-time orders & addresses dynamically from database
                var profName = document.getElementById('dashProfName');
                var profEmail = document.getElementById('dashProfEmail');
                var profCity = document.getElementById('dashProfCity');
                var profState = document.getElementById('dashProfState');
                var profBiz = document.getElementById('dashProfBusiness');
                var profGstin = document.getElementById('dashProfGstin');
                if (profName) profName.value = user.name || '';
                if (profEmail) profEmail.value = user.email || '';
                if (profCity) profCity.value = user.city || '';
                if (profState) profState.value = user.state || '';
                if (profBiz) profBiz.value = user.business_name || '';
                if (profGstin) profGstin.value = user.gstin || '';
                window.loadCustomerLiveOrders(user.phone || user.rawPhone || '');
                window.loadCustomerAddresses();
                if (typeof window.dtInitPersonalLinkWidget === 'function') {
                    window.dtInitPersonalLinkWidget();
                }
            } else {
                if (authWrap) authWrap.style.display = 'grid';
                if (dashWrap) {
                    dashWrap.style.display = 'none';
                    dashWrap.classList.remove('active');
                }
                if (breadcrumbTitle) breadcrumbTitle.textContent = 'Sign In / Register';
                renderCountryDropdown();
            }
        };

        var dtCustOrderPollTimer = null;
        var dtCustOrderSig = '';
        var dtCustPollInFlight = false;
        function startCustomerLiveOrderPolling(phone) {
            if (dtCustOrderPollTimer) return;
            dtCustOrderPollTimer = setInterval(function () {
                if (dtCustPollInFlight || document.visibilityState === 'hidden') return;
                var u = window.DT_CURRENT_USER || window.DT_LOGGED_USER;
                if (!u || !u.id) return;
                dtCustPollInFlight = true;
                window.loadCustomerLiveOrders(phone || u.phone || u.rawPhone || '', { quiet: true });
            }, 15000);
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState === 'visible') {
                    var u = window.DT_CURRENT_USER || window.DT_LOGGED_USER;
                    if (u && u.id) window.loadCustomerLiveOrders(phone || u.phone || u.rawPhone || '', { quiet: true });
                }
            });
        }

        window.loadCustomerLiveOrders = function(phone, opts) {
            opts = opts || {};
            var listEl = document.getElementById('dashOrdersList');
            if (!listEl) return;

            if (!opts.quiet) {
                listEl.innerHTML = '<div style="padding: 24px; text-align: center; color: #8A681F; font-weight: 700;"><div style="display:inline-block; width:20px; height:20px; border:2px solid #8A681F; border-top-color:transparent; border-radius:50%; animation:dtSpin 0.8s linear infinite; margin-bottom:8px;"></div><div>Loading your live orders...</div></div><style>@keyframes dtSpin{to{transform:rotate(360deg);}}</style>';
            }

            var url = '/api/orders.php?action=my_orders&_t=' + Date.now() + (phone ? ('&phone=' + encodeURIComponent(phone)) : '');

            fetch(url, { credentials: 'same-origin', cache: 'no-store' })
                .then(function(res) {
                    if (res.status === 401) {
                        localStorage.removeItem('dtbrands_user');
                        if (typeof window.checkUserAuth === 'function') window.checkUserAuth();
                        return null;
                    }
                    return res.json();
                })
                .then(function(data) {
                    dtCustPollInFlight = false;
                    if (!data) return;
                    startCustomerLiveOrderPolling(phone);
                    if (!data.success || !Array.isArray(data.orders) || data.orders.length === 0) {
                        dtCustOrderSig = '0';
                        window.DT_CUSTOMER_ORDERS = [];
                        listEl.innerHTML = '<div style="padding: 32px 16px; text-align: center; background: #FAF8F4; border: 1.5px dashed #D4AF37; border-radius: 12px;"><svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#8A681F" stroke-width="2" style="margin-bottom: 10px;"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg><h4 style="margin: 0 0 6px 0; font-size: 1.05rem; font-weight: 800; color: #181512;">No orders placed yet</h4><p style="margin: 0 0 16px 0; font-size: 0.82rem; color: #64748B;">Explore our pure handloom silk sarees, bridal lehengas, and designer fabrics.</p><a href="/shop.php" class="dt-btn-gold" style="display: inline-flex; width: auto; padding: 10px 24px; font-size: 0.84rem; text-decoration: none; margin: 0 auto;">Explore Luxury Collection <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></a></div>';
                        return;
                    }

                    var nextSig = data.orders.map(function (o) {
                        return [o.order_number || o.id, o.fulfillment_status || o.status || '', o.tracking_number || '', o.courier_name || '', o.payment_status || ''].join(':');
                    }).join('|');
                    if (opts.quiet && dtCustOrderSig && nextSig === dtCustOrderSig) {
                        return;
                    }
                    dtCustOrderSig = nextSig;

                    window.DT_CUSTOMER_ORDERS = data.orders;
                    var html = '';
                    data.orders.forEach(function(ord, idx) {
                        var st = (ord.fulfillment_status || ord.status || 'processing').toLowerCase();
                        var stClass = 'status-' + st.replace(/[^a-z0-9]+/g, '-');
                        var stLabel = st.replace(/_/g, ' ').toUpperCase();
                        var ordNum = ord.order_number || ('DTB-' + ord.id);
                        var created = ord.created_at ? new Date(String(ord.created_at).replace(' ', 'T')).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : (ord.date || 'Recent');
                        var amount = parseFloat(ord.total_amount || ord.total || ord.amount || 0).toLocaleString('en-IN');
                        var payLabel = (ord.payment_method || ord.payment || 'Online') + ' • ' + String(ord.payment_status || 'pending').toUpperCase();
                        var waMsg = encodeURIComponent("Namaste DT Brand's, please share tracking update for Order #" + ordNum);
                        var waUrl = "https://api.whatsapp.com/send?phone=917046363528&text=" + waMsg;

                        var items = Array.isArray(ord.items) ? ord.items : [];
                        var itemsHtml = '';

                        if (items.length > 0) {
                            items.forEach(function(it) {
                                var title = String(it.product_title || it.product_name || it.name || 'Handloom Ethnic Silk Saree').replace(/</g, '&lt;');
                                var thumb = it.img || it.image || it.primary_image || '/assets/images/placeholder-product.svg';
                                var varText = [];
                                if (it.sku) varText.push('SKU: ' + it.sku);
                                if (it.variant_color) varText.push('Color: ' + it.variant_color);
                                if (it.variant_size) varText.push('Size: ' + it.variant_size);
                                var qty = it.quantity || it.qty || 1;
                                var price = parseFloat(it.unit_price || it.price || 0).toLocaleString('en-IN');

                                itemsHtml += '<div style="display:flex; align-items:center; gap:12px; margin-bottom:8px; border-bottom:1px dashed rgba(0,0,0,0.06); padding-bottom:8px;"><img src="' + thumb + '" alt="' + title + '" class="order-thumb" onerror="this.src=\'/assets/images/placeholder-product.svg\';"><div style="flex:1;"><div style="font-weight:800; color:#111827; font-size:0.88rem;">' + title + '</div><div style="font-size:0.75rem; color:#64748B; margin-top:2px;">' + (varText.length ? varText.join(' • ') + ' • ' : '') + 'Qty: ' + qty + ' • ₹' + price + '</div></div></div>';
                            });
                        } else {
                            itemsHtml = '<div style="display:flex; align-items:center; gap:12px;"><img src="/assets/images/placeholder-product.svg" alt="Order Item" class="order-thumb"><div><div style="font-weight:800; color:#111827;">' + String(ord.productName || ('Order #' + ordNum)).replace(/</g, '&lt;') + '</div><div style="font-size:0.75rem; color:#64748B; margin-top:2px;">Qty: ' + (ord.qty || 1) + '</div></div></div>';
                        }

                        html += '<div class="order-box">' +
                            '<div class="order-top">' +
                                '<div>' +
                                    '<span class="order-id">Order #' + String(ordNum).replace(/</g, '&lt;') + '</span>' +
                                    '<div style="font-size:0.74rem; color:#64748B; margin-top:2px;">Placed on ' + created + ' • ' + String(payLabel).replace(/</g, '&lt;') + '</div>' +
                                '</div>' +
                                '<span class="order-status-badge ' + stClass + '">' + stLabel + '</span>' +
                            '</div>' +
                            '<div>' + itemsHtml + '</div>' +
                            (ord.tracking_number ? ('<div style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:6px; padding:6px 10px; font-size:0.75rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin:8px 0;"><span style="color:#64748B;">Courier: <strong style="color:#181512;">' + String(ord.courier_name || ord.courier || 'Courier Partner').replace(/</g, '&lt;') + '</strong></span><span style="font-family:monospace; font-weight:700; color:#8A681F;">AWB: ' + String(ord.tracking_number).replace(/</g, '&lt;') + '</span></div>') : '') +
                            '<div style="margin-top:10px; padding-top:10px; border-top:1.5px solid #F1ECE1; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                                '<div style="font-size:0.88rem; font-weight:700; color:#111827;">' +
                                    'Total: <span style="color:#8A681F; font-size:1.05rem; font-weight:800;">₹' + amount + '</span>' +
                                '</div>' +
                                '<div style="display:flex; gap:8px; flex-wrap:wrap;">' +
                                    '<button type="button" onclick="window.openCustomerOrderInvoice(' + idx + ', false)" class="dt-btn-pale" style="display:inline-flex; align-items:center; gap:5px; padding:6px 12px; font-size:0.75rem; font-weight:700; border-radius:8px; cursor:pointer;">' +
                                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>' +
                                        '<span>Invoice Details</span>' +
                                    '</button>' +
                                    '<button type="button" onclick="window.openCustomerOrderInvoice(' + idx + ', true)" class="dt-btn-gold" style="display:inline-flex; align-items:center; gap:5px; width:auto; padding:6px 12px; font-size:0.75rem; font-weight:800; border-radius:8px; cursor:pointer; height:auto;">' +
                                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>' +
                                        '<span>PDF Bill</span>' +
                                    '</button>' +
                                    '<a href="/track.php?order_number=' + encodeURIComponent(ordNum) + '&phone=' + encodeURIComponent(ord.customer_phone || phone || '') + '" class="dt-btn-pale" style="display:inline-flex; align-items:center; gap:5px; padding:6px 12px; font-size:0.75rem; font-weight:700; text-decoration:none; border-radius:8px;">' +
                                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
                                        '<span>Live Track</span>' +
                                    '</a>' +
                                    '<a href="' + waUrl + '" target="_blank" class="dt-btn-emerald" style="display:inline-flex; align-items:center; gap:5px; width:auto; padding:6px 12px; font-size:0.75rem; height:auto; text-decoration:none; border-radius:8px;">' +
                                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>' +
                                        '<span>WhatsApp</span>' +
                                    '</a>' +
                                    ((['pending', 'processing', 'unfulfilled'].indexOf(st) !== -1) ? (
                                        '<button type="button" onclick="window.cancelCustomerOrder(\'' + String(ordNum).replace(/'/g, '') + '\', this)" class="dt-btn-pale" style="display:inline-flex; align-items:center; gap:5px; padding:6px 12px; font-size:0.75rem; font-weight:700; border-radius:8px; cursor:pointer; color:#B91C1C; border-color:#FECACA; background:#FEF2F2;">' +
                                            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>' +
                                            '<span>Cancel</span>' +
                                        '</button>'
                                    ) : '') +
                                '</div>' +
                            '</div>' +
                        '</div>';
                    });

                    listEl.innerHTML = html;
                })
                .catch(function(err) {
                    dtCustPollInFlight = false;
                    console.error("Orders load error:", err);
                    if (!opts.quiet) {
                        listEl.innerHTML = '<div style="padding:20px; text-align:center; color:#DC2626; font-size:0.85rem;">Could not load live order history. Please check your network connection.</div>';
                    }
                });
        };

        window.cancelCustomerOrder = function(orderNum, btnEl) {
            if (!orderNum) return;
            var proceed = function() {
                if (btnEl) { btnEl.disabled = true; }
                var csrf = (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').getAttribute('content')) || window.DT_CSRF_TOKEN || '';
                fetch('/api/orders.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                    body: JSON.stringify({ action: 'cancel', order_number: orderNum, reason: 'Cancelled by buyer in My Orders', csrf_token: csrf })
                })
                .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, d: d }; }); })
                .then(function(wrap) {
                    if (wrap.ok && wrap.d && wrap.d.success) {
                        showAccountNotice('Order #' + orderNum + ' cancelled cleanly and reserved stock released.', 'success');
                        if (typeof window.loadCustomerOrders === 'function') window.loadCustomerOrders();
                    } else {
                        if (btnEl) btnEl.disabled = false;
                        showAccountNotice((wrap.d && wrap.d.message) || 'Could not cancel order.', 'error');
                    }
                })
                .catch(function() {
                    if (btnEl) btnEl.disabled = false;
                    showAccountNotice('Network error while cancelling order. Please try again.', 'error');
                });
            };
            if (typeof window.dtConfirm === 'function') {
                window.dtConfirm('Cancel order #' + orderNum + '? Reserved items will be released immediately.', { title: 'Cancel Order' }).then(function(yes) {
                    if (yes) proceed();
                });
            } else {
                proceed();
            }
        };

        function showAccountNotice(msg, type) {
            var isErr = (type === 'error' || !type);
            var alertBox = document.getElementById('acInlineAlert');
            if (alertBox) {
                alertBox.style.display = 'flex';
                alertBox.style.background = isErr ? '#FEF2F2' : '#DCFCE7';
                alertBox.style.color = isErr ? '#991B1B' : '#166534';
                alertBox.style.border = isErr ? '1.5px solid #FECACA' : '1.5px solid #BBF7D0';
                alertBox.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="flex-shrink:0; margin-top:1px;">' +
                    (isErr
                        ? '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>'
                        : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>') +
                    '</svg><span>' + String(msg || '').replace(/</g, '&lt;') + '</span>';
            }
            if (typeof window.showToast === 'function') {
                window.showToast(msg, type || 'error');
            } else {
                var container = document.getElementById('dtToastContainer');
                if (!container) {
                    container = document.createElement('div');
                    container.id = 'dtToastContainer';
                    container.className = 'dt-toast-container';
                    document.body.appendChild(container);
                }
                var t = document.createElement('div');
                t.className = 'dt-toast';
                t.style.cssText = 'padding:12px 18px; background:#181512; color:#FAF5E8; border:1px solid #D4AF37; border-radius:10px; margin-bottom:10px; font-size:0.88rem; font-weight:600; box-shadow:0 8px 24px rgba(0,0,0,0.3); display:flex; align-items:center; gap:8px;';
                t.innerHTML = '<span>' + String(msg || '').replace(/</g, '&lt;') + '</span>';
                container.appendChild(t);
                setTimeout(function() {
                    t.style.opacity = '0';
                    t.style.transition = 'opacity 0.3s ease';
                    setTimeout(function() { t.remove(); }, 300);
                }, 3500);
            }
        }

        function acFormatUserRecord(u, fallbackPhone) {
            var lType = String(u.type || 'customer').toLowerCase();
            if (lType === 'wholesaler') lType = 'wholesale';
            if (lType === 'retail') lType = 'customer';
            var roleName = lType === 'wholesale' ? 'Wholesaler' : (lType === 'reseller' ? 'Reseller' : (lType === 'retailer' ? 'Retailer' : 'Customer'));
            return {
                id: u.id,
                name: u.name || 'Valued Member',
                business_name: u.business_name || '',
                phone: u.phone || fallbackPhone || '',
                rawPhone: String(u.phone || fallbackPhone || '').replace(/\D/g, '').slice(-10),
                email: u.email || '',
                role: roleName,
                type: lType,
                tier: u.tier || 'Standard',
                country: 'India',
                state: u.state || 'Gujarat',
                city: u.city || 'Surat',
                gstin: u.gstin || '',
                pan: u.pan || ''
            };
        }

        window.handleLoginSubmit = function() {
            var input = document.getElementById('loginPhone').value.trim();
            var passEl = document.getElementById('loginPass');
            var pass = passEl ? passEl.value.trim() : '';
            if (!input || !pass) {
                showAccountNotice('Please enter your WhatsApp number/email and password.', 'error');
                return;
            }

            var btn = document.getElementById('loginSubmitBtn');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span>Verifying credentials...</span>';
            }

            var params = new URLSearchParams();
            params.append('action', 'login');
            params.append('identity', input);
            params.append('password', pass);
            if (window.dtLoginOtpToken) params.append('verification_token', window.dtLoginOtpToken);

            fetch('/api/auth.php', {
                method: 'POST',
                credentials: 'same-origin',
                body: params
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg><span>Sign In to Account</span>';
                }

                if (data.success && data.user) {
                    window.dtLoginOtpToken = '';
                    if (data.csrf_token) {
                        window.DT_CSRF_TOKEN = data.csrf_token;
                        var mc1 = document.querySelector('meta[name="csrf-token"]');
                        if (mc1) mc1.setAttribute('content', data.csrf_token);
                    }
                    var userData = acFormatUserRecord(data.user, '');
                    localStorage.setItem('dtbrands_user', JSON.stringify(userData));
                    window.DT_CURRENT_USER = userData;
                    if (data.personal_link) {
                        window.DT_PERSONAL_LINK = data.personal_link;
                        window.dtPersonalLink = data.personal_link;
                    }
                    showAccountNotice(data.message || 'Signed in successfully!', 'success');

                    var lType = userData.type;
                    if (lType === 'wholesale') {
                        window.location.href = '/wholesale.php';
                    } else if (lType === 'retailer') {
                        window.location.href = '/retailer.php';
                    } else if (lType === 'reseller') {
                        window.location.href = '/reseller.php';
                    } else {
                        checkUserAuth();
                    }
                } else if (data && data.require_otp) {
                    toggleLoginOtpBox(true);
                    showAccountNotice(data.message || 'Please verify your WhatsApp OTP to sign in.', 'error');
                    if (data.phone) {
                        sendWhatsAppAuthOtp('login', data.phone);
                    }
                } else {
                    showAccountNotice(data.message || 'Login failed. Please verify your credentials.', 'error');
                }
            })
            .catch(function() {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg><span>Sign In to Account</span>';
                }
                showAccountNotice('Unable to reach server. Please check your connection.', 'error');
            });
        };

        window.handleRegisterSubmit = function() {
            var name = document.getElementById('regName').value.trim();
            var emailEl = document.getElementById('regEmail');
            var email = emailEl ? emailEl.value.trim() : '';
            var bizEl = document.getElementById('regBusinessName');
            var gstEl = document.getElementById('regGstin');
            var phone = document.getElementById('regPhone').value.trim();
            var city = document.getElementById('regCity').value.trim();
            var passEl = document.getElementById('regPass');
            var pass = passEl ? passEl.value.trim() : '';

            if (!name) { showAccountNotice('Please enter your full name.', 'error'); return; }
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showAccountNotice('Please enter a valid email address.', 'error');
                return;
            }
            if (pass.length < 6) { showAccountNotice('Password must be at least 6 characters.', 'error'); return; }
            var expected = selectedCountry.digits || 10;
            if (!phone || phone.length !== expected) {
                showAccountNotice('Please enter a valid ' + expected + '-digit WhatsApp number.', 'error');
                return;
            }

            var typeCode = (window.currentRegFlow === 'customer' || selectedRole === 'Customer')
                ? 'customer'
                : (selectedRole === 'Wholesaler' ? 'wholesale' : (selectedRole === 'Reseller' ? 'reseller' : 'retailer'));

            var fullPhone = selectedCountry.dial + ' ' + phone;

            var params = new URLSearchParams();
            params.append('action', 'register');
            params.append('name', name);
            params.append('phone', fullPhone);
            if (window.dtRegOtpToken) params.append('verification_token', window.dtRegOtpToken);
            if (email) params.append('email', email);
            if (bizEl && bizEl.value.trim()) params.append('business_name', bizEl.value.trim());
            if (gstEl && gstEl.value.trim()) params.append('gstin', gstEl.value.trim().toUpperCase());
            params.append('password', pass);
            params.append('type', typeCode);
            params.append('city', city || 'Surat');
            params.append('state', selectedState);
            try {
                var regQs = new URLSearchParams(window.location.search || '');
                var invCode = regQs.get('invite') || regQs.get('ref') || '';
                if (invCode) params.append('referral_code', invCode);
            } catch (e) {}

            var regBtn = document.getElementById('regSubmitBtn');
            var submitSpan = document.getElementById('regSubmitBtnSpan');
            if (submitSpan) submitSpan.textContent = 'Creating Account...';
            if (regBtn) regBtn.disabled = true;

            fetch('/api/auth.php', {
                method: 'POST',
                credentials: 'same-origin',
                body: params
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (regBtn) regBtn.disabled = false;
                if (submitSpan) {
                    submitSpan.textContent = (window.currentRegFlow === 'customer') ? 'Create Customer Account' : 'Create Business Account';
                }
                if (data && data.success && data.user) {
                    if (data.csrf_token) {
                        window.DT_CSRF_TOKEN = data.csrf_token;
                        var mc2 = document.querySelector('meta[name="csrf-token"]');
                        if (mc2) mc2.setAttribute('content', data.csrf_token);
                    }
                    var userData = acFormatUserRecord(data.user, phone);
                    localStorage.setItem('dtbrands_user', JSON.stringify(userData));
                    window.DT_CURRENT_USER = userData;
                    if (data.personal_link) {
                        window.DT_PERSONAL_LINK = data.personal_link;
                        window.dtPersonalLink = data.personal_link;
                    }
                    showAccountNotice(data.message || 'Account created successfully!', 'success');

                    var srvType = userData.type;
                    if (srvType === 'wholesale') {
                        window.location.href = '/wholesale.php';
                    } else if (srvType === 'retailer') {
                        window.location.href = '/retailer.php';
                    } else if (srvType === 'reseller') {
                        window.location.href = '/reseller.php';
                    } else {
                        checkUserAuth();
                    }
                } else if (data && data.require_otp && !data.success) {
                    var rw = document.getElementById('regOtpWrap');
                    if (rw) rw.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    showAccountNotice(data.message || 'Please verify your WhatsApp OTP first.', 'error');
                } else if (data && data.already_registered && !data.success) {
                    switchAuthTab('login');
                    showAccountNotice(data.message || 'This WhatsApp number or email is already registered. Please sign in.', 'error');
                    var loginInput = document.getElementById('loginPhone');
                    var loginPassInput = document.getElementById('loginPass');
                    if (loginInput) loginInput.value = email || phone;
                    if (loginPassInput && pass) loginPassInput.value = pass;
                } else {
                    showAccountNotice((data && data.message) ? data.message : 'Registration failed. Please check your details.', 'error');
                }
            })
            .catch(function() {
                if (regBtn) regBtn.disabled = false;
                if (submitSpan) {
                    submitSpan.textContent = (window.currentRegFlow === 'customer') ? 'Create Customer Account' : 'Create Business Account';
                }
                showAccountNotice('Unable to reach server. Please try again.', 'error');
            });
        };

        window.dtRegOtpToken = '';
        window.dtLoginOtpToken = '';

        window.toggleLoginOtpBox = function(show) {
            var box = document.getElementById('loginOtpBox');
            if (!box) return;
            var next = typeof show === 'boolean' ? show : box.style.display === 'none';
            box.style.display = next ? 'flex' : 'none';
        };

        window.sendWhatsAppAuthOtp = function(purpose, overridePhone) {
            var raw = overridePhone || (purpose === 'register'
                ? (document.getElementById('regPhone')?.value || '')
                : (document.getElementById('loginPhone')?.value || ''));
            var digits = String(raw || '').replace(/\D+/g, '').slice(-10);
            if (digits.length < 10) {
                showAccountNotice('Please enter a valid 10-digit WhatsApp number first.', 'error');
                return;
            }
            var btn = document.getElementById(purpose === 'register' ? 'regSendOtpBtn' : 'loginSendOtpBtn');
            var origText = btn ? btn.textContent : '';
            if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
            var p = new URLSearchParams();
            p.append('action', 'send_otp');
            p.append('channel', 'whatsapp');
            p.append('purpose', purpose || 'verification');
            p.append('identity', digits);
            fetch('/api/auth.php', { method: 'POST', credentials: 'same-origin', body: p })
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (btn) { btn.disabled = false; btn.textContent = origText || 'Send OTP'; }
                showAccountNotice((d && d.message) || (d && d.success ? 'OTP sent to WhatsApp!' : 'Could not send OTP.'), d && d.success ? 'success' : 'error');
                if (d && d.success) {
                    var target = document.getElementById(purpose === 'register' ? 'regOtpCode' : 'loginOtpCode');
                    if (target) target.focus();
                }
            })
            .catch(function() {
                if (btn) { btn.disabled = false; btn.textContent = origText || 'Send OTP'; }
                showAccountNotice('Network error sending WhatsApp OTP.', 'error');
            });
        };

        window.verifyRegWhatsAppOtp = function() {
            var digits = String(document.getElementById('regPhone')?.value || '').replace(/\D+/g, '').slice(-10);
            var code = String(document.getElementById('regOtpCode')?.value || '').replace(/\D+/g, '').trim();
            if (digits.length < 10 || code.length !== 6) {
                showAccountNotice('Enter your 10-digit WhatsApp number and 6-digit OTP code.', 'error');
                return;
            }
            var btn = document.getElementById('regVerifyOtpBtn');
            if (btn) { btn.disabled = true; btn.textContent = 'Checking...'; }
            var p = new URLSearchParams();
            p.append('action', 'verify_otp');
            p.append('channel', 'whatsapp');
            p.append('identity', digits);
            p.append('code', code);
            fetch('/api/auth.php', { method: 'POST', credentials: 'same-origin', body: p })
            .then(function(r) { return r.json(); })
            .then(function(d) {
                if (btn) { btn.disabled = false; btn.textContent = 'Verify'; }
                if (d && d.success && d.verification_token) {
                    window.dtRegOtpToken = d.verification_token;
                    var badge = document.getElementById('regOtpVerifiedBadge');
                    if (badge) badge.style.display = 'inline-flex';
                    showAccountNotice('WhatsApp number verified! Now tap Create Account.', 'success');
                } else {
                    showAccountNotice((d && d.message) || 'Invalid or expired OTP.', 'error');
                }
            })
            .catch(function() {
                if (btn) { btn.disabled = false; btn.textContent = 'Verify'; }
                showAccountNotice('Network error verifying OTP.', 'error');
            });
        };

        window.verifyAndLoginWithOtp = function() {
            var rawId = String(document.getElementById('loginPhone')?.value || '').trim();
            var digits = rawId.replace(/\D+/g, '').slice(-10);
            var code = String(document.getElementById('loginOtpCode')?.value || '').replace(/\D+/g, '').trim();
            if (digits.length < 10 || code.length !== 6) {
                showAccountNotice('Enter your 10-digit WhatsApp number and 6-digit OTP code.', 'error');
                return;
            }
            var btn = document.getElementById('loginVerifyOtpBtn');
            if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }
            var vp = new URLSearchParams();
            vp.append('action', 'verify_otp');
            vp.append('channel', 'whatsapp');
            vp.append('identity', digits);
            vp.append('code', code);
            fetch('/api/auth.php', { method: 'POST', credentials: 'same-origin', body: vp })
            .then(function(r) { return r.json(); })
            .then(function(vd) {
                if (!vd || !vd.success || !vd.verification_token) {
                    if (btn) { btn.disabled = false; btn.textContent = 'Verify OTP & Sign In'; }
                    showAccountNotice((vd && vd.message) || 'Invalid or expired OTP.', 'error');
                    return;
                }
                window.dtLoginOtpToken = vd.verification_token;
                var badge = document.getElementById('loginOtpBadge');
                if (badge) badge.style.display = 'inline-flex';
                var lp = new URLSearchParams();
                lp.append('action', 'login');
                lp.append('identity', digits);
                lp.append('verification_token', vd.verification_token);
                var pwd = String(document.getElementById('loginPass')?.value || '');
                if (pwd) lp.append('password', pwd);
                else lp.append('otp_login', '1');
                return fetch('/api/auth.php', { method: 'POST', credentials: 'same-origin', body: lp })
                    .then(function(r) { return r.json(); })
                    .then(function(ld) {
                        if (btn) { btn.disabled = false; btn.textContent = 'Verify OTP & Sign In'; }
                        if (ld && ld.success && ld.user) {
                            var u = acFormatUserRecord(ld.user, digits);
                            localStorage.setItem('dtbrands_user', JSON.stringify(u));
                            window.DT_CURRENT_USER = u;
                            showAccountNotice(ld.message || 'Signed in with WhatsApp OTP!', 'success');
                            if (u.type === 'wholesale') window.location.href = '/wholesale.php';
                            else if (u.type === 'retailer') window.location.href = '/retailer.php';
                            else if (u.type === 'reseller') window.location.href = '/reseller.php';
                            else checkUserAuth();
                        } else {
                            showAccountNotice((ld && ld.message) || 'Sign in failed.', 'error');
                        }
                    });
            })
            .catch(function() {
                if (btn) { btn.disabled = false; btn.textContent = 'Verify OTP & Sign In'; }
                showAccountNotice('Network error signing in with OTP.', 'error');
            });
        };

        document.addEventListener('DOMContentLoaded', function() {
            var regPhEl = document.getElementById('regPhone');
            if (regPhEl) {
                regPhEl.addEventListener('input', function() {
                    window.dtRegOtpToken = '';
                    var b = document.getElementById('regOtpVerifiedBadge');
                    if (b) b.style.display = 'none';
                });
            }
            fetch('/api/auth.php?action=otp_policy', { credentials: 'same-origin', cache: 'no-store' })
                .then(function(r) { return r.json(); })
                .then(function(p) {
                    if (p && p.success) {
                        var rt = document.getElementById('regOtpReqTag');
                        if (rt) rt.style.display = p.require_register_otp ? 'inline' : 'none';
                    }
                })
                .catch(function() {});
        });

        window.toggleForgotResetStep = function(show) {
            var box = document.getElementById('forgotResetStep');
            if (!box) return;
            var next = typeof show === 'boolean' ? show : box.style.display === 'none';
            box.style.display = next ? 'flex' : 'none';
        };

        window.handleForgotSubmit = function() {
            var input = document.getElementById('forgotInput').value.trim();
            if (!input) {
                showAccountNotice('Please enter your WhatsApp number or email address.', 'error');
                return;
            }
            var btn = document.getElementById('forgotSendBtn');
            if (btn) btn.disabled = true;
            var params = new URLSearchParams();
            params.append('action', 'forgot_password');
            params.append('identity', input);
            fetch('/api/auth.php', {
                method: 'POST',
                credentials: 'same-origin',
                body: params
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) btn.disabled = false;
                showAccountNotice(data.message || 'Verification code requested.', data && data.success ? 'success' : 'error');
                if (data && data.success) {
                    toggleForgotResetStep(true);
                }
            })
            .catch(function() {
                if (btn) btn.disabled = false;
                showAccountNotice('Unable to reach password recovery service.', 'error');
            });
        };

        window.handleResetPasswordSubmit = function() {
            var identity = document.getElementById('forgotInput').value.trim();
            var code = (document.getElementById('forgotResetCode') || {}).value ? document.getElementById('forgotResetCode').value.trim() : '';
            var newPw = (document.getElementById('forgotResetNewPass') || {}).value ? document.getElementById('forgotResetNewPass').value.trim() : '';
            if (!identity || !code || newPw.length < 6) {
                showAccountNotice('Enter your email/phone, 6-digit reset code, and a 6+ char new password.', 'error');
                return;
            }
            var btn = document.getElementById('forgotResetBtn');
            if (btn) btn.disabled = true;
            var params = new URLSearchParams();
            params.append('action', 'reset_password');
            params.append('identity', identity);
            params.append('code', code);
            params.append('new_password', newPw);
            fetch('/api/auth.php', {
                method: 'POST',
                credentials: 'same-origin',
                body: params
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) btn.disabled = false;
                if (data && data.success) {
                    if (data.user) {
                        var u = acFormatUserRecord(data.user, '');
                        localStorage.setItem('dtbrands_user', JSON.stringify(u));
                        window.DT_CURRENT_USER = u;
                        showAccountNotice(data.message || 'Password updated and signed in!', 'success');
                        if (u.type === 'wholesale') window.location.href = '/wholesale.php';
                        else if (u.type === 'retailer') window.location.href = '/retailer.php';
                        else if (u.type === 'reseller') window.location.href = '/reseller.php';
                        else checkUserAuth();
                    } else {
                        switchAuthTab('login');
                        showAccountNotice(data.message || 'Password reset complete. Please sign in.', 'success');
                    }
                } else {
                    showAccountNotice((data && data.message) || 'Verification code invalid or expired.', 'error');
                }
            })
            .catch(function() {
                if (btn) btn.disabled = false;
                showAccountNotice('Network error verifying reset code.', 'error');
            });
        };

        window.handleProfileSaveSubmit = function() {
            var name = document.getElementById('dashProfName').value.trim();
            var email = document.getElementById('dashProfEmail').value.trim();
            var city = document.getElementById('dashProfCity').value.trim();
            var state = document.getElementById('dashProfState').value.trim();
            var businessName = document.getElementById('dashProfBusiness').value.trim();
            var gstin = document.getElementById('dashProfGstin').value.trim().toUpperCase();
            if (!name) { showAccountNotice('Full name is required.', 'error'); return; }
            var btn = document.getElementById('dashProfSaveBtn');
            if (btn) btn.disabled = true;
            fetch('/api/auth.php?action=update_profile', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.DT_CSRF_TOKEN || '' },
                body: JSON.stringify({
                    action: 'update_profile',
                    csrf_token: window.DT_CSRF_TOKEN || '',
                    name: name,
                    email: email,
                    city: city,
                    state: state,
                    business_name: businessName,
                    gstin: gstin
                })
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) btn.disabled = false;
                if (data && data.success && data.user) {
                    var u = acFormatUserRecord(data.user, '');
                    localStorage.setItem('dtbrands_user', JSON.stringify(u));
                    window.DT_CURRENT_USER = u;
                    checkUserAuth();
                    showAccountNotice(data.message || 'Profile saved!', 'success');
                } else {
                    showAccountNotice((data && data.message) || 'Profile update failed.', 'error');
                }
            })
            .catch(function() {
                if (btn) btn.disabled = false;
                showAccountNotice('Unable to save profile right now.', 'error');
            });
        };

        window.handleChangePasswordSubmit = function() {
            var cur = document.getElementById('dashCurPass').value;
            var nw = document.getElementById('dashNewPass').value;
            if (nw.length < 6) {
                showAccountNotice('New password must be at least 6 characters.', 'error');
                return;
            }
            var btn = document.getElementById('dashPassSaveBtn');
            if (btn) btn.disabled = true;
            fetch('/api/auth.php?action=change_password', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.DT_CSRF_TOKEN || '' },
                body: JSON.stringify({
                    action: 'change_password',
                    csrf_token: window.DT_CSRF_TOKEN || '',
                    current_password: cur,
                    new_password: nw
                })
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) btn.disabled = false;
                if (data && data.success) {
                    document.getElementById('dashCurPass').value = '';
                    document.getElementById('dashNewPass').value = '';
                    showAccountNotice(data.message || 'Password updated!', 'success');
                } else {
                    showAccountNotice((data && data.message) || 'Could not update password.', 'error');
                }
            })
            .catch(function() {
                if (btn) btn.disabled = false;
                showAccountNotice('Network error updating password.', 'error');
            });
        };

        window.toggleAddAddressForm = function(force) {
            var f = document.getElementById('dashAddressForm');
            if (!f) return;
            var show = typeof force === 'boolean' ? force : f.style.display === 'none';
            f.style.display = show ? 'flex' : 'none';
            if (show) {
                try {
                    var u = JSON.parse(localStorage.getItem('dtbrands_user') || '{}');
                    if (u.name && !document.getElementById('addrRecipient').value) document.getElementById('addrRecipient').value = u.name;
                    if (u.phone && !document.getElementById('addrPhone').value) document.getElementById('addrPhone').value = u.phone;
                    if (u.city && !document.getElementById('addrCity').value) document.getElementById('addrCity').value = u.city;
                    if (u.state && !document.getElementById('addrState').value) document.getElementById('addrState').value = u.state;
                } catch(e) {}
            }
        };

        window.loadCustomerAddresses = function() {
            var box = document.getElementById('dashAddressesList');
            if (!box) return;
            fetch('/api/auth.php?action=get_addresses', { credentials: 'same-origin' })
                .then(function(res) { return res.json(); })
                .then(function(data) {
                    if (!data || !data.success) {
                        box.innerHTML = '<div style="padding:16px; text-align:center; color:#64748B; font-size:0.82rem;">Sign in to manage delivery addresses.</div>';
                        return;
                    }
                    var list = Array.isArray(data.addresses) ? data.addresses : [];
                    window.DT_SAVED_ADDRESSES = list;
                    if (list.length === 0) {
                        box.innerHTML = '<div style="padding:18px; text-align:center; background:#FAF8F4; border:1px dashed #D4AF37; border-radius:10px; color:#64748B; font-size:0.82rem;">No saved addresses yet. Add your first delivery address above for faster checkout.</div>';
                        return;
                    }
                    box.innerHTML = list.map(function(a) {
                        var isDef = Number(a.is_default) === 1;
                        return '<div style="background:#FAF8F4; border:1.5px solid ' + (isDef ? '#D4AF37' : '#EAE5D9') + '; border-radius:10px; padding:12px 14px;">' +
                            '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px;">' +
                                '<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">' +
                                    '<strong style="font-size:0.86rem; color:#111827;">' + String(a.recipient_name || 'Recipient').replace(/</g, '&lt;') + '</strong>' +
                                    '<span style="font-size:0.68rem; font-weight:700; padding:2px 8px; border-radius:999px; background:#F5ECCE; color:#705114; text-transform:uppercase;">' + String(a.label || a.address_type || 'Shipping').replace(/</g, '&lt;') + '</span>' +
                                    (isDef ? '<span style="font-size:0.68rem; font-weight:800; padding:2px 8px; border-radius:999px; background:#DCFCE7; color:#15803D;">DEFAULT</span>' : '') +
                                '</div>' +
                                '<div style="display:flex; gap:6px;">' +
                                    (!isDef ? '<button type="button" class="dt-btn dt-btn-pale" style="padding:4px 10px; font-size:0.7rem;" onclick="handleSetDefaultAddress(' + Number(a.id) + ')">Set Default</button>' : '') +
                                    (list.length > 1 ? '<button type="button" class="dt-btn dt-btn-pale" style="padding:4px 10px; font-size:0.7rem; color:#DC2626; border-color:#FECACA;" onclick="handleDeleteAddress(' + Number(a.id) + ')">Delete</button>' : '') +
                                '</div>' +
                            '</div>' +
                            '<div style="font-size:0.78rem; color:#334155; line-height:1.45;">' +
                                String(a.address_line1 || '').replace(/</g, '&lt;') +
                                (a.address_line2 ? ', ' + String(a.address_line2).replace(/</g, '&lt;') : '') +
                                '<br>' + String(a.city || '').replace(/</g, '&lt;') + ', ' + String(a.state || '').replace(/</g, '&lt;') + ' - ' + String(a.pincode || '').replace(/</g, '&lt;') +
                                (a.phone ? ' • Phone: ' + String(a.phone).replace(/</g, '&lt;') : '') +
                            '</div>' +
                        '</div>';
                    }).join('');
                })
                .catch(function() {
                    box.innerHTML = '<div style="padding:14px; text-align:center; color:#DC2626; font-size:0.8rem;">Could not load addresses.</div>';
                });
        };

        window.handleSaveAddressSubmit = function() {
            var payload = {
                action: 'save_address',
                csrf_token: window.DT_CSRF_TOKEN || '',
                label: document.getElementById('addrLabel').value.trim() || 'Home',
                recipient_name: document.getElementById('addrRecipient').value.trim(),
                phone: document.getElementById('addrPhone').value.trim(),
                address_line1: document.getElementById('addrLine1').value.trim(),
                address_line2: document.getElementById('addrLine2').value.trim(),
                city: document.getElementById('addrCity').value.trim(),
                state: document.getElementById('addrState').value.trim(),
                pincode: document.getElementById('addrPincode').value.trim(),
                address_type: 'shipping',
                is_default: document.getElementById('addrIsDefault').checked ? 1 : 0
            };
            var btn = document.getElementById('addrSaveBtn');
            if (btn) btn.disabled = true;
            fetch('/api/auth.php?action=save_address', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.DT_CSRF_TOKEN || '' },
                body: JSON.stringify(payload)
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                if (btn) btn.disabled = false;
                if (data && data.success) {
                    toggleAddAddressForm(false);
                    document.getElementById('addrLine1').value = '';
                    document.getElementById('addrLine2').value = '';
                    loadCustomerAddresses();
                    showAccountNotice(data.message || 'Address saved!', 'success');
                } else {
                    showAccountNotice((data && data.message) || 'Could not save address.', 'error');
                }
            })
            .catch(function() {
                if (btn) btn.disabled = false;
                showAccountNotice('Network error saving address.', 'error');
            });
        };

        window.handleSetDefaultAddress = function(id) {
            fetch('/api/auth.php?action=set_default_address', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.DT_CSRF_TOKEN || '' },
                body: JSON.stringify({ action: 'set_default_address', address_id: id, type: 'shipping', csrf_token: window.DT_CSRF_TOKEN || '' })
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                loadCustomerAddresses();
                showAccountNotice((data && data.message) || 'Default address updated.', data && data.success ? 'success' : 'error');
            });
        };

        window.handleDeleteAddress = function(id) {
            fetch('/api/auth.php?action=delete_address', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.DT_CSRF_TOKEN || '' },
                body: JSON.stringify({ action: 'delete_address', address_id: id, csrf_token: window.DT_CSRF_TOKEN || '' })
            })
            .then(function(res) { return res.json(); })
            .then(function(data) {
                loadCustomerAddresses();
                showAccountNotice((data && data.message) || 'Address removed.', data && data.success ? 'success' : 'error');
            });
        };

        window.handleLogoutClick = function() {
            try {
                localStorage.removeItem('dtbrands_user');
                localStorage.removeItem('dtbrands_recently_viewed');
                localStorage.removeItem('dtbrands_compare');
            } catch(e) {}
            window.location.href = '/logout.php?redirect=' + encodeURIComponent('/account.php?tab=login&logged_out=1');
        };

        // ── Interactive Quick Policy Modal System ──
        var POLICY_DATA = {
            ssl: {
                title: '256-Bit Bank-Grade SSL Encryption',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>',
                link: '/privacy.php',
                content: '<p><strong>Military-Grade Transport Security:</strong> All communications between your device and DT Brand\'s servers are protected via 256-Bit SHA-256 TLS 1.3 encryption.</p>' +
                         '<div style="background:#FAF8F4; border:1px solid #E2DFD7; border-radius:10px; padding:12px; margin:8px 0; font-size:0.8rem; display:flex; flex-direction:column; gap:6px;">' +
                         '<div style="display:flex; align-items:center; gap:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg><strong>Encrypted Data Channels:</strong> Passwords, payment requests, and GST invoices are hashed using cryptographic salt.</div>' +
                         '<div style="display:flex; align-items:center; gap:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg><strong>Zero Cleartext Storage:</strong> Sensitive credentials are never exposed or transmitted in plain text.</div>' +
                         '</div>'
            },
            privacy: {
                title: '100% Data Privacy & DPDP Standard',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
                link: '/privacy.php',
                content: '<p><strong>Zero Unsolicited Data Sharing:</strong> DT Brand\'s and Jai Hanuman Tex strictly safeguard your personal identity, boutique details, and contact numbers.</p>' +
                         '<ul style="margin:8px 0 8px 20px; padding:0; display:flex; flex-direction:column; gap:6px;">' +
                         '<li><strong>Zero Spam Guarantee:</strong> We never sell, lease, or rent customer lists to third-party telemarketers.</li>' +
                         '<li><strong>DPDP Act 2023 Compliant:</strong> Transparent data handling with full rights to update or erase stored profile records.</li>' +
                         '<li><strong>Exclusive WhatsApp Updates:</strong> Only direct order status, dispatch AWB, and requested wholesale lot catalogs are communicated.</li>' +
                         '</ul>'
            },
            payments: {
                title: 'Safe NPCI & PCI-DSS Payment Shield',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>',
                link: '/privacy.php',
                content: '<p><strong>Multi-Gateway Bank Security:</strong> Instant direct UPI payments via NPCI verified schemas (Google Pay, PhonePe, Paytm, CRED, BHIM) and Razorpay/Cashfree PCI-DSS Level 1 3D Secure encryption.</p>' +
                         '<div style="background:#EFF6FF; border:1px solid #BFDBFE; border-radius:10px; padding:12px; margin:8px 0; font-size:0.8rem; color:#1E40AF; display:flex; align-items:center; gap:6px;">' +
                         '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg><strong>Dynamic Laser QR &amp; UPI Links:</strong> NPCI direct merchant routing with automated transaction audit logging.' +
                         '</div>'
            },
            authenticity: {
                title: 'Silk Mark & Surat Loom Guarantee',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
                link: '/about-us.php',
                content: '<p><strong>Direct Mill Authentic Textiles:</strong> 100% genuine silk, tested zari brocade, and master loom craftsmanship directly from our Surat manufacturing depot.</p>' +
                         '<p>Every wholesale batch and designer piece comes with authentic quality assurance, verified fabric metrics, and transparent mill pricing.</p>'
            },
            terms: {
                title: 'Terms of Service & Trade Standards',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>',
                link: '/terms.php',
                content: '<p><strong>Fair Trade & Transparent Fulfillment:</strong> DT Brand\'s governs all orders, trade invoicing, and catalog distribution under professional Indian commercial standards.</p>' +
                         '<p>Wholesale lot bookings require valid GST or business contact, guaranteeing accurate dispatch schedules and verified invoices.</p>'
            },
            shipping: {
                title: 'Dispatch, Courier & Returns Policy',
                icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>',
                link: '/shipping.php',
                content: '<p><strong>Fast Express Courier Delivery:</strong> All orders are dispatched within 24-48 hours via premium express couriers with live WhatsApp AWB tracking.</p>' +
                         '<p>Comprehensive transit insurance and hassle-free return support for damaged or defective items.</p>'
            }
        };

        window.openPolicyModal = function(type) {
            var item = POLICY_DATA[type] || POLICY_DATA['privacy'];
            var modal = document.getElementById('policyQuickModal');
            var titleEl = document.getElementById('policyModalTitle');
            var iconWrap = document.getElementById('policyModalIconWrap');
            var bodyEl = document.getElementById('policyModalBody');
            var linkEl = document.getElementById('policyFullPageLink');

            if (titleEl) titleEl.textContent = item.title;
            if (iconWrap) iconWrap.innerHTML = item.icon;
            if (bodyEl) bodyEl.innerHTML = item.content;
            if (linkEl) linkEl.href = item.link || '/privacy.php';

            if (modal) {
                modal.classList.add('active');
                document.body.style.overflow = 'hidden';
            }
        };

        window.closePolicyModal = function(e) {
            if (e && e.target && e.target.closest && e.target.closest('.ac-policy-modal-card') && !e.target.closest('.ac-policy-close-btn')) {
                return;
            }
            var modal = document.getElementById('policyQuickModal');
            if (modal) {
                modal.classList.remove('active');
                document.body.style.overflow = '';
            }
        };

        document.addEventListener('DOMContentLoaded', function() {
            renderCountryDropdown(ALL_WORLD_COUNTRIES);
            renderStatesDropdown(selectedCountry);

            var qs = new URLSearchParams(window.location.search);
            var urlTab = (qs.get('tab') || '').toLowerCase();
            var urlRole = (qs.get('role') || '').toLowerCase();
            if (urlTab === 'register') {
                switchAuthTab('register');
                if (urlRole === 'wholesale' || urlRole === 'wholesaler') {
                    selectRegFlow('business', 'Wholesaler');
                } else if (urlRole === 'reseller') {
                    selectRegFlow('business', 'Reseller');
                } else if (urlRole === 'retailer') {
                    selectRegFlow('business', 'Retailer');
                } else if (urlRole === 'customer') {
                    selectRegFlow('customer');
                }
            } else if (urlTab === 'forgot') {
                switchAuthTab('forgot');
            } else if (urlTab === 'login') {
                switchAuthTab('login');
            }
            if (qs.get('logged_out') === '1') {
                showAccountNotice('You have signed out cleanly.', 'success');
            }

            checkUserAuth();

            fetch('/api/auth.php?action=session', { credentials: 'same-origin' })
                .then(function(res) { return res.json(); })
                .then(function(data) {
                    if (data && data.csrf_token) {
                        window.DT_CSRF_TOKEN = data.csrf_token;
                        var mcSess = document.querySelector('meta[name="csrf-token"]');
                        if (mcSess) mcSess.setAttribute('content', data.csrf_token);
                    }
                    if (data && data.authenticated && data.user) {
                        var formatted = acFormatUserRecord(data.user, '');
                        localStorage.setItem('dtbrands_user', JSON.stringify(formatted));
                        window.DT_CURRENT_USER = formatted;
                        if (data.personal_link) {
                            window.DT_PERSONAL_LINK = data.personal_link;
                            window.dtPersonalLink = data.personal_link;
                        }
                        checkUserAuth();
                    } else if (localStorage.getItem('dtbrands_user')) {
                        localStorage.removeItem('dtbrands_user');
                        checkUserAuth();
                    }
                })
                .catch(function(){});
        });

    })();
    </script>

    <!-- ════════════ INTERACTIVE QUICK POLICY MODAL ════════════ -->
    <div id="policyQuickModal" class="ac-modal-overlay" onclick="closePolicyModal(event)">
        <div class="ac-policy-modal-card" onclick="event.stopPropagation()">
            <div class="ac-policy-modal-head">
                <div class="ac-policy-modal-title-wrap">
                    <div class="ac-policy-modal-icon" id="policyModalIconWrap">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                    </div>
                    <h3 class="ac-policy-modal-title" id="policyModalTitle">Privacy Policy &amp; Data Safeguards</h3>
                </div>
                <button type="button" class="dt-btn dt-btn-pale ac-policy-close-btn" onclick="closePolicyModal()" aria-label="Close modal">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
            <div class="ac-policy-modal-body" id="policyModalBody">
                <!-- Dynamically Populated by window.openPolicyModal -->
            </div>
            <div class="ac-policy-modal-foot">
                <a href="/privacy.php" target="_blank" class="dt-btn dt-btn-pale" id="policyFullPageLink" style="font-size:0.75rem; text-decoration:none; padding:7px 14px;">
                    <span>View Full Legal Document</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                </a>
                <button type="button" class="dt-btn dt-btn-gold" onclick="closePolicyModal()" style="font-size:0.78rem; padding:7px 18px;">
                    <span>I Understand</span>
                </button>
            </div>
        </div>
    </div>

    <!-- ════════════ MASTER MODAL SYSTEM INTEGRATIONS ════════════ -->
    <?php include_once __DIR__ . '/Shared/quickview.php'; ?>
    <?php include_once __DIR__ . '/Shared/smartshare.php'; ?>
    <?php include_once __DIR__ . '/Shared/reels.php'; ?>
    <?php include_once __DIR__ . '/Shared/cart.php'; ?>
    <?php include_once __DIR__ . '/Shared/wishlist.php'; ?>
    <?php include_once __DIR__ . '/Shared/checkout.php'; ?>
    <!-- ════════════ MASTER LUXURY FOOTER ════════════ -->
    <?php include_once __DIR__ . '/includes/footer.php'; ?>
    <script src="/assets/js/dt-pdf-invoice.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-pdf-invoice.js') ?: '1' ?>"></script>
    <script>
    window.openCustomerOrderInvoice = function(idx, directPdf) {
        var list = Array.isArray(window.DT_CUSTOMER_ORDERS) ? window.DT_CUSTOMER_ORDERS : [];
        var o = list[idx];
        if (!o || !window.DT_PDF) return;
        var user = window.DT_CURRENT_USER || window.DT_LOGGED_USER || {};
        if (directPdf) {
            window.DT_PDF.downloadTaxInvoicePdf(o, user);
        } else {
            window.DT_PDF.openCustomerInvoiceModal(o, user);
        }
    };
    </script>
    <script src="/assets/js/dt-cart-sync.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-cart-sync.js') ?: '1' ?>"></script>
    <script src="/assets/js/dt-personal-link.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-personal-link.js') ?: '1' ?>"></script>
</body>
</html>
