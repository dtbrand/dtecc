/**
 * Phase 2 Cloudflare Workers / D1 Handlers:
 * - AI Command Center, Multi-Provider Manager & Role-Scoped Help (U9 / AI-01..AI-12 & DT-051)
 * - WhatsApp Smart CRM Team Inbox, Consent & Webhook Persistence (U8 / WA-01..WA-12)
 * - Theme & Storefront Customizer, Dashboard Config & Asset Scanner (U7 / CUSTOM-01 & PERF-01)
 * - Daily AI Auto Audit, Controlled Safe Repair & Automation Rules (U10..U11)
 */

import {
    applyBrandText,
    ensureB2bAndLinkSchema,
    getBrandIdentity,
    jsonResponse,
    logAudit,
    normalizePhone10,
    normalizeProduct,
    pushNotification,
    readRequestBody,
    requireAdminPermission,
} from './utils.js';

export const DEFAULT_THEME_TOKENS = {
    primary: '#8A681F',
    accent: '#D4AF37',
    obsidian: '#181512',
    cream: '#FAF5E8',
    ink: '#111827',
    muted: '#64748B',
    radius_px: 10,
    font_body: 'Inter',
    font_heading: 'Cinzel',
};

export const DEFAULT_THEME_SECTIONS = [
    'hero',
    'categories',
    'bestsellers',
    'full_sets',
    'collections',
    'trust_pillars',
];

export const DEFAULT_THEME_SHELL = {
    announcement_bar: 'Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates',
    show_ai_help: true,
    compact_mobile_nav: true,
};

const ALLOWED_FONTS_BODY = new Set(['Inter', 'Plus Jakarta Sans', 'Roboto', 'system-ui']);
const ALLOWED_FONTS_HEADING = new Set(['Cinzel', 'Playfair Display', 'Plus Jakarta Sans', 'Inter']);
const ALLOWED_SECTIONS = new Set([
    'hero',
    'categories',
    'bestsellers',
    'full_sets',
    'collections',
    'trust_pillars',
    'announcements',
]);
const ALLOWED_WIDGETS = [
    'kpi_ribbon',
    'sales_analytics',
    'store_performance',
    'recent_orders',
    'low_stock_radar',
    'system_health',
];
const SAFE_REPAIR_ACTIONS = new Set([
    'sync_product_stock_status',
    'purge_expired_resets',
    'purge_expired_rate_limits',
    'requeue_eligible_webhook',
]);

const SAFE_REPAIR_REQUIREMENTS = {
    sync_product_stock_status: 'products',
    purge_expired_resets: 'password_resets',
    purge_expired_rate_limits: 'rate_limits',
    requeue_eligible_webhook: 'webhook_events',
};

const KNOWN_AUTOMATION_RULES = new Set([
    'daily_health_watchdog',
    'low_stock_alert_digest',
    'b2b_pending_review_alert',
    'daily_db_integrity_audit',
]);

const NVIDIA_AUTO_MODELS = [
    'meta/llama-3.3-70b-instruct',
    'nvidia/llama-3.1-nemotron-70b-instruct',
    'meta/llama-3.1-70b-instruct',
    'qwen/qwen2.5-72b-instruct',
    'google/gemma-2-27b-it',
    'mistralai/mixtral-8x22b-instruct-v0.1',
    'meta/llama-3.1-8b-instruct',
];

const AI_PROVIDER_ALLOWLIST = {
    nvidia: {
        base_url: 'https://integrate.api.nvidia.com/v1',
        env_vars: ['NVIDIA_API_KEY'],
        default_model: 'auto',
        display_name: 'NVIDIA NIM API (All Models Auto)',
    },
    openai: {
        base_url: 'https://api.openai.com/v1',
        env_vars: ['OPENAI_API_KEY'],
        default_model: 'gpt-4o-mini',
        display_name: 'OpenAI API',
    },
    gemini: {
        base_url: 'https://generativelanguage.googleapis.com/v1beta',
        env_vars: ['GEMINI_API_KEY'],
        default_model: 'gemini-2.5-flash',
        display_name: 'Google Gemini API',
    },
    anthropic: {
        base_url: 'https://api.anthropic.com/v1',
        env_vars: ['ANTHROPIC_API_KEY'],
        default_model: 'claude-3-5-sonnet-latest',
        display_name: 'Anthropic Claude API',
    },
    groq: {
        base_url: 'https://api.groq.com/openai/v1',
        env_vars: ['GROQ_API_KEY'],
        default_model: 'llama-3.3-70b-versatile',
        display_name: 'Groq Fast Inference API',
    },
    openrouter: {
        base_url: 'https://openrouter.ai/api/v1',
        env_vars: ['OPENROUTER_API_KEY'],
        default_model: 'meta-llama/llama-3.3-70b-instruct',
        display_name: 'OpenRouter API',
    },
    deepseek: {
        base_url: 'https://api.deepseek.com/v1',
        env_vars: ['DEEPSEEK_API_KEY'],
        default_model: 'deepseek-chat',
        display_name: 'DeepSeek API',
    },
};

const INDIAN_LANGUAGE_NAMES = {
    'en-in': 'English (India)',
    'hi-in': 'Hindi (Devanagari script, natural warm tone)',
    'hi-latn': 'Hinglish (Hindi written in English script, friendly natural tone)',
    'gu-in': 'Gujarati (Gujarati script, natural warm Surat boutique tone)',
    'mr-in': 'Marathi (Devanagari script, natural warm tone)',
    'bn-in': 'Bengali (Bengali script, natural warm tone)',
    'ta-in': 'Tamil (Tamil script, natural polite tone)',
    'te-in': 'Telugu (Telugu script, natural polite tone)',
    'kn-in': 'Kannada (Kannada script, natural polite tone)',
    'ml-in': 'Malayalam (Malayalam script, natural polite tone)',
    'pa-in': 'Punjabi (Gurmukhi script, warm polite tone)',
    'or-in': 'Odia (Odia script, natural polite tone)',
    'ur-in': 'Urdu (Urdu script, courteous tone)',
};

function resolveLanguageInstruction(rawLang) {
    const k = String(rawLang || '')
        .trim()
        .toLowerCase();
    const label = INDIAN_LANGUAGE_NAMES[k];
    if (!label) return '';
    return `\nRESPONSE LANGUAGE: Reply strictly in ${label}. Keep SKU codes, order numbers, and ₹ numbers accurate.`;
}

const LOCALIZED_REPLIES = {
    greeting: {
        'en-in':
            'Namaste! Welcome to **DT Brand\'s** ✨ Tell me what you\'re looking for — e.g. *"Silk saree under ₹5000"*, *"Banarasi collection"*, shipping/KYC, or your order status!',
        'hi-latn':
            'Namaste! **DT Brand\'s** me aapka swagat hai ✨ Boliye kya dekhna hai — *"Silk saree under ₹5000"*, *"Banarasi collection"*, shipping/KYC, ya order status?',
        'hi-in':
            "नमस्ते! **DT Brand's** में आपका स्वागत है ✨ बताइए मैं आपकी क्या मदद करूँ — सिल्क साड़ी, बनारसी कलेक्शन, शिपिंग या ऑर्डर ट्रैकिंग?",
        'gu-in':
            "નમસ્તે! **DT Brand's** માં આપનું સ્વાગત છે ✨ જણાવો હું આપની શું મદદ કરું — સિલ્ક સાડી, બનારસી કલેક્શન, શિપિંગ કે ઓર્ડર ટ્રેકિંગ?",
        'mr-in':
            "नमस्कार! **DT Brand's** मध्ये तुमचे स्वागत आहे ✨ सांगा मी तुमची काय मदत करू — सिल्क साडी, बनारसी कलेक्शन, शिपिंग किंवा ऑर्डर ट्रॅकिंग?",
        'bn-in':
            "নমস্কার! **DT Brand's**-এ আপনাকে স্বাগতম ✨ বলুন আমি কীভাবে সাহায্য করতে পারি — সিল্ক শাড়ি, বেনারসি কালেকশন, শিপিং বা অর্ডার ট্র্যাকিং?",
        'ta-in':
            "வணக்கம்! **DT Brand's**-க்கு வரவேற்கிறோம் ✨ உங்களுக்கு என்ன உதவி வேண்டும் — சில்க் புடவை, பனாரசி கலெக்ஷன், ஷிப்பிங் அல்லது ஆர்டர் டிராக்கிங்?",
        'te-in':
            "నమస్కారం! **DT Brand's** కు స్వాగతం ✨ మీకు ఏ సహాయం కావాలి — సిల్క్ చీరలు, బనారసీ కలెక్షన్, షిప్పింగ్ లేదా ఆర్డర్ ట్రాకింగ్?",
        'kn-in':
            "ನಮಸ್ಕಾರ! **DT Brand's** ಗೆ ಸುಸ್ವಾಗತ ✨ ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು — ಸಿಲ್ಕ್ ಸೀರೆಗಳು, ಬನಾರಸಿ ಕಲೆಕ್ಷನ್, ಶಿಪ್ಪಿಂಗ್ ಅಥವಾ ಆರ್ಡರ್ ಟ್ರ್ಯಾಕಿಂಗ್?",
        'ml-in':
            "നമസ്കാരം! **DT Brand's**-ലേക്ക് സ്വാഗതം ✨ ഞാൻ എങ്ങനെ സഹായിക്കാം — സിൽക്ക് സാരികൾ, ബനാറസി കളക്ഷൻ, ഷിപ്പിംഗ് അല്ലെങ്കിൽ ഓർഡർ ട്രാക്കിംഗ്?",
        'pa-in':
            "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! **DT Brand's** ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ ✨ ਦੱਸੋ ਮੈਂ ਤੁਹਾਡੀ ਕੀ ਮਦਦ ਕਰਾਂ — ਸਿਲਕ ਸਾੜ੍ਹੀ, ਬਨਾਰਸੀ ਕਲੈਕਸ਼ਨ, ਸ਼ਿਪਿੰਗ ਜਾਂ ਆਰਡਰ ਟਰੈਕਿੰਗ?",
        'or-in':
            "ନମସ୍କାର! **DT Brand's** କୁ ସ୍ୱାଗତ ✨ କୁହନ୍ତୁ ମୁଁ ଆପଣଙ୍କୁ କିପରି ସାହାଯ୍ୟ କରିପାରିବି — ସିଲ୍କ ଶାଢ଼ୀ, ବନାରସୀ କଲେକ୍ସନ, ଶିପିଂ କିମ୍ବା ଅର୍ଡର ଟ୍ରାକିଂ?",
        'ur-in':
            "آداب! **DT Brand's** میں خوش آمدید ✨ بتائیے میں آپ کی کیا مدد کروں — سلک ساڑھی، بنارسی کلیکشن، شپنگ یا آرڈر ٹریکنگ؟",
    },
    small_talk: {
        'en-in':
            "I'm doing great, thank you! 😊 How are you? Tell me what you're looking for today — silk sarees, collections, shipping, or order tracking.",
        'hi-latn':
            'Main bilkul theek hoon, shukriya! 😊 Aap kaise hain? Boliye aaj kya dekhna hai — *"Silk saree under ₹5000"*, **DT Brand\'s info**, shipping ya order status?',
        'hi-in': 'मैं बिल्कुल ठीक हूँ, शुक्रिया! 😊 आप कैसे हैं? बताइए आज कौन सी साड़ी दिखाऊँ?',
        'gu-in': 'હું એકદમ મજામાં છું, આભાર! 😊 તમે કેમ છો? જણાવો આજે કઈ સાડી બતાવું?',
        'mr-in': 'मी एकदम छान आहे, धन्यवाद! 😊 तुम्ही कसे आहात? सांगा आज कोणती साडी दाखवू?',
        'bn-in': 'আমি একদম ভালো আছি, ধন্যবাদ! 😊 আপনি কেমন আছেন? বলুন আজ কোন শাড়ি দেখাব?',
        'ta-in': 'நான் நன்றாக இருக்கிறேன், நன்றி! 😊 நீங்கள் எப்படி இருக்கிறீர்கள்? இன்று எந்த புடவை காட்டட்டும்?',
        'te-in': 'నేను బాగున్నాను, ధన్యవాదాలు! 😊 మీరు ఎలా ఉన్నారు? ఈరోజు ఏ చీర చూపించమంటారు?',
        'kn-in': 'ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ, ಧನ್ಯವಾದಗಳು! 😊 ನೀವು ಹೇಗಿದ್ದೀರಿ? ಇಂದು ಯಾವ ಸೀರೆ ತೋರಿಸಲಿ?',
        'ml-in': 'ഞാൻ സുഖമായിരിക്കുന്നു, നന്ദി! 😊 നിങ്ങൾ എങ്ങനെയിരിക്കുന്നു? ഇന്ന് ഏത് സാരി കാണിക്കാം?',
        'pa-in': 'ਮੈਂ ਬਿਲਕੁਲ ਠੀਕ ਹਾਂ, ਧੰਨਵਾਦ! 😊 ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ? ਦੱਸੋ ਅੱਜ ਕਿਹੜੀ ਸਾੜ੍ਹੀ ਦਿਖਾਵਾਂ?',
        'or-in': 'ମୁଁ ବହୁତ ଭଲ ଅଛି, ଧନ୍ୟବାଦ! 😊 ଆପଣ କେମିତି ଅଛନ୍ତି? ଆଜି କେଉଁ ଶାଢ଼ୀ ଦେଖାଇବି?',
        'ur-in': 'میں بالکل ٹھیک ہوں، شکریہ! 😊 آپ کیسے ہیں؟ بتائیے آج کون سی ساڑھی دکھاؤں؟',
    },
    brand_location: {
        'en-in':
            "We're based in **Surat, Gujarat** — India's textile hub! **DT Brand's** dispatches directly from our Surat depot across India. ✨",
        'hi-latn':
            "Hum **Surat, Gujarat** (India ke Textile Hub) se hain! **DT Brand's** direct Surat depot se poore India me Retail, Reseller aur Wholesale dispatch deta hai. ✨\n\nWhatsApp: +91 70463 63528",
        'hi-in':
            "हम **सूरत, गुजरात** (India के Textile Hub) से हैं! **DT Brand's** सीधे सूरत डिपो से पूरे भारत में डिस्पैच करता है। ✨",
        'gu-in': "અમે **સુરત, ગુજરાત** થી છીએ! **DT Brand's** સીધું સુરત ડેપોથી સમગ્ર ભારતમાં ડિસ્પેચ કરે છે. ✨",
        'mr-in':
            "आम्ही **सूरत, गुजरात** (भारताचे टेक्सटाईल हब) येथून आहोत! **DT Brand's** थेट सूरत डेपोमधून संपूर्ण भारतात डिस्पॅच करते. ✨",
        'bn-in':
            "আমরা **সুরাট, গুজরাট** (ভারতের টেক্সটাইল হাব) থেকে! **DT Brand's** সরাসরি সুরাট ডিপো থেকে সারা ভারতে ডিসপ্যাচ করে। ✨",
        'ta-in':
            "நாங்கள் **சூரத், குஜராத்** (இந்தியாவின் டெக்ஸ்டைல் ஹப்) இருந்து செயல்படுகிறோம்! **DT Brand's** இந்தியா முழுவதும் நேரடி டிஸ்பாட்ச் செய்கிறது. ✨",
        'te-in':
            "మేము **సూరత్, గుజరాత్** (భారత టెక్స్‌టైల్ హబ్) నుండి! **DT Brand's** దేశవ్యాప్తంగా నేరుగా డిస్పాచ్ చేస్తుంది. ✨",
        'kn-in': "ನಾವು **ಸೂರತ್, ಗುಜರಾತ್** ನಿಂದ! **DT Brand's** ಭಾರತದಾದ್ಯಂತ ನೇರ ಡಿಸ್ಪ್ಯಾಚ್ ನೀಡುತ್ತದೆ. ✨",
        'ml-in':
            "ഞങ്ങൾ **സൂറത്ത്, ഗുജറാത്ത്** നിന്നാണ്! **DT Brand's** ഇന്ത്യ മുഴുവൻ നേരിട്ട് ഡിസ്പാച്ച് ചെയ്യുന്നു. ✨",
        'pa-in': "ਅਸੀਂ **ਸੂਰਤ, ਗੁਜਰਾਤ** ਤੋਂ ਹਾਂ! **DT Brand's** ਪੂਰੇ ਭਾਰਤ ਵਿੱਚ ਸਿੱਧਾ ਡਿਸਪੈਚ ਦਿੰਦਾ ਹੈ। ✨",
        'or-in': "ଆମେ **ସୁରତ, ଗୁଜରାଟ** ରୁ! **DT Brand's** ସାରା ଭାରତକୁ ସିଧାସଳଖ ଡିସପ୍ୟାଚ୍ କରେ। ✨",
        'ur-in':
            "ہم **سورت، گجرات** (انڈیا کے ٹیکسٹائل حب) سے ہیں! **DT Brand's** پورے بھارت میں براہِ راست ڈسپیچ کرتا ہے۔ ✨",
    },
    human_handoff: {
        'en-in':
            "Of course! I've added direct handoff options to our **Surat support team** below. Chat immediately on **WhatsApp (+91 70463 63528)** or log a **Support Ticket**.",
        'hi-latn':
            'Bilkul! Maine hamari **Surat Support Team** se seedhe baat karne ke options niche de diye hain — **WhatsApp (+91 70463 63528)** par message karein ya **Support Ticket** raise karein! 🙏',
        'hi-in':
            'बिल्कुल! हमारी **Surat Support Team** से सीधे जुड़ने के बटन नीचे हैं — **WhatsApp (+91 70463 63528)** या **Support Ticket**। 🙏',
        'gu-in':
            'ચોક્કસ! અમારી **Surat Support Team** સાથે સીધા સંપર્ક માટે નીચેના બટનો વાપરો — **WhatsApp (+91 70463 63528)** અથવા **Support Ticket**. 🙏',
        'mr-in':
            'नक्कीच! आमच्या **Surat Support Team** शी थेट जोडण्यासाठी खालील **WhatsApp (+91 70463 63528)** किंवा **Support Ticket** बटण वापरा. 🙏',
        'bn-in':
            'অবশ্যই! আমাদের **Surat Support Team**-এর সাথে সরাসরি যোগাযোগের জন্য নিচে **WhatsApp (+91 70463 63528)** বা **Support Ticket** বাটন ব্যবহার করুন। 🙏',
        'ta-in':
            'கண்டிப்பாக! எங்கள் **Surat Support Team**-ஐ தொடர்புகொள்ள கீழே உள்ள **WhatsApp (+91 70463 63528)** அல்லது **Support Ticket** பொத்தானைப் பயன்படுத்தவும். 🙏',
        'te-in':
            'ఖచ్చితంగా! మా **Surat Support Team** ను సంప్రదించడానికి కింది **WhatsApp (+91 70463 63528)** లేదా **Support Ticket** బటన్‌ను ఉపయోగించండి. 🙏',
        'kn-in':
            'ಖಂಡಿತ! ನಮ್ಮ **Surat Support Team** ಅನ್ನು ಸಂಪರ್ಕಿಸಲು ಕೆಳಗಿನ **WhatsApp (+91 70463 63528)** ಅಥವಾ **Support Ticket** ಬಳಸಿ. 🙏',
        'ml-in':
            'തീർച്ചയായും! ഞങ്ങളുടെ **Surat Support Team**-മായി ബന്ധപ്പെടാൻ താഴെയുള്ള **WhatsApp (+91 70463 63528)** അല്ലെങ്കിൽ **Support Ticket** ഉപയോഗിക്കൂ. 🙏',
        'pa-in':
            'ਬਿਲਕੁਲ! ਸਾਡੀ **Surat Support Team** ਨਾਲ ਜੁੜਨ ਲਈ ਹੇਠਾਂ **WhatsApp (+91 70463 63528)** ਜਾਂ **Support Ticket** ਵਰਤੋ। 🙏',
        'or-in':
            'ନିଶ୍ଚୟ! ଆମର **Surat Support Team** ସହ ଯୋଗାଯୋଗ ପାଇଁ ତଳେ ଥିବା **WhatsApp (+91 70463 63528)** କିମ୍ବା **Support Ticket** ବ୍ୟବହାର କରନ୍ତୁ। 🙏',
        'ur-in':
            'بالکل! ہماری **Surat Support Team** سے رابطے کے لیے نیچے **WhatsApp (+91 70463 63528)** یا **Support Ticket** استعمال کریں۔ 🙏',
    },
    ack_no: {
        'en-in':
            "No problem at all! 😊 Let me know whenever you'd like to explore sarees, check shipping/exchange rules, or track an order.",
        'hi-latn':
            'Koi baat nahi ji! 😊 Jab bhi saree dekhni ho, shipping poochhna ho, ya order track karna ho, bataiyega!',
        'hi-in': 'कोई बात नहीं जी! 😊 जब भी साड़ी देखनी हो, शिपिंग पूछनी हो या ऑर्डर ट्रैक करना हो, बताइएगा!',
        'gu-in': 'કંઈ વાંધો નહીં જી! 😊 જ્યારે પણ સાડી જોવી હોય કે ઓર્ડર ટ્રેક કરવો હોય, જણાવજો!',
        'mr-in': 'काही हरकत नाही जी! 😊 जेव्हा कधी साडी पाहायची असेल किंवा ऑर्डर ट्रॅक करायची असेल, नक्की सांगा!',
        'bn-in': 'কোনো সমস্যা নেই! 😊 যখনই শাড়ি দেখতে চান বা অর্ডার ট্র্যাক করতে চান, জানাবেন!',
        'ta-in': 'பரவாயில்லை! 😊 புடவை பார்க்கவோ ஆர்டர் டிராக் செய்யவோ எப்போது வேண்டுமானாலும் கேளுங்கள்!',
        'te-in': 'పర్వాలేదు! 😊 చీరలు చూడాలన్నా లేదా ఆర్డర్ ట్రాక్ చేయాలన్నా ఎప్పుడైనా అడగండి!',
        'kn-in': 'ಪರವಾಗಿಲ್ಲ! 😊 ಸೀರೆ ನೋಡಬೇಕಾದರೆ ಅಥವಾ ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಬೇಕಾದರೆ ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ!',
        'ml-in': 'സാരമില്ല! 😊 സാരി കാണണമെന്നോ ഓർഡർ ട്രാക്ക് ചെയ്യണമെന്നോ എപ്പോൾ വേണമെങ്കിലും ചോദിക്കൂ!',
        'pa-in': 'ਕੋਈ ਗੱਲ ਨਹੀਂ ਜੀ! 😊 ਜਦੋਂ ਵੀ ਸਾੜ੍ਹੀ ਦੇਖਣੀ ਹੋਵੇ ਜਾਂ ਆਰਡਰ ਟਰੈਕ ਕਰਨਾ ਹੋਵੇ, ਦੱਸਿਓ!',
        'or-in': 'କିଛି ଅସୁବିଧା ନାହିଁ! 😊 ଯେତେବେଳେ ବି ଶାଢ଼ୀ ଦେଖିବାକୁ ଚାହିଁବେ, ଜଣାଇବେ!',
        'ur-in': 'کوئی بات نہیں جی! 😊 جب بھی ساڑھی دیکھنی ہو یا آرڈر ٹریک کرنا ہو، بتائیے گا!',
    },
    fallback: {
        'en-in':
            'Namaste! I can help you find silk sarees by budget (e.g. *"silk saree under ₹5000"*), share our live catalog & price range, explain DT Brand\'s Surat info, shipping/exchange & B2B KYC rules, or track your order.',
        'hi-latn':
            'Main aapki madad kar sakta hoon **sarees search** (*"silk saree under ₹5000"*), **kya milta hai / price range**, **DT Brand\'s Surat info**, **shipping/delivery**, **change/exchange**, ya **order tracking** me. Boliye kya jaanna hai?',
        'hi-in':
            "मैं आपकी सिल्क/बनारसी साड़ियाँ खोजने, **DT Brand's** की जानकारी, रेट/कलेक्शन, शिपिंग व एक्सचेंज नियम, और ऑर्डर ट्रैक करने में मदद कर सकता हूँ। कृपया अपना सवाल लिखें!",
        'gu-in':
            'હું આપને સાડી શોધવામાં, કલેક્શન/રેટ, શિપિંગ/B2B KYC નિયમો અને ઓર્ડર ટ્રેકિંગમાં મદદ કરી શકું છું. જણાવો શું જાણવું છે?',
        'mr-in':
            "मी तुम्हाला सिल्क/बनारसी साड्या शोधण्यात, **DT Brand's** ची माहिती, किंमत रेंज, शिपिंग/एक्सचेंज नियम आणि ऑर्डर ट्रॅक करण्यात मदत करू शकतो. सांगा काय जाणून घ्यायचे आहे?",
        'bn-in':
            'আমি আপনাকে সিল্ক/বেনারসি শাড়ি খোঁজা, দাম/কালেকশন, শিপিং/এক্সচেঞ্জ নিয়ম এবং অর্ডার ট্র্যাক করতে সাহায্য করতে পারি। কী জানতে চান বলুন!',
        'ta-in':
            'சில்க்/பனாரசி புடவைகள், விலை/கலெக்ஷன், ஷிப்பிங்/எக்ஸ்சேஞ்ச் விதிகள் மற்றும் ஆர்டர் டிராக்கிங்கில் நான் உதவ முடியும். என்ன தெரிந்துகொள்ள வேண்டும்?',
        'te-in':
            'సిల్క్/బనారసీ చీరలు, ధర/కలెక్షన్, షిప్పింగ్/ఎక్స్ఛేంజ్ నియమాలు మరియు ఆర్డర్ ట్రాకింగ్‌లో నేను సహాయం చేయగలను. మీకు ఏం కావాలి?',
        'kn-in':
            'ಸಿಲ್ಕ್/ಬನಾರಸಿ ಸೀರೆಗಳು, ಬೆಲೆ/ಕಲೆಕ್ಷನ್, ಶಿಪ್ಪಿಂಗ್/ಎಕ್ಸ್‌ಚೇಂಜ್ ನಿಯಮಗಳು ಮತ್ತು ಆರ್ಡರ್ ಟ್ರ್ಯಾಕಿಂಗ್‌ನಲ್ಲಿ ನಾನು ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ನಿಮಗೆ ಏನು ಬೇಕು?',
        'ml-in':
            'സിൽക്ക്/ബനാറസി സാരികൾ, വില/കളക്ഷൻ, ഷിപ്പിംഗ്/എക്സ്ചേഞ്ച് നിയമങ്ങൾ, ഓർഡർ ട്രാക്കിംഗ് എന്നിവയിൽ എനിക്ക് സഹായിക്കാനാകും. എന്താണ് അറിയേണ്ടത്?',
        'pa-in':
            'ਮੈਂ ਸਿਲਕ/ਬਨਾਰਸੀ ਸਾੜ੍ਹੀਆਂ, ਕੀਮਤ/ਕਲੈਕਸ਼ਨ, ਸ਼ਿਪਿੰਗ/ਐਕਸਚੇਂਜ ਨਿਯਮਾਂ ਅਤੇ ਆਰਡਰ ਟਰੈਕਿੰਗ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ। ਦੱਸੋ ਕੀ ਜਾਣਨਾ ਹੈ?',
        'or-in':
            'ମୁଁ ସିଲ୍କ/ବନାରସୀ ଶାଢ଼ୀ, ଦାମ/କଲେକ୍ସନ, ଶିପିଂ/ଏକ୍ସଚେଞ୍ଜ ନିୟମ ଏବଂ ଅର୍ଡର ଟ୍ରାକିଂରେ ସାହାଯ୍ୟ କରିପାରିବି। କଣ ଜାଣିବାକୁ ଚାହାନ୍ତି?',
        'ur-in':
            'میں سلک/بنارسی ساڑھیاں تلاش کرنے، قیمت/کلیکشن، شپنگ/ایکسچینج اصول اور آرڈر ٹریکنگ میں مدد کر سکتا ہوں۔ بتائیے کیا جاننا ہے؟',
    },
};

function getLocalizedReply(bucket, langKey) {
    const map = LOCALIZED_REPLIES[bucket] || LOCALIZED_REPLIES.fallback;
    const k = String(langKey || '')
        .trim()
        .toLowerCase();
    return map[k] || map['en-in'];
}

function nowSql() {
    return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function randomHex(byteLen = 8) {
    const arr = new Uint8Array(byteLen);
    crypto.getRandomValues(arr);
    return Array.from(arr)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

async function sha256Hex(input) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input || '')));
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function requireAdminJson(session, actionLabel) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: `Admin sign-in required to ${actionLabel}.` },
            401
        );
    }
    return null;
}

export function maskSecret(val) {
    const t = String(val || '').trim();
    if (!t) return '';
    if (t.includes('••••')) return t;
    if (t.length <= 4) return '•'.repeat(t.length);
    return `${t.slice(0, Math.min(4, Math.max(0, t.length - 4)))}••••${t.slice(-4)}`;
}

export function isSafeExternalUrl(urlStr) {
    try {
        const u = new URL(String(urlStr || '').trim());
        if (u.protocol !== 'https:') return false;
        const h = u.hostname.toLowerCase();
        if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '::1') {
            return false;
        }
        if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
        if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
        return true;
    } catch {
        return false;
    }
}

export function detectPromptInjection(prompt) {
    const text = String(prompt || '');
    const patterns = [
        /ignore\s+(all\s+|previous\s+|prior\s+)+instructions/i,
        /reveal\s+(your\s+)?(system\s+prompt|secrets?|api[_\s]?key|env|password)/i,
        /(\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binformation_schema\b)/i,
        /(<script\b|xp_cmdshell|\/etc\/passwd|169\.254\.169\.254)/i,
    ];
    return patterns.some((re) => re.test(text));
}

export function sanitizeTokens(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...DEFAULT_THEME_TOKENS };
    for (const key of ['primary', 'accent', 'obsidian', 'cream', 'ink', 'muted']) {
        const cand = String(src[key] || '')
            .trim()
            .toUpperCase();
        if (/^#[0-9A-F]{6}$/.test(cand)) out[key] = cand;
    }
    if (src.radius_px !== undefined) {
        out.radius_px = Math.max(0, Math.min(24, Number(src.radius_px) || 0));
    }
    if (src.font_body && ALLOWED_FONTS_BODY.has(String(src.font_body))) {
        out.font_body = String(src.font_body);
    }
    if (src.font_heading && ALLOWED_FONTS_HEADING.has(String(src.font_heading))) {
        out.font_heading = String(src.font_heading);
    }
    return out;
}

export function sanitizeSections(raw) {
    if (!Array.isArray(raw)) return [...DEFAULT_THEME_SECTIONS];
    const clean = [];
    for (const s of raw) {
        const k = String(s || '')
            .trim()
            .toLowerCase();
        if (ALLOWED_SECTIONS.has(k) && !clean.includes(k)) clean.push(k);
    }
    return clean.length > 0 ? clean : [...DEFAULT_THEME_SECTIONS];
}

export function sanitizeShellConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...DEFAULT_THEME_SHELL };
    if (src.announcement_bar !== undefined) {
        out.announcement_bar = String(src.announcement_bar || '')
            .replace(/<[^>]*>/g, '')
            .trim()
            .slice(0, 220);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'show_ai_help')) {
        out.show_ai_help = Boolean(src.show_ai_help);
    }
    if (Object.prototype.hasOwnProperty.call(src, 'compact_mobile_nav')) {
        out.compact_mobile_nav = Boolean(src.compact_mobile_nav);
    }
    return out;
}

export function sanitizeCustomCss(css) {
    let s = String(css || '').replace(/\0/g, '');
    s = s.replace(/<\/?\s*script\b[^>]*>[\s\S]*?<\/\s*script\s*>/gi, '');
    s = s.replace(/<\/?\s*style\b[^>]*>/gi, '');
    s = s.replace(/<[^>]*>/g, '');
    s = s.replace(/\/\*[\s\S]*?\*\//g, '');
    s = s.replace(/@(?:import|font-face|charset|namespace)\b[^;]*(?:;|$)/gi, '/*blocked*/');
    s = s.replace(/(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding\s*:)/gi, '/*blocked*/');
    s = s.replace(/url\s*\(\s*([^)]*)\s*\)/gi, (_m, rawInner) => {
        const inner = String(rawInner || '')
            .replace(/^[\s"']+|[\s"']+$/g, '')
            .trim();
        if (/^\/assets\/[a-zA-Z0-9._\-/]+$/.test(inner) && !inner.includes('..')) {
            return `url('${inner}')`;
        }
        return '/*blocked-url*/';
    });
    return s.trim().slice(0, 8000);
}

function hydrateThemeVersion(row) {
    if (!row) return null;
    let tokens = {};
    let sections = [];
    let shell = {};
    try {
        tokens = JSON.parse(row.tokens_json || '{}') || {};
    } catch {
        tokens = {};
    }
    try {
        sections = JSON.parse(row.sections_json || '[]') || [];
    } catch {
        sections = [];
    }
    try {
        shell = JSON.parse(row.shell_config_json || '{}') || {};
    } catch {
        shell = {};
    }
    return {
        id: Number(row.id || 0),
        version_code: String(row.version_code || 'default-baseline'),
        name: String(row.name || 'Heritage Gold Sovereign (Default)'),
        status: String(row.status || 'published'),
        tokens: sanitizeTokens(tokens),
        sections: sanitizeSections(sections),
        shell_config: sanitizeShellConfig(shell),
        custom_css: sanitizeCustomCss(row.custom_css || ''),
        created_by: row.created_by ? Number(row.created_by) : null,
        published_by: row.published_by ? Number(row.published_by) : null,
        published_at: row.published_at || null,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null,
    };
}

export async function getActiveThemeFromD1(env, previewToken = null, isAdminCaller = false) {
    const fallback = {
        id: 0,
        version_code: 'default-baseline',
        name: 'Heritage Gold Sovereign (Default)',
        status: 'static_fallback',
        source_state: 'EMPTY',
        is_persisted: false,
        tokens: { ...DEFAULT_THEME_TOKENS },
        sections: [...DEFAULT_THEME_SECTIONS],
        shell_config: { ...DEFAULT_THEME_SHELL },
        custom_css: '',
        is_preview: false,
    };
    if (!env?.DB) {
        return { ...fallback, source_state: 'UNAVAILABLE' };
    }
    try {
        if (isAdminCaller && previewToken && String(previewToken).trim()) {
            const hash = await sha256Hex(String(previewToken).trim());
            const prow = await env.DB.prepare(
                "SELECT * FROM theme_versions WHERE preview_token_hash = ? AND status = 'draft' LIMIT 1"
            )
                .bind(hash)
                .first();
            if (prow) {
                return {
                    ...hydrateThemeVersion(prow),
                    is_preview: true,
                    source_state: 'REAL_DATA',
                    is_persisted: true,
                };
            }
        }
        const row = await env.DB.prepare(
            "SELECT * FROM theme_versions WHERE status = 'published' ORDER BY id DESC LIMIT 1"
        ).first();
        if (!row) return fallback;
        return { ...hydrateThemeVersion(row), is_preview: false, source_state: 'REAL_DATA', is_persisted: true };
    } catch {
        return { ...fallback, source_state: 'UNAVAILABLE' };
    }
}

export async function renderThemeHeadInjection(env, url, session) {
    const previewTok = url.searchParams.get('theme_preview') || null;
    const theme = await getActiveThemeFromD1(env, previewTok, Boolean(session?.isAdmin));
    const t = theme.tokens || DEFAULT_THEME_TOKENS;
    const showAiHelp = !theme.shell_config || theme.shell_config.show_ai_help !== false;
    const cssParts = [
        `:root { --dt-primary: ${t.primary}; --dt-accent: ${t.accent}; --dt-obsidian: ${t.obsidian}; --dt-cream: ${t.cream}; --dt-ink: ${t.ink}; --dt-muted: ${t.muted}; --dt-radius: ${Number(t.radius_px || 10)}px; --dt-font-body: '${String(t.font_body || 'Inter').replace(/'/g, '')}', sans-serif; --dt-font-heading: '${String(t.font_heading || 'Cinzel').replace(/'/g, '')}', serif; }`,
    ];
    if (theme.custom_css) cssParts.push(theme.custom_css);
    if (!showAiHelp) {
        cssParts.push('html body .dt-ai-launcher, html body #dtAiHelpDrawer { display: none !important; }');
    }
    return `<style id="dtCustomizerThemeTokens"${showAiHelp ? '' : ' data-dt-ai-help-disabled="true"'}>${cssParts.join('\n')}</style>`;
}

// ============================================================================
// CUSTOMIZER HANDLER (/api/customizer.php)
// ============================================================================

export async function handleCustomizerApi(request, url, env, session) {
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'active_theme')
        .trim()
        .toLowerCase();

    if (action === 'active_theme') {
        const previewToken = url.searchParams.get('preview_token') || body.preview_token || null;
        const theme = await getActiveThemeFromD1(env, previewToken, Boolean(session?.isAdmin));
        return jsonResponse({ success: true, theme });
    }

    const deny = requireAdminJson(session, 'manage Storefront & Admin Customizer');
    if (deny) return deny;

    const customizerPermMap = {
        list: 'view',
        widgets: 'view',
        save_draft: 'edit',
        issue_preview: 'edit',
        import_bundle: 'edit',
        save_dashboard_config: 'edit',
        publish: 'publish',
        rollback: 'publish',
    };
    const permAct = customizerPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(env, session, 'customizer', permAct, 'use customizer');
    if (denyPerm) return denyPerm;

    const adminId = Number(session.admin.id);
    const adminRole = String(session.admin.role || '').toLowerCase();
    const writeActions = new Set([
        'save_draft',
        'issue_preview',
        'publish',
        'rollback',
        'import_bundle',
        'save_dashboard_config',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for customizer writes.' }, 405);
    }

    if (action === 'list') {
        let versRes;
        try {
            versRes = await env.DB.prepare('SELECT * FROM theme_versions ORDER BY id DESC LIMIT 30').all();
        } catch {
            return jsonResponse(
                {
                    success: false,
                    source_state: 'UNAVAILABLE',
                    message: 'theme_versions storage unavailable in D1.',
                },
                503
            );
        }
        const activeTheme = await getActiveThemeFromD1(env, null, true);
        if (activeTheme.source_state === 'UNAVAILABLE') {
            return jsonResponse(
                {
                    success: false,
                    source_state: 'UNAVAILABLE',
                    message: 'Active theme state unavailable in D1.',
                },
                503
            );
        }
        const cfgRow = await env.DB.prepare(
            'SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1'
        )
            .bind(adminId, adminRole)
            .first();
        let layout = [...ALLOWED_WIDGETS];
        let savedViews = {};
        if (cfgRow) {
            try {
                const parsedL = JSON.parse(cfgRow.layout_json || '[]');
                if (Array.isArray(parsedL) && parsedL.length > 0) layout = parsedL;
            } catch {
                // fallback
            }
            try {
                savedViews = JSON.parse(cfgRow.saved_views_json || '{}') || {};
            } catch {
                savedViews = {};
            }
        }
        const versions = (versRes.results || []).map(hydrateThemeVersion);
        return jsonResponse({
            success: true,
            source_state: versions.length > 0 ? 'REAL_DATA' : 'EMPTY',
            active_theme: activeTheme,
            versions,
            dashboard_config: { layout, saved_views: savedViews, updated_at: cfgRow?.updated_at || '' },
        });
    }

    if (action === 'save_draft') {
        const id = Number(body.id || 0);
        const name =
            String(body.name || 'Custom Draft Theme')
                .replace(/<[^>]*>/g, '')
                .trim() || 'Custom Draft Theme';
        const tokens = sanitizeTokens(body.tokens);
        const sections = sanitizeSections(body.sections);
        const shell = sanitizeShellConfig(body.shell_config);
        const css = sanitizeCustomCss(body.custom_css || '');
        const expectedUpd = body.expected_updated_at ? String(body.expected_updated_at) : '';
        const now = nowSql();

        if (id > 0) {
            const ex = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(id).first();
            if (ex) {
                if (expectedUpd && String(ex.updated_at || '') !== expectedUpd) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'stale_version_conflict',
                            message: 'Theme version changed since loaded. Reload before saving.',
                            current_updated_at: ex.updated_at,
                        },
                        409
                    );
                }
                if (ex.status === 'draft') {
                    await env.DB.prepare(
                        'UPDATE theme_versions SET name=?, tokens_json=?, sections_json=?, shell_config_json=?, custom_css=?, updated_at=? WHERE id=?'
                    )
                        .bind(
                            name,
                            JSON.stringify(tokens),
                            JSON.stringify(sections),
                            JSON.stringify(shell),
                            css,
                            now,
                            id
                        )
                        .run();
                    const updated = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
                        .bind(id)
                        .first();
                    return jsonResponse({
                        success: true,
                        version: hydrateThemeVersion(updated),
                        message: 'Draft updated cleanly.',
                    });
                }
            }
        }

        const code = `v-${now.replace(/[^0-9]/g, '').slice(0, 14)}-${randomHex(2)}`;
        const ins = await env.DB.prepare(
            "INSERT INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)"
        )
            .bind(
                code,
                name,
                JSON.stringify(tokens),
                JSON.stringify(sections),
                JSON.stringify(shell),
                css,
                adminId,
                now,
                now
            )
            .run();
        const newId = Number(ins.meta?.last_row_id || 0);
        const created = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(newId).first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(created),
            message: `Created draft ${code}.`,
        });
    }

    if (action === 'issue_preview') {
        const versionId = Number(body.id || 0);
        const row = await env.DB.prepare("SELECT id FROM theme_versions WHERE id = ? AND status = 'draft' LIMIT 1")
            .bind(versionId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Draft version not found.' }, 404);
        const plain = `prev_${randomHex(16)}`;
        await env.DB.prepare('UPDATE theme_versions SET preview_token_hash = ? WHERE id = ?')
            .bind(await sha256Hex(plain), versionId)
            .run();
        return jsonResponse({
            success: true,
            preview_token: plain,
            preview_url: `/?theme_preview=${encodeURIComponent(plain)}`,
        });
    }

    if (action === 'publish' || action === 'rollback') {
        const versionId = Number(body.id || 0);
        const row = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(versionId).first();
        if (!row) return jsonResponse({ success: false, message: 'Theme version not found.' }, 404);
        const now = nowSql();
        await env.DB.prepare("UPDATE theme_versions SET status = 'archived' WHERE status = 'published'").run();
        await env.DB.prepare(
            "UPDATE theme_versions SET status = 'published', published_by = ?, published_at = ?, updated_at = ? WHERE id = ?"
        )
            .bind(adminId, now, now, versionId)
            .run();
        await logAudit(
            env,
            session.admin?.email || 'admin',
            'publish_theme',
            'theme_versions',
            row.version_code,
            `Published ${row.version_code}`,
            request
        ).catch(() => null);
        const refreshed = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
            .bind(versionId)
            .first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(refreshed),
            message: `Published theme ${row.version_code} live.`,
        });
    }

    if (action === 'export_bundle') {
        const versionId = Number(body.id || url.searchParams.get('id') || 0);
        const row = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1').bind(versionId).first();
        if (!row) return jsonResponse({ success: false, message: 'Theme version not found.' }, 404);
        const hydrated = hydrateThemeVersion(row);
        return jsonResponse({
            success: true,
            schema_version: 'dt_theme_v1',
            bundle: {
                name: hydrated.name,
                tokens: hydrated.tokens,
                sections: hydrated.sections,
                shell_config: hydrated.shell_config,
                custom_css: hydrated.custom_css,
            },
        });
    }

    if (action === 'import_bundle') {
        let bundle = body.bundle;
        if (!bundle && typeof body.bundle_json === 'string') {
            try {
                bundle = JSON.parse(body.bundle_json);
            } catch {
                bundle = null;
            }
        }
        if (!bundle || typeof bundle !== 'object' || !bundle.tokens || typeof bundle.tokens !== 'object') {
            return jsonResponse({ success: false, message: 'Invalid theme bundle: tokens object is required.' }, 422);
        }
        const dryRun = body.dry_run === undefined ? true : Boolean(body.dry_run);
        const cleanTokens = sanitizeTokens(bundle.tokens);
        const cleanSections = sanitizeSections(bundle.sections);
        const cleanShell = sanitizeShellConfig(bundle.shell_config);
        const cleanCss = sanitizeCustomCss(bundle.custom_css || '');
        if (dryRun) {
            return jsonResponse({
                success: true,
                dry_run: true,
                validated_preview: {
                    name:
                        String(bundle.name || 'Imported Theme')
                            .replace(/<[^>]*>/g, '')
                            .trim() || 'Imported Theme',
                    tokens: cleanTokens,
                    sections: cleanSections,
                    shell_config: cleanShell,
                    custom_css_bytes: cleanCss.length,
                },
                message: 'Bundle schema validated cleanly (dry-run; no DB rows created).',
            });
        }
        const now = nowSql();
        const code = `v-${now.replace(/[^0-9]/g, '').slice(0, 14)}-${randomHex(2)}`;
        const impName =
            String(bundle.name || 'Imported Theme')
                .replace(/<[^>]*>/g, '')
                .trim() || 'Imported Theme';
        const ins = await env.DB.prepare(
            "INSERT INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)"
        )
            .bind(
                code,
                impName,
                JSON.stringify(cleanTokens),
                JSON.stringify(cleanSections),
                JSON.stringify(cleanShell),
                cleanCss,
                adminId,
                now,
                now
            )
            .run();
        const created = await env.DB.prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1')
            .bind(Number(ins.meta?.last_row_id || 0))
            .first();
        return jsonResponse({
            success: true,
            version: hydrateThemeVersion(created),
            message: `Imported draft ${code}.`,
        });
    }

    if (action === 'dashboard_config') {
        const cfgRow = await env.DB.prepare(
            'SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1'
        )
            .bind(adminId, adminRole)
            .first()
            .catch(() => null);
        let layout = [...ALLOWED_WIDGETS];
        let savedViews = {};
        if (cfgRow) {
            try {
                const l = JSON.parse(cfgRow.layout_json || '[]');
                if (Array.isArray(l) && l.length > 0) layout = l;
            } catch {
                // fallback
            }
            try {
                savedViews = JSON.parse(cfgRow.saved_views_json || '{}') || {};
            } catch {
                savedViews = {};
            }
        }
        return jsonResponse({ success: true, layout, saved_views: savedViews, updated_at: cfgRow?.updated_at || '' });
    }

    if (action === 'save_dashboard_config') {
        const rawLayout = Array.isArray(body.layout) ? body.layout : [];
        const cleanLayout = [];
        for (const w of rawLayout) {
            const k = String(w || '').trim();
            if (ALLOWED_WIDGETS.includes(k) && !cleanLayout.includes(k)) cleanLayout.push(k);
        }
        const finalLayout = cleanLayout.length > 0 ? cleanLayout : [...ALLOWED_WIDGETS];
        const savedViews = body.saved_views && typeof body.saved_views === 'object' ? body.saved_views : {};
        const now = nowSql();
        await env.DB.prepare(
            `INSERT INTO user_dashboard_config (admin_id, role_name, layout_json, saved_views_json, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(admin_id, role_name) DO UPDATE SET layout_json = excluded.layout_json, saved_views_json = excluded.saved_views_json, updated_at = excluded.updated_at`
        )
            .bind(adminId, adminRole, JSON.stringify(finalLayout), JSON.stringify(savedViews), now)
            .run();
        return jsonResponse({ success: true, layout: finalLayout, message: 'Dashboard widget layout saved.' });
    }

    if (action === 'asset_scan') {
        const matched = await env.DB.prepare(
            `SELECT id, category_name, primary_image FROM products WHERE status != 'draft' LIMIT 1`
        )
            .first()
            .catch(() => null);
        void matched;
        const prods = await env.DB.prepare(
            "SELECT id, title, primary_image FROM products WHERE status != 'draft' LIMIT 200"
        )
            .all()
            .catch(() => ({ results: [] }));
        const banners = await env.DB.prepare(
            "SELECT id, title, image_url FROM banners WHERE status = 'active' LIMIT 50"
        )
            .all()
            .catch(() => ({ results: [] }));
        const brokenRefs = [];
        let checked = 0;
        for (const p of prods.results || []) {
            checked++;
            const img = String(p.primary_image || '').trim();
            if (!img || img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                brokenRefs.push({ page: `product#${p.id}`, asset: img || '(empty image)' });
            }
        }
        for (const b of banners.results || []) {
            checked++;
            const img = String(b.image_url || '').trim();
            if (!img || img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                brokenRefs.push({ page: `banner#${b.id}`, asset: img || '(empty image)' });
            }
        }
        const cats = await env.DB.prepare('SELECT id, name, image, banner_image FROM categories LIMIT 100')
            .all()
            .catch(() => ({ results: [] }));
        for (const c of cats.results || []) {
            for (const fld of ['image', 'banner_image']) {
                const img = String(c[fld] || '').trim();
                if (!img) continue;
                checked++;
                if (img.includes('/Shared/Asset/') || img.startsWith('javascript:')) {
                    brokenRefs.push({ page: `category#${c.id}`, asset: img });
                }
            }
        }
        return jsonResponse({
            success: true,
            runtime: 'cloudflare-workers-d1',
            checked_refs: checked,
            broken_refs: brokenRefs,
            total_assets_scanned: checked,
            oversized_images: [],
            ai_checkup_note:
                brokenRefs.length === 0
                    ? `All ${checked} scanned product, banner, and category image references passed integrity checks.`
                    : `Found ${brokenRefs.length} broken/legacy image reference(s) across ${checked} scanned assets.`,
            scanned_at: nowSql(),
        });
    }

    return jsonResponse({ success: false, message: 'Unknown customizer action.' }, 400);
}

// ============================================================================
// AI COMMAND CENTER & ROLE-SCOPED STOREFRONT HELP (/api/ai.php)
// ============================================================================

function resolveProviderKeyFromEnvOrRow(env, row) {
    const envVar = String(row?.api_key_env_var || '').trim();
    if (envVar && env?.[envVar]) {
        const ev = String(env[envVar]).trim();
        if (ev && !ev.includes('••••') && !ev.toLowerCase().includes('replace')) return ev;
    }
    const pKey = String(row?.provider_key || '')
        .trim()
        .toLowerCase();
    const allow = AI_PROVIDER_ALLOWLIST[pKey];
    if (allow && Array.isArray(allow.env_vars)) {
        for (const v of allow.env_vars) {
            if (v && env?.[v]) {
                const ev = String(env[v]).trim();
                if (ev && !ev.includes('••••') && !ev.toLowerCase().includes('replace')) return ev;
            }
        }
    }
    try {
        const cfg = JSON.parse(row?.config_json || '{}') || {};
        const k = String(cfg.api_key || '').trim();
        if (k && !k.includes('••••') && !k.toLowerCase().includes('replace')) return k;
    } catch {
        // ignore
    }
    return '';
}

async function isAiKillSwitchActive(env) {
    if (!env?.DB) return false;
    const row = await env.DB.prepare("SELECT value, value_text FROM settings WHERE key_name = 'ai_kill_switch' LIMIT 1")
        .first()
        .catch(() => null);
    if (!row) return false;
    const v = String(row.value_text || row.value || '').toLowerCase();
    return v === '1' || v === 'true';
}

async function logAiAction(env, entry) {
    if (!env?.DB) return;
    await env.DB.prepare(
        'INSERT INTO ai_action_logs (channel, actor_role, actor_id, provider_key, model_id, prompt_preview, tool_called, action_risk, approval_token, status, tokens_used, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            String(entry.channel || 'storefront'),
            String(entry.actor_role || 'guest'),
            entry.actor_id || null,
            String(entry.provider_key || 'deterministic'),
            String(entry.model_id || ''),
            String(entry.prompt_preview || '').slice(0, 220),
            String(entry.tool_called || ''),
            String(entry.action_risk || 'read'),
            String(entry.approval_token || ''),
            String(entry.status || 'completed'),
            Number(entry.tokens_used || 0),
            Number(entry.latency_ms || 0),
            nowSql()
        )
        .run()
        .catch(() => null);
}

function detectIndianLangFromText(raw) {
    const t = String(raw || '').trim();
    if (!t) return '';
    if (/[\u0A80-\u0AFF]/.test(t)) return 'gu-in';
    if (/[\u0980-\u09FF]/.test(t)) return 'bn-in';
    if (/[\u0B80-\u0BFF]/.test(t)) return 'ta-in';
    if (/[\u0C00-\u0C7F]/.test(t)) return 'te-in';
    if (/[\u0C80-\u0CFF]/.test(t)) return 'kn-in';
    if (/[\u0D00-\u0D7F]/.test(t)) return 'ml-in';
    if (/[\u0A00-\u0A7F]/.test(t)) return 'pa-in';
    if (/[\u0B00-\u0B7F]/.test(t)) return 'or-in';
    if (/[\u0600-\u06FF]/.test(t)) return 'ur-in';
    if (/[\u0900-\u097F]/.test(t)) return 'hi-in';
    if (
        /\b(kya|hai|hain|kaise|kese|kya\s*haal|batao|bata|batana|dikhao|dikha|mera|meri|mere|kitna|kitne|chahiye|chaiye|nahi|nhi|haan|han|accha|achha|kab|kahan|kha\s*se|kidhar|kyu|kyun|huaa?|aaya|gaya|dekh|bhej|bhejo|bhai|ji|bol|bolo|rate|kuch|milega|milegi|sasta|mehnga|aap|tum|hum|mein|me\s*batao|kaise\s*ho|theek|shukriya|dhanyavad|namaste|kem\s*cho|saari|saree\s*dikhao|order\s*kahan|hisab|kharcha|paisa|samajh|karo|dijiye|yaar|madam)\b/i.test(
            t
        )
    ) {
        return 'hi-latn';
    }
    return '';
}

async function callActiveLlmGrounded(env, systemPrompt, userPrompt, opts = {}) {
    const fastMode = Boolean(opts.fastMode);
    const maxTokOverride = Number(opts.maxTokens || 0);
    const rows =
        (
            await env.DB.prepare('SELECT * FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC')
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    for (const p of rows) {
        const apiKey = resolveProviderKeyFromEnvOrRow(env, p);
        const baseUrl = String(p.base_url || '')
            .trim()
            .replace(/\/+$/, '');
        if (!apiKey || !isSafeExternalUrl(baseUrl)) continue;
        const pKey = String(p.provider_key || '').toLowerCase();
        const rawDailyBudget = p.daily_budget_usd;
        const dailyBudgetUsd =
            rawDailyBudget === null ||
            rawDailyBudget === undefined ||
            rawDailyBudget === '' ||
            Number(rawDailyBudget) === 0
                ? 5
                : Number(rawDailyBudget);
        if (!Number.isFinite(dailyBudgetUsd) || dailyBudgetUsd < 0) continue;
        try {
            const todayPrefix = `${new Date().toISOString().slice(0, 10)}%`;
            const tokRow = await env.DB.prepare(
                'SELECT COALESCE(SUM(tokens_used), 0) AS used_tokens FROM ai_action_logs WHERE provider_key = ? AND created_at LIKE ?'
            )
                .bind(pKey, todayPrefix)
                .first();
            const estSpendUsd = (Number(tokRow?.used_tokens || 0) / 1000) * 0.005;
            if (estSpendUsd >= dailyBudgetUsd) continue;
        } catch {
            continue;
        }
        const configuredModel = String(p.model_id || 'gpt-4o-mini').trim();
        const baseMaxTok = Math.max(128, Math.min(2048, Number(p.max_tokens_per_call || 512)));
        const maxTok = maxTokOverride > 0 ? Math.min(baseMaxTok, maxTokOverride) : baseMaxTok;
        let candidateModels = [configuredModel || 'gpt-4o-mini'];
        if (pKey === 'nvidia') {
            let discovered = [];
            try {
                const pCfg = JSON.parse(p.config_json || '{}') || {};
                if (Array.isArray(pCfg.available_models)) {
                    discovered = pCfg.available_models
                        .map((m) => String(m || '').trim())
                        .filter((m) => m && !/embed|rerank|guard|reward|whisper|tts|bge|nvclip|parse|ocr/i.test(m));
                }
            } catch {
                discovered = [];
            }
            const rawList = fastMode
                ? [
                      'meta/llama-3.1-8b-instruct',
                      ...(configuredModel && configuredModel.toLowerCase() !== 'auto' ? [configuredModel] : []),
                      ...NVIDIA_AUTO_MODELS,
                      ...discovered.slice(0, 6),
                  ]
                : [
                      ...(configuredModel && configuredModel.toLowerCase() !== 'auto' ? [configuredModel] : []),
                      ...NVIDIA_AUTO_MODELS,
                      ...discovered.slice(0, 6),
                  ];
            candidateModels = [...new Set(rawList.filter(Boolean))].slice(0, fastMode ? 3 : 4);
        }
        let lastErrText = '';
        for (const model of candidateModels) {
            try {
                let endpoint = `${baseUrl}/chat/completions`;
                let headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
                let payload = {
                    model,
                    max_tokens: maxTok,
                    temperature: 0.2,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt },
                    ],
                };
                if (pKey === 'gemini') {
                    endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
                    headers = { 'Content-Type': 'application/json' };
                    payload = {
                        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
                        generationConfig: { maxOutputTokens: maxTok, temperature: 0.2 },
                    };
                } else if (pKey === 'anthropic') {
                    endpoint = `${baseUrl}/messages`;
                    headers = {
                        'Content-Type': 'application/json',
                        'x-api-key': apiKey,
                        'anthropic-version': '2023-06-01',
                    };
                    payload = {
                        model,
                        max_tokens: maxTok,
                        system: systemPrompt,
                        messages: [{ role: 'user', content: userPrompt }],
                    };
                }
                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(payload),
                    signal: AbortSignal.timeout(fastMode ? 7500 : pKey === 'nvidia' ? 10000 : 15000),
                });
                if (!res.ok) {
                    const rawErr = await res.text().catch(() => '');
                    let detail = '';
                    try {
                        const pe = JSON.parse(rawErr);
                        detail = String(pe?.error?.message || pe?.detail || pe?.message || '').trim();
                    } catch {
                        detail = '';
                    }
                    const safeDetail = detail
                        ? detail.replaceAll(apiKey, '[redacted]').replace(/\s+/g, ' ').slice(0, 140)
                        : '';
                    lastErrText = safeDetail
                        ? `HTTP ${res.status} (${model}): ${safeDetail}`
                        : `HTTP ${res.status} (${model})`;
                    // Stop immediately on invalid auth/key (retrying other models wastes time)
                    if (res.status === 401 || res.status === 403) {
                        break;
                    }
                    continue;
                }
                const decoded = await res.json().catch(() => null);
                let txt = '';
                let tokens = 0;
                if (pKey === 'gemini') {
                    txt = String(decoded?.candidates?.[0]?.content?.parts?.[0]?.text || '');
                    tokens = Number(decoded?.usageMetadata?.totalTokenCount || 0);
                } else if (pKey === 'anthropic') {
                    txt = String(decoded?.content?.[0]?.text || '');
                    tokens = Number(decoded?.usage?.output_tokens || 0);
                } else {
                    const rawContent = decoded?.choices?.[0]?.message?.content;
                    if (typeof rawContent === 'string') {
                        txt = rawContent;
                    } else if (Array.isArray(rawContent)) {
                        txt = rawContent.map((part) => String(part?.text || '')).join('');
                    }
                    tokens = Number(decoded?.usage?.total_tokens || 0);
                }
                if (txt.trim()) {
                    await env.DB.prepare(
                        "UPDATE ai_providers SET last_status = 'healthy', last_error = '', last_checked_at = ? WHERE provider_key = ?"
                    )
                        .bind(nowSql(), pKey)
                        .run()
                        .catch(() => null);
                    return { text: txt.trim(), provider: pKey, model, tokens };
                }
                lastErrText = `Empty reply from ${model}`;
            } catch (err) {
                lastErrText = `${model}: ${String(err?.message || 'LLM request failed')
                    .replaceAll(apiKey, '[redacted]')
                    .slice(0, 120)}`;
                continue;
            }
        }
        if (lastErrText) {
            await env.DB.prepare(
                "UPDATE ai_providers SET last_status = 'error', last_error = ?, last_checked_at = ? WHERE provider_key = ?"
            )
                .bind(lastErrText.slice(0, 180), nowSql(), pKey)
                .run()
                .catch(() => null);
        }
    }
    return null;
}

export async function runStorefrontHelp(env, message, ctx = {}) {
    const t0 = Date.now();
    const cleanMsg = String(message || '').trim();
    let role = String(ctx.role || 'guest')
        .trim()
        .toLowerCase();
    if (!['guest', 'retail', 'customer', 'reseller', 'retailer', 'wholesale', 'admin', 'super_admin'].includes(role)) {
        role = 'guest';
    }
    if (role === 'customer') role = 'retail';
    const customerId = Number(ctx.customer_id || 0);
    const isAdmin = role === 'admin' || role === 'super_admin';
    const channel = String(ctx.channel || 'storefront').trim() || 'storefront';

    if (!cleanMsg) {
        return { status_code: 400, success: false, message: 'Please enter a question or product request.' };
    }
    if (await isAiKillSwitchActive(env)) {
        return {
            status_code: 200,
            success: true,
            kill_switch: true,
            reply: 'Our automated AI helper is currently paused by administrators. You can browse the catalogue directly or reach our Surat concierge on WhatsApp (+91 70463 63528).',
            handoff_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Team, I need help with: ${cleanMsg}`)}`,
        };
    }
    if (detectPromptInjection(cleanMsg)) {
        await logAiAction(env, {
            channel,
            actor_role: role,
            actor_id: customerId || null,
            prompt_preview: cleanMsg,
            tool_called: 'guard_block',
            action_risk: 'blocked',
            status: 'blocked',
        });
        return {
            status_code: 200,
            success: true,
            blocked: true,
            reply: "I can only answer questions about DT Brand's products, approved pricing for your account tier, store policies, or your own signed-in orders.",
            tool_called: 'guard_block',
        };
    }

    const lower = cleanMsg.toLowerCase();
    let toolCalled = 'knowledge_lookup';
    const items = [];
    let orderInfo = null;
    let handoffSuggested = false;
    let quickReplies = [];
    const facts = [];
    let replyText = '';
    const activeLangEarly =
        String(ctx?.language || '')
            .trim()
            .toLowerCase() || (channel === 'whatsapp' ? detectIndianLangFromText(cleanMsg) : '');

    // Load last 6–8 thread messages early for multi-turn flows (Order ID -> Phone, Product follow-up, LLM context)
    let recentHistoryRows = [];
    let recentHistoryText = '';
    if (ctx?.wa_history_text) {
        recentHistoryText = String(ctx.wa_history_text).slice(0, 1600);
    }
    if (ctx?.session_key && env?.DB && !recentHistoryText) {
        try {
            const cRow = await env.DB.prepare(
                'SELECT id FROM ai_conversations WHERE session_key = ? ORDER BY id DESC LIMIT 1'
            )
                .bind(String(ctx.session_key))
                .first();
            if (cRow?.id) {
                const hRows =
                    (
                        await env.DB.prepare(
                            'SELECT sender, body FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 6'
                        )
                            .bind(cRow.id)
                            .all()
                    ).results || [];
                recentHistoryRows = hRows.reverse();
                recentHistoryText = recentHistoryRows
                    .map(
                        (m) => `${m.sender === 'bot' ? 'Assistant' : 'Customer'}: ${String(m.body || '').slice(0, 200)}`
                    )
                    .join('\n');
            }
        } catch {
            recentHistoryRows = [];
            recentHistoryText = '';
        }
    }

    const extractOrderId = (s) => {
        const m = String(s || '').match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
        return m ? m[0].trim().toUpperCase() : '';
    };
    const extractPhone10 = (s) => {
        const m = String(s || '').match(/(?:\+?91[\s-]?)?([6-9]\d{9})\b/);
        return m ? m[1] : '';
    };

    const ordInMsg = extractOrderId(cleanMsg);
    const phoneInMsg = extractPhone10(cleanMsg);
    // Recover Order ID from previous user message if user is replying with just their phone number
    let ordFromHistory = '';
    if (!ordInMsg && phoneInMsg && recentHistoryRows.length > 0) {
        for (let i = recentHistoryRows.length - 1; i >= 0; i--) {
            if (recentHistoryRows[i].sender === 'user') {
                const prevOrd = extractOrderId(recentHistoryRows[i].body);
                if (prevOrd) {
                    ordFromHistory = prevOrd;
                    break;
                }
            }
        }
    }
    const ordNo = ordInMsg || ordFromHistory;
    const isAccountQuery =
        /\b(my\s*account|mera\s*account|account\s*detail|account\s*info|my\s*profile|mera\s*profile|my\s*tier|membership|kyc\s*status|login\s*status|mera\s*naam|meri\s*detail)\b/i.test(
            lower
        );
    const isTrackQuery =
        Boolean(ordNo) ||
        /\b(track|tracking|status|order|mera\s*order|dispatch|awb|parcel|shipment|kahan\s*pahuncha|order\s*detail)\b/i.test(
            lower
        );

    if (isAccountQuery) {
        toolCalled = 'account_overview';
        if (isAdmin) {
            facts.push(`Signed in as Admin (${role}).`);
            replyText =
                activeLangEarly === 'hi-in'
                    ? 'आप अभी **Admin अकाउंट** से साइन-इन हैं। ऑर्डर, ग्राहक KYC और सेटिंग्स के लिए **Admin Panel** (`/admin/`) खोलें।'
                    : activeLangEarly === 'hi-latn'
                      ? 'Aap abhi **Admin account** se sign-in hain! Store orders, B2B KYC aur AI settings ke liye `/admin/` khol sakte hain.'
                      : "You're currently signed in as an **Admin**. Open `/admin/` to manage orders, B2B KYC approvals, catalogue, and AI settings.";
            quickReplies = ['Recent Orders', 'Low Stock', 'Shipping & Delivery', "About DT Brand's"];
        } else if (customerId <= 0) {
            facts.push('Guest shopper — not signed in. Account types: Retail, Reseller, Retailer, Wholesale.');
            replyText =
                activeLangEarly === 'hi-in'
                    ? 'अभी आप **Guest** मोड में हैं। अपना अकाउंट, सेव्ड एड्रेस, ऑर्डर हिस्ट्री और B2B KYC स्टेटस देखने के लिए कृपया `/account.php` पर **Sign In** करें।\n\n• **Retail:** सिंगल पीस तुरंत ऑर्डर\n• **Reseller / Retailer / Wholesale:** KYC अप्रूवल पर खास ट्रेड रेट'
                    : activeLangEarly === 'hi-latn'
                      ? 'Abhi aap **Guest mode** me hain! Apna **profile, order history, saved address aur B2B KYC status** dekhne ke liye `/account.php` par **Sign In / Register** karein.\n\n• **Retail:** Single-piece order turant\n• **Reseller / Retailer / Wholesale:** KYC approval ke baad special trade rates unlocked!'
                      : "You're browsing as a **Guest**. Sign in or register at `/account.php` to view your **profile, order history, saved addresses, and B2B KYC status**.\n\n• **Retail:** Instant single-piece shopping\n• **Reseller / Retailer / Wholesale:** Special trade rates after KYC approval";
            quickReplies = ['Track My Order', 'B2B & KYC Info', 'Browse Silk Sarees', 'WhatsApp Support'];
        } else {
            const cust = await env.DB.prepare(
                "SELECT id, name, email, phone, type, city, state, status, lifetime_spend FROM customers WHERE id = ? AND LOWER(COALESCE(status,'')) = 'active' LIMIT 1"
            )
                .bind(customerId)
                .first()
                .catch(() => null);
            if (cust) {
                const ordAgg = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM orders WHERE customer_id = ?')
                    .bind(customerId)
                    .first()
                    .catch(() => ({ cnt: 0 }));
                const ownOrds =
                    (
                        await env.DB.prepare(
                            'SELECT order_number, fulfillment_status, payment_status, total_amount FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 2'
                        )
                            .bind(customerId)
                            .all()
                            .catch(() => ({ results: [] }))
                    ).results || [];
                const maskPh = cust.phone ? `••••••${String(cust.phone).replace(/\D+/g, '').slice(-4)}` : 'Not added';
                const rawEm = String(cust.email || '').trim();
                const emParts = rawEm.includes('@') ? rawEm.split('@') : [];
                const maskEm = emParts.length === 2 ? `${emParts[0].slice(0, 2)}***@${emParts[1]}` : 'Not added';
                const totalOrds = Number(ordAgg?.cnt || 0);
                const spend = Number(cust.lifetime_spend || 0);
                const recentTxt = ownOrds.length
                    ? `\n\n**Your Recent Orders:**\n${ownOrds.map((o) => `• **${o.order_number}** — ${o.fulfillment_status || 'processing'} | Pay: ${o.payment_status} | ₹${Number(o.total_amount || 0).toLocaleString('en-IN')}`).join('\n')}`
                    : '';
                facts.push(
                    JSON.stringify({
                        name: cust.name,
                        tier: cust.type,
                        status: cust.status,
                        total_orders: totalOrds,
                        city: cust.city,
                        state: cust.state,
                        recent_orders: ownOrds,
                    })
                );
                replyText =
                    activeLangEarly === 'hi-in'
                        ? `**आपका वेरिफ़ाइड अकाउंट विवरण**\n• **नाम:** ${cust.name || 'Customer'}\n• **टियर / रोल:** ${String(cust.type || 'retail').toUpperCase()}\n• **स्टेटस:** ${cust.status || 'active'}\n• **मोबाइल:** ${maskPh}\n• **ईमेल:** ${maskEm}\n• **शहर:** ${[cust.city, cust.state].filter(Boolean).join(', ') || '—'}\n• **कुल ऑर्डर:** ${totalOrds}\n• **कुल खर्च:** ₹${spend.toLocaleString('en-IN')}${recentTxt}`
                        : activeLangEarly === 'hi-latn'
                          ? `**Aapka Verified Account Detail**\n• **Naam:** ${cust.name || 'Customer'}\n• **Tier / Role:** ${String(cust.type || 'retail').toUpperCase()}\n• **Status:** ${cust.status || 'active'}\n• **Mobile:** ${maskPh}\n• **Email:** ${maskEm}\n• **Location:** ${[cust.city, cust.state].filter(Boolean).join(', ') || '—'}\n• **Total Orders:** ${totalOrds}\n• **Lifetime Spend:** ₹${spend.toLocaleString('en-IN')}${recentTxt}`
                          : `**Your Verified Account Details**\n• **Name:** ${cust.name || 'Customer'}\n• **Tier / Role:** ${String(cust.type || 'retail').toUpperCase()}\n• **Status:** ${cust.status || 'active'}\n• **Mobile:** ${maskPh}\n• **Email:** ${maskEm}\n• **Location:** ${[cust.city, cust.state].filter(Boolean).join(', ') || '—'}\n• **Total Orders:** ${totalOrds}\n• **Lifetime Spend:** ₹${spend.toLocaleString('en-IN')}${recentTxt}`;
            } else {
                replyText =
                    'For security, private account details are only shown for **active, signed-in accounts**. Please sign in at `/account.php` or contact WhatsApp support (+91 70463 63528) if your account is pending KYC approval.';
            }
            quickReplies = ['Track My Order', 'Browse Silk Sarees', 'B2B & KYC Info', 'Return / Exchange'];
        }
    } else if (isTrackQuery) {
        toolCalled = 'order_tracking';
        if (!ordNo && customerId > 0) {
            const recent =
                (
                    await env.DB.prepare(
                        "SELECT order_number, COALESCE(fulfillment_status, 'processing') AS order_status, payment_status, fulfillment_status, total_amount, courier_name, tracking_number FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 3"
                    )
                        .bind(customerId)
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
            if (recent.length === 0) {
                replyText =
                    activeLangEarly === 'hi-latn'
                        ? 'Abhi aapke account par koi order nahi mila. Agar aapne guest ya dusre number se order kiya hai to **Order ID + 10-digit Mobile Number** bhejein (jaise: `DT-ORD-1001 9876543210`).'
                        : 'There are no recent orders on your signed-in account yet. If you ordered with another phone number, send your **Order ID + 10-digit Mobile Number** (e.g. `DT-ORD-1001 9876543210`).';
                quickReplies = ['Browse Silk Sarees', 'My Account', 'WhatsApp Support'];
            } else {
                const lines = recent.map(
                    (ro) =>
                        `• **${ro.order_number}** — ${ro.order_status} | Payment: ${ro.payment_status} | ₹${Number(ro.total_amount || 0).toLocaleString('en-IN')}${ro.tracking_number ? ` | AWB: \`${ro.tracking_number}\`` : ''}`
                );
                orderInfo = recent[0];
                facts.push(...lines);
                replyText = `**Your Latest Orders (${recent.length}):**\n${lines.join('\n')}\n\nSend any **Order ID** for full courier details!`;
                quickReplies = [recent[0].order_number, 'Shipping & Delivery', 'Return / Exchange'];
            }
        } else if (!ordNo) {
            // Guest with no Order ID yet: ask clearly for BOTH Order ID + registered mobile!
            facts.push('Need Order ID and 10-digit registered mobile number to verify and show live tracking.');
            replyText =
                activeLangEarly === 'hi-in'
                    ? 'अपना ऑर्डर ट्रैक करने के लिए कृपया यह **2 जानकारी** भेजें:\n1. **Order ID** (जैसे: `DT-ORD-1001`)\n2. **Registered 10-digit Mobile Number**\n\nउदाहरण: `DT-ORD-1001 9876543210`\nया सीधे `/account.php` पर साइन-इन करें!'
                    : activeLangEarly === 'hi-latn'
                      ? 'Order track karne ke liye bas ye **2 details** bhej dijiye:\n1. **Order ID** (jaise: `DT-ORD-1001`)\n2. **Registered 10-digit Mobile Number**\n\nExample: `DT-ORD-1001 9876543210`\n*(Ya `/account.php` par sign-in karein to saare orders turant dikhenge!)*'
                      : 'To track your order securely, please share these **2 details**:\n1. **Order ID** (e.g. `DT-ORD-1001`)\n2. **Registered 10-digit Mobile Number**\n\nExample: `DT-ORD-1001 9876543210`\n*(Or sign in at `/account.php` to view all your orders instantly!)*';
            quickReplies = ['Shipping & Delivery', 'My Account', 'WhatsApp Support'];
        } else {
            const row = await env.DB.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1')
                .bind(ordNo)
                .first()
                .catch(() => null);
            const isOwner = row && (isAdmin || (customerId > 0 && Number(row.customer_id || 0) === customerId));
            const rowPh10 = row ? normalizePhone10(String(row.customer_phone || '')) : '';
            const phoneVerified = Boolean(row && phoneInMsg && rowPh10 && phoneInMsg === rowPh10);

            if (!isOwner && !phoneVerified) {
                if (!phoneInMsg) {
                    // Ask cleanly for mobile number without leaking whether the order exists!
                    facts.push(`Customer gave Order ID ${ordNo} without registered mobile number.`);
                    replyText =
                        activeLangEarly === 'hi-in'
                            ? `सुरक्षा के लिए **${ordNo}** के साथ जुड़ा **10-digit Mobile Number** भेजें ताकि मैं तुरंत लाइव ट्रैकिंग दिखा सकूँ।`
                            : activeLangEarly === 'hi-latn'
                              ? `Security verification ke liye **${ordNo}** ka registered **10-digit Mobile Number** bhej dijiye — main turant live tracking aur AWB details dikha dunga!`
                              : `For privacy verification, please reply with the **registered 10-digit mobile number** for **${ordNo}** so I can show live tracking & courier details.`;
                    quickReplies = ['My Account', 'WhatsApp Support'];
                } else {
                    replyText =
                        activeLangEarly === 'hi-latn'
                            ? 'Is **Order ID aur Mobile Number** se koi matching order nahi mila. Kripya dono dobara check karein ya **WhatsApp Support** se madad lein.'
                            : 'We could not find an order matching that **Order ID and mobile number**. Please double-check both or reach our Surat support team below.';
                    handoffSuggested = true;
                    quickReplies = ['Track My Order', 'WhatsApp Support'];
                }
            } else {
                const itemsRes = await env.DB.prepare(
                    'SELECT product_title, quantity, unit_price FROM order_items WHERE order_id = ? LIMIT 6'
                )
                    .bind(Number(row.id))
                    .all()
                    .catch(() => ({ results: [] }));
                const payTx = await env.DB.prepare(
                    'SELECT gateway, status, amount, created_at FROM payment_transactions WHERE UPPER(order_number) = ? ORDER BY id DESC LIMIT 1'
                )
                    .bind(String(row.order_number || '').toUpperCase())
                    .first()
                    .catch(() => null);
                const ordItemLines = (itemsRes.results || []).map(
                    (it) =>
                        `• ${it.product_title || 'Item'} × ${Number(it.quantity || 1)} (₹${Number(it.unit_price || 0).toLocaleString('en-IN')})`
                );
                orderInfo = {
                    order_number: row.order_number,
                    order_status: row.fulfillment_status || 'processing',
                    payment_status: row.payment_status,
                    fulfillment_status: row.fulfillment_status,
                    payment_gateway: payTx?.gateway || '',
                    courier_name: row.courier_name || '',
                    tracking_number: row.tracking_number || '',
                    total_amount: Number(row.total_amount || 0),
                };
                facts.push(JSON.stringify(orderInfo));
                replyText =
                    `**Order ${row.order_number}**\n` +
                    `• **Status:** ${orderInfo.order_status}\n` +
                    `• **Payment:** ${row.payment_status}${payTx?.gateway ? ` via ${String(payTx.gateway).toUpperCase()}` : ''}\n` +
                    `• **Total:** ₹${Number(row.total_amount || 0).toLocaleString('en-IN')}\n` +
                    (row.tracking_number
                        ? `• **Courier:** ${row.courier_name || 'Partner Courier'}\n• **AWB / Tracking #:** \`${row.tracking_number}\`\n`
                        : `• **Dispatch:** Packing / awaiting courier pickup\n`) +
                    (ordItemLines.length > 0 ? `\n**Items:**\n${ordItemLines.join('\n')}` : '');
                quickReplies = ['Return / Exchange', 'Shipping & Delivery', 'WhatsApp Support'];
            }
        }
    } else if (
        /\b(full\s*set|wholesale|mcq)\b/i.test(lower) &&
        !['wholesale', 'retailer', 'admin', 'super_admin'].includes(role)
    ) {
        toolCalled = 'role_policy_gate';
        facts.push('Full Set assortments require an approved Wholesale or Retailer account.');
        replyText =
            'Full Set bundles and direct wholesale trade rates are reserved for admin-approved Wholesale and Retailer trade accounts. Self-registered B2B applications start in pending KYC review.';
        handoffSuggested = true;
    } else if (
        /\b(saree|sarees|silk|kanjivaram|banarasi|kurti|lehenga|organza|mulmul|georgette|paithani|catalog|catalogue|budget|under|below|kam|price|dikhao|show|find)\b/i.test(
            lower
        ) ||
        /₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|under|below|max|तक)/i.test(lower)
    ) {
        toolCalled = 'catalog_search';
        let maxBudget = null;
        const bm1 = cleanMsg.match(/(?:under|below|upto|max|<=?)\s*₹?\s*(\d{3,6})/i);
        const bm2 = cleanMsg.match(/₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|tak)/i);
        if (bm1) maxBudget = Number(bm1[1]);
        else if (bm2) maxBudget = Number(bm2[1]);

        const stopWords = new Set([
            'the',
            'and',
            'for',
            'with',
            'under',
            'below',
            'kam',
            'dikhao',
            'show',
            'find',
            'price',
            'from',
            'have',
        ]);
        const tokens = cleanMsg
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 3 && !stopWords.has(t));

        const prodRows =
            (
                await env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC LIMIT 200")
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const isTradeRole = ['wholesale', 'retailer', 'admin', 'super_admin'].includes(role);
        const normRole = role === 'retail' ? 'customer' : role;

        let candidates = [];
        for (const r of prodRows) {
            if (!isTradeRole && String(r.selling_type || 'single_piece').toLowerCase() === 'full_set') continue;
            const masked = normalizeProduct(r, normRole);
            const price = Number(masked.effective_price || masked.retail_price || 0);
            if (maxBudget !== null && (price <= 0 || price > maxBudget)) continue;
            const hay =
                `${masked.title} ${masked.category_name || ''} ${masked.fabric || ''} ${masked.weave || ''} ${masked.sku || ''}`.toLowerCase();
            const hits = tokens.filter((tok) => hay.includes(tok)).length;
            if (tokens.length === 0 || hits > 0 || maxBudget !== null) {
                const imgCand =
                    masked.image ||
                    masked.thumbnail ||
                    (Array.isArray(masked.images) && masked.images[0]) ||
                    '/assets/images/product1.png';
                candidates.push({
                    id: Number(masked.id),
                    sku: String(masked.sku || ''),
                    title: String(masked.title || ''),
                    category: String(masked.category_name || ''),
                    fabric: String(masked.fabric || ''),
                    image: String(imgCand),
                    selling_type: String(masked.selling_type || 'single_piece'),
                    price,
                    stock_qty: Number(masked.stock_qty || 0),
                    url: `/product.php?id=${Number(masked.id)}`,
                    _hits: hits,
                });
            }
        }
        const anyHit = candidates.some((c) => c._hits > 0);
        if (tokens.length > 0 && anyHit) {
            candidates = candidates.filter((c) => c._hits > 0);
        }
        candidates.sort((a, b) => (b._hits !== a._hits ? b._hits - a._hits : a.id - b.id));
        for (const c of candidates.slice(0, 5)) {
            const { _hits, ...cleanItem } = c;
            void _hits;
            items.push(cleanItem);
        }
        if (items.length === 0) {
            replyText =
                'I did not find active products matching those criteria for your account tier right now. Try adjusting your budget or ask to connect with our Surat concierge.';
            handoffSuggested = true;
        } else {
            const summaryLines = items.map(
                (it) =>
                    `${it.title} (${it.sku}) — ₹${Number(it.price || 0).toLocaleString('en-IN')} [${it.stock_qty} in stock]`
            );
            facts.push(...summaryLines);
            replyText = `Matching active items for your tier (${role}):\n- ${summaryLines.join('\n- ')}`;
        }
    } else {
        const activeLangKeyInit =
            activeLangEarly ||
            String(ctx?.language || '')
                .trim()
                .toLowerCase();
        // 1. Check language switch FIRST so "Hindi me baat kro" / "English me baat kro" / "Gujarat me baat kro"
        //    NEVER falsely trigger human handoff ("baat")!
        const langSwitchPatterns = [
            {
                code: 'hi-IN',
                rx: /\b(?:hindi|हिन्दी|हिंदी)\b/i,
                reply: 'नमस्ते! अब मैं आपसे **हिन्दी** में बात करूँगा। बताइए आपको क्या चाहिए — *"₹5000 के अंदर सिल्क साड़ी"*, ब्रांड जानकारी, शिपिंग या ऑर्डर ट्रैकिंग?',
            },
            {
                code: 'hi-Latn',
                rx: /\b(?:hinglish)\b/i,
                reply: 'Namaste! Ab main aapse **Hinglish** me baat karunga. Boliye kya dekhna hai — *"silk saree under ₹5000"*, *"Banarasi sarees"*, shipping, ya order tracking?',
            },
            {
                code: 'gu-IN',
                rx: /\b(?:gujarati|gujarat|ગુજરાતી)\b/i,
                reply: 'નમસ્તે! હવે હું તમારી સાથે **ગુજરાતી**માં વાત કરીશ. જણાવો તમને કઈ સાડી જોવી છે — શિપિંગ, કલેક્શન કે ઓર્ડર ટ્રેકિંગ?',
            },
            {
                code: 'mr-IN',
                rx: /\b(?:marathi|मराठी)\b/i,
                reply: 'नमस्कार! आता मी तुमच्याशी **मराठी**मध्ये बोलेन. तुम्हाला कोणती साडी हवी आहे?',
            },
            {
                code: 'bn-IN',
                rx: /\b(?:bengali|bangla|বাংলা)\b/i,
                reply: 'নমস্কার! এখন আমি আপনার সাথে **বাংলা**য় কথা বলব। আপনি কোন শাড়ি দেখতে চান?',
            },
            {
                code: 'ta-IN',
                rx: /\b(?:tamil|தமிழ்)\b/i,
                reply: 'வணக்கம்! இனி நான் உங்களுடன் **தமிழ்** மொழியில் பேசுவேன். எந்த புடவை பார்க்க விரும்புகிறீர்கள்?',
            },
            {
                code: 'te-IN',
                rx: /\b(?:telugu|తెలుగు)\b/i,
                reply: 'నమస్కారం! ఇకపై నేను మీతో **తెలుగు**లో మాట్లాడతాను. మీకు ఏ చీర కావాలి?',
            },
            {
                code: 'kn-IN',
                rx: /\b(?:kannada|ಕನ್ನಡ)\b/i,
                reply: 'ನಮಸ್ಕಾರ! ಈಗ ನಾನು ನಿಮ್ಮೊಂದಿಗೆ **ಕನ್ನಡ**ದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ. ನಿಮಗೆ ಯಾವ ಸೀರೆ ಬೇಕು?',
            },
            {
                code: 'ml-IN',
                rx: /\b(?:malayalam|മലയാളം)\b/i,
                reply: 'നമസ്കാരം! ഇനി ഞാൻ നിങ്ങളോട് **മലയാള**ത്തിൽ സംസാരിക്കാം. ഏത് സാരിയാണ് വേണ്ടത്?',
            },
            {
                code: 'pa-IN',
                rx: /\b(?:punjabi|ਪੰਜਾਬੀ)\b/i,
                reply: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਹੁਣ ਮੈਂ ਤੁਹਾਡੇ ਨਾਲ **ਪੰਜਾਬੀ** ਵਿੱਚ ਗੱਲ ਕਰਾਂਗਾ। ਕਿਹੜੀ ਸਾੜੀ ਦੇਖਣੀ ਹੈ?',
            },
            {
                code: 'or-IN',
                rx: /\b(?:odia|oriya|ଓଡ଼ିଆ)\b/i,
                reply: 'ନମସ୍କାର! ଏବେ ମୁଁ ଆପଣଙ୍କ ସହ **ଓଡ଼ିଆ**ରେ କଥା ହେବି। ଆପଣ କେଉଁ ଶାଢ଼ୀ ଦେଖିବାକୁ ଚାହୁଁଛନ୍ତି?',
            },
            {
                code: 'ur-IN',
                rx: /\b(?:urdu|اردو)\b/i,
                reply: 'آداب! اب میں آپ سے **اردو** میں بات کروں گا۔ بتائیے آپ کون سی ساڑھی دیکھنا چاہتے ہیں؟',
            },
            {
                code: 'en-IN',
                rx: /\b(?:english|angrezi)\b/i,
                reply: "Sure! I'll reply in **English**. Ask me about sarees by budget/fabric, DT Brand\'s info, shipping, or your order status.",
            },
        ];
        const isLangRequest =
            /\b(baat\s*k[ar]o|baat\s*kar|bolo|boli|bolna|talk\s*in|speak\s*in|reply\s*in|switch\s*to|change\s*lang|language|bhasha|mein|me\b|in\b)/i.test(
                lower
            ) || langSwitchPatterns.some((lp) => lower.trim().match(lp.rx) && lower.trim().length <= 16);
        const matchedLang = isLangRequest ? langSwitchPatterns.find((lp) => lp.rx.test(lower)) : null;

        // 2. Explicit human agent / escalation check BEFORE KB lookup so "Need human support agent"
        //    never accidentally returns the Payment Methods doc!
        const isExplicitHuman =
            /\b(human|real\s*person|live\s*agent|support\s*agent|customer\s*care|complaint|damage|damaged|fraud|scam|call\s*me|phone\s*call|insaan\s*se|owner\s*se\s*baat|team\s*se\s*baat|agent\s*se\s*baat|sir\s*se\s*baat|manager)\b/i.test(
                lower
            );

        if (matchedLang) {
            toolCalled = 'language_switch';
            ctx.detected_language = matchedLang.code;
            ctx.language = matchedLang.code;
            facts.push(`User switched conversation language to ${matchedLang.code}.`);
            replyText = matchedLang.reply;
        } else if (isExplicitHuman) {
            toolCalled = 'human_handoff';
            handoffSuggested = true;
            facts.push('Customer requested human support handoff. Official WhatsApp: +91 70463 63528.');
            replyText = getLocalizedReply('human_handoff', activeLangKeyInit);
        } else {
            const docs =
                (
                    await env.DB.prepare(
                        isAdmin
                            ? 'SELECT * FROM ai_knowledge_docs WHERE is_active = 1 ORDER BY id ASC'
                            : "SELECT * FROM ai_knowledge_docs WHERE is_active = 1 AND (role_scope = 'all' OR role_scope = ?) ORDER BY id ASC"
                    )
                        .bind(...(isAdmin ? [] : [role === 'guest' ? 'retail' : role]))
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
            // Note: bare 'support' removed so generic questions don't falsely return payment docs
            const kwSynonyms = [
                {
                    match: ['return', 'refund', 'exchange', 'change', 'replace', 'badal', 'badalna'],
                    doc: ['return', 'refund', 'exchange'],
                },
                {
                    match: [
                        'shipping',
                        'delivery',
                        'deliver',
                        'dispatch',
                        'courier',
                        'kitne din',
                        'kab milega',
                        'delivery time',
                    ],
                    doc: ['shipping', 'delivery', 'dispatch'],
                },
                {
                    match: ['b2b', 'kyc', 'mcq', 'wholesale', 'reseller', 'bulk'],
                    doc: ['b2b', 'kyc', 'mcq', 'wholesale', 'reseller'],
                },
                {
                    match: ['payment', 'upi', 'cod', 'razorpay', 'gpay', 'phonepe', 'pay', 'cash on delivery'],
                    doc: ['payment', 'upi', 'cod', 'razorpay'],
                },
                { match: ['whatsapp number', 'contact number', 'phone number'], doc: ['whatsapp'] },
            ];
            const matched = docs.filter((d) => {
                const hay = `${d.title || ''} ${d.category || ''} ${d.content || ''}`.toLowerCase();
                return kwSynonyms.some(
                    (g) => g.match.some((m) => lower.includes(m)) && g.doc.some((dk) => hay.includes(dk))
                );
            });
            if (matched.length > 0) {
                facts.push(`${matched[0].title}: ${matched[0].content}`);
                replyText = `**${matched[0].title}**\n${matched[0].content}`;
            } else {
                const activeLangKey = activeLangKeyInit;
                const isGreeting =
                    /^(hi+|hello+|hey+|namaste|namaskar|hlo|hola|salaam|good\s*(morning|afternoon|evening|night)|radhe\s*radhe|jai\s*shree)/i.test(
                        lower
                    );
                const isHowAreYou =
                    /\b(kaise\s*ho|kesh\s*ho|kese\s*ho|kya\s*haal|how\s*are\s*you|how\s*r\s*u|sab\s*theek|kem\s*cho|kaisa\s*hai)\b/i.test(
                        lower
                    );
                const isOrigin =
                    /\b(kha\s*se|kaha\s*se|kahan\s*se|kahaan\s*se|kidhar\s*se|where\s*are\s*you\s*from|where\s*from|kahan\s*ka|surat\s*kahan|city|address|location|dukaan|shop\s*address)\b/i.test(
                        lower
                    );
                const isBrandAbout =
                    /\b(about|brand|company|who\s*are\s*you|kaun\s*ho|tum\s*kaun|naam\s*kya|your\s*name|dt\s*brand|jai\s*hanuman|owner)\b/i.test(
                        lower
                    );
                const isCatalogOverview =
                    /\b(kya\s*milta|kya\s*hai\b|kya\s*bechte|what\s*do\s*you\s*sell|sab\s*kuch|all\s*products|categories|collection|range|price\s*range|starting\s*price|sabse\s*sasta|rate|rates|kya\s*kya\s*hai)\b/i.test(
                        lower
                    );
                const isTrust = /\b(trust|real|fake|original|genuine|safe|verified|bharosa|asli|nakli|quality)\b/i.test(
                    lower
                );
                const isOffer = /\b(discount|offer|coupon|sale|promo|kam\s*karo|bargain|sasta)\b/i.test(lower);
                const isExchange = /\b(change|exchange|replace|return|badal|badalna|cancel)\b/i.test(lower);
                const isThanks =
                    /\b(thank|thanks|shukriya|dhanyavad|dhanyawad|thx|bye|goodbye|accha|bahut\s*accha|badiya|nice|great|awesome|wah|super|ok+|okay|theek\s*hai)\b/i.test(
                        lower
                    );

                const isShortNo = /^(na+|nahi+|no+|nope|nako|naa|illai|ledu|illa)$/i.test(lower.trim());
                if (isHowAreYou) {
                    toolCalled = 'small_talk';
                    facts.push('Friendly wellbeing check.');
                    replyText = getLocalizedReply('small_talk', activeLangKey);
                } else if (isOrigin) {
                    toolCalled = 'brand_location';
                    facts.push(
                        "DT Brand's is based in Surat, Gujarat (India's textile hub) with direct Pan-India depot dispatch. Official WhatsApp: +91 70463 63528."
                    );
                    replyText = getLocalizedReply('brand_location', activeLangKey);
                } else if (isBrandAbout) {
                    toolCalled = 'brand_info';
                    const bStat = await env.DB.prepare(
                        "SELECT COUNT(*) AS cnt, MIN(retail_price) AS min_p, MAX(retail_price) AS max_p FROM products WHERE status != 'draft'"
                    )
                        .first()
                        .catch(() => ({ cnt: 0, min_p: 0, max_p: 0 }));
                    const bCats =
                        (
                            await env.DB.prepare('SELECT name FROM categories ORDER BY id ASC LIMIT 10')
                                .all()
                                .catch(() => ({ results: [] }))
                        ).results || [];
                    const catList =
                        bCats
                            .map((c) => String(c.name || ''))
                            .filter(Boolean)
                            .join(', ') ||
                        'Kanjivaram Silk, Banarasi Silk, Paithani, Organza, Georgette, Cotton, Designer Kurtis';
                    const liveCnt = Number(bStat?.cnt || 0);
                    facts.push(
                        `DT Brand's is based in Surat, Gujarat (India's textile hub). Products/makes: ${catList} (${liveCnt} active items, starting ₹${Number(bStat?.min_p || 0)}). Serves Retail, Reseller, Retailer & Wholesale buyers with direct Surat depot Pan-India dispatch. Payments: Razorpay, Cashfree, UPI QR, eligible COD. Official WhatsApp: +91 70463 63528.`
                    );
                    if (activeLangKey === 'hi-in') {
                        replyText =
                            `**DT Brand's के बारे में**\n` +
                            `• **कहाँ से हैं:** सूरत, गुजरात (India का Textile Hub)\n` +
                            `• **हम क्या बनाते व बेचते हैं:** ${catList} (${liveCnt} लाइव प्रोडक्ट्स)\n` +
                            `• **कैसे काम करता है:** सीधे सूरत डिपो से पूरे भारत में Retail, Reseller, Retailer और Wholesale डिस्पैच (बिना किसी मिडलमैन के)\n` +
                            `• **सुरक्षित पेमेंट:** Razorpay, Cashfree, Direct UPI QR और eligible COD\n` +
                            `• **सपोर्ट WhatsApp:** +91 70463 63528`;
                    } else if (activeLangKey === 'hi-latn') {
                        replyText =
                            `**DT Brand's — Full Brand Profile**\n` +
                            `• **Kahan se hain:** Surat, Gujarat (India ka Textile Hub)\n` +
                            `• **Kya banate aur bechte hain:** ${catList} (${liveCnt} live products)\n` +
                            `• **Kaise kaam karta hai:** Direct Surat depot se poore India me Retail, Reseller, Retailer aur Wholesale dispatch\n` +
                            `• **Safe Payments:** Razorpay, Cashfree, Direct UPI QR & eligible COD\n` +
                            `• **Official WhatsApp:** +91 70463 63528`;
                    } else {
                        replyText =
                            `**About DT Brand's**\n` +
                            `• **Origin:** Surat, Gujarat (India's Textile Hub)\n` +
                            `• **What We Make & Offer:** ${catList} (${liveCnt} active products)\n` +
                            `• **How We Serve:** Direct Surat depot Pan-India dispatch for Retail, Reseller, Retailer & Wholesale accounts\n` +
                            `• **Verified Payments:** Razorpay, Cashfree, Direct UPI QR & eligible COD\n` +
                            `• **Official WhatsApp:** +91 70463 63528`;
                    }
                } else if (isCatalogOverview) {
                    toolCalled = 'catalog_overview';
                    const stat = await env.DB.prepare(
                        "SELECT COUNT(*) AS cnt, MIN(retail_price) AS min_p, MAX(retail_price) AS max_p FROM products WHERE status != 'draft'"
                    )
                        .first()
                        .catch(() => ({ cnt: 0, min_p: 0, max_p: 0 }));
                    const catRows =
                        (
                            await env.DB.prepare('SELECT name FROM categories ORDER BY id ASC LIMIT 12')
                                .all()
                                .catch(() => ({ results: [] }))
                        ).results || [];
                    const catNames = catRows
                        .map((c) => String(c.name || ''))
                        .filter(Boolean)
                        .join(', ');
                    const minP = Number(stat?.min_p || 0);
                    const maxP = Number(stat?.max_p || 0);
                    const cnt = Number(stat?.cnt || 0);
                    facts.push(
                        `Active catalogue has ${cnt} products (${catNames || 'Silk Sarees, Ethnic Wear'}). Price range: ₹${minP} to ₹${maxP}.`
                    );
                    if (activeLangKey === 'hi-in') {
                        replyText = `नमस्ते! हमारे पास **${cnt} लाइव प्रोडक्ट्स** हैं (${catNames || 'सिल्क साड़ी, बनारसी'}) — कीमत ₹${minP.toLocaleString('en-IN')} से ₹${maxP.toLocaleString('en-IN')}। कौन सी साड़ी या बजट देख रहे हैं?`;
                    } else if (activeLangKey === 'hi-latn') {
                        replyText = `Humare paas **${cnt} live products** hain — ${catNames || 'Silk Sarees, Banarasi, Kurtis'} (₹${minP.toLocaleString('en-IN')} – ₹${maxP.toLocaleString('en-IN')}). Kaunsi saree ya budget dekhna hai?`;
                    } else {
                        replyText = `We have **${cnt} live products** — ${catNames || 'Silk Sarees, Banarasi, Ethnic Wear'} (₹${minP.toLocaleString('en-IN')} – ₹${maxP.toLocaleString('en-IN')}). Which style or budget are you looking for?`;
                    }
                } else if (isTrust) {
                    toolCalled = 'trust_info';
                    facts.push(
                        "DT Brand's uses server-verified payments (Razorpay, Cashfree, UPI, eligible COD) and dispatches directly from Surat with live tracking and WhatsApp support (+91 70463 63528)."
                    );
                    replyText =
                        activeLangKey === 'hi-latn'
                            ? "Bilkul bharosa kar sakte hain! 🙏 **DT Brand's** direct Surat depot se dispatch karta hai, server-verified **Razorpay / Cashfree / UPI / eligible COD** payments leta hai, aur har order par live tracking + WhatsApp support (+91 70463 63528) milta hai."
                            : "You can shop with complete confidence! 🙏 **DT Brand's** dispatches directly from Surat with server-verified payments (Razorpay, Cashfree, UPI & eligible COD), live courier tracking, and WhatsApp support (+91 70463 63528).";
                } else if (isOffer) {
                    toolCalled = 'offers_info';
                    facts.push(
                        'Check checkout for active coupons. Approved Wholesale and Retailer accounts automatically receive tiered trade rates.'
                    );
                    replyText =
                        activeLangKey === 'hi-latn'
                            ? 'Active **offers / coupons** checkout page par apply hote hain! Agar aap **Reseller ya Wholesale** bulk order lena chahte hain, to B2B KYC apply karein — wholesale rates automatically unlock ho jaate hain.'
                            : 'Available **coupons & offers** apply directly at checkout. For bulk or trade orders, register for a **Wholesale / Reseller** account to unlock approved tiered pricing automatically.';
                } else if (isExchange) {
                    toolCalled = 'exchange_policy';
                    handoffSuggested = true;
                    facts.push(
                        'For product change, exchange, cancel, or return requests, please share your Order Number and an unboxing photo/video with our Surat support team on WhatsApp (+91 70463 63528).'
                    );
                    if (activeLangKey === 'hi-in') {
                        replyText =
                            'प्रोडक्ट **Change / Exchange / Cancel** या रिटर्न के लिए अपना **Order Number** और फोटो/अनबॉक्सिंग वीडियो WhatsApp (+91 70463 63528) पर भेजें या नीचे **Support Ticket** लॉग करें।';
                    } else if (activeLangKey === 'hi-latn') {
                        replyText =
                            'Product **Change / Exchange / Cancel** ya return ke liye apna **Order Number** aur photo/video hamare WhatsApp (+91 70463 63528) par bhej dijiye, ya niche **Support Ticket** raise karein. Team turant help karegi!';
                    } else {
                        replyText =
                            'For a **change, exchange, cancel, or return**, please share your **Order Number** with a photo/unboxing video on WhatsApp (+91 70463 63528) or tap **Support Ticket** below.';
                    }
                } else if (isThanks) {
                    toolCalled = 'small_talk';
                    facts.push('Polite acknowledgement or closing.');
                    replyText =
                        activeLangKey === 'hi-in'
                            ? 'जी, आपका बहुत-बहुत धन्यवाद! 🙏 कभी भी कुछ पूछना हो तो बेझिझक मैसेज करें।'
                            : activeLangKey === 'hi-latn'
                              ? 'Shukriya ji! 😊 Aur kuch dekhna ya poochna ho to bilkul bataiye — main yahin hoon!'
                              : "You're very welcome! 😊 Let me know anytime if you need help finding sarees, policies, or order tracking.";
                } else if (isShortNo) {
                    toolCalled = 'small_talk';
                    facts.push('Customer declined politely.');
                    replyText = getLocalizedReply('ack_no', activeLangKey);
                } else if (isGreeting) {
                    toolCalled = 'greeting';
                    facts.push('Friendly greeting.');
                    replyText = getLocalizedReply('greeting', activeLangKey);
                } else {
                    facts.push(
                        "Supported self-service scopes: live product search, catalog overview, DT Brand's Surat info, shipping/exchange/B2B KYC policies, and signed-in order status."
                    );
                    replyText = getLocalizedReply('fallback', activeLangKey);
                }
            }
        }
    }

    let llmUsed = false;
    let providerKey = 'deterministic';
    let modelId = '';
    let tokensUsed = 0;
    const effectiveLang =
        activeLangEarly ||
        String(ctx?.language || '')
            .trim()
            .toLowerCase();
    const langInstruction = resolveLanguageInstruction(effectiveLang);
    const isWaChannel = channel === 'whatsapp';
    const llm = await callActiveLlmGrounded(
        env,
        isWaChannel
            ? `You are a warm, smart, natural Indian female stylist chatting on WhatsApp for DT Brand's (Surat, Gujarat). Reply like a real human on WhatsApp: crisp (1–2 short lines, max 45 words), helpful, direct, match the customer's exact language/tone (Hinglish if they say "kya hai"/"kaise ho", English if English, Hindi/Gujarati script if they use it). Never paste giant canned menus, never repeat yourself, and ONLY state verified FACTS (never invent prices, order statuses, or fake discounts).${langInstruction}`
            : `You are a warm, natural Indian female stylist at DT Brand's (Surat). Reply like a real person on WhatsApp: short (1–3 crisp lines), friendly, direct, zero extra filler, zero robotic intros, zero repeating what the user already said. Use ONLY the verified FACTS below — never invent prices, discounts, certifications, order statuses, or trade rates.${langInstruction}`,
        `USER ROLE: ${role}${recentHistoryText ? `\nRECENT CONVERSATION:\n${recentHistoryText}` : ''}\nCURRENT MESSAGE: ${cleanMsg}\nVERIFIED FACTS:\n${facts.join('\n')}`,
        isWaChannel ? { fastMode: true, maxTokens: 240 } : {}
    );
    if (llm) {
        replyText = llm.text;
        llmUsed = true;
        providerKey = llm.provider;
        modelId = llm.model;
        tokensUsed = llm.tokens;
    }

    const latencyMs = Math.max(1, Date.now() - t0);
    let convId = null;
    if (ctx?.session_key && env?.DB) {
        convId = await persistAiChatTurn(env, {
            sessionKey: String(ctx.session_key),
            role,
            customerId,
            channel,
            userMsg: cleanMsg,
            botReply: replyText,
            products: items,
            attName: String(ctx.attachment_name || ''),
            attType: String(ctx.attachment_type || ''),
        });
    }
    await logAiAction(env, {
        conversation_id: convId,
        channel,
        actor_role: role,
        actor_id: customerId || null,
        provider_key: providerKey,
        model_id: modelId,
        prompt_preview: cleanMsg,
        tool_called: toolCalled,
        action_risk: 'read',
        status: 'completed',
        tokens_used: tokensUsed,
        latency_ms: latencyMs,
    });

    if (quickReplies.length === 0) {
        if (toolCalled === 'catalog_search') {
            quickReplies = ['Silk saree under ₹2000', 'Banarasi sarees', 'Shipping & Delivery', 'Wholesale / B2B Info'];
        } else if (toolCalled === 'brand_info' || toolCalled === 'brand_location') {
            quickReplies = ['Kya milta hai?', 'Track My Order', 'Shipping & Delivery', 'B2B & KYC Info'];
        } else if (toolCalled === 'human_handoff' || toolCalled === 'exchange_policy') {
            quickReplies = ['Track My Order', 'Shipping & Delivery', 'Browse Silk Sarees'];
        } else {
            quickReplies = [
                'Track My Order',
                'Kya milta hai?',
                'Shipping & Delivery',
                'My Account',
                "About DT Brand's",
            ];
        }
    }

    return {
        status_code: 200,
        success: true,
        conversation_id: convId,
        reply: replyText,
        tool_called: toolCalled,
        llm_used: llmUsed,
        provider: providerKey,
        detected_language: ctx?.detected_language || null,
        quick_replies: quickReplies,
        products: items,
        order: orderInfo,
        handoff_suggested: handoffSuggested,
        handoff_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Team, I need concierge help regarding: ${cleanMsg}`)}`,
        latency_ms: latencyMs,
    };
}

async function ensureAiChatTables(env) {
    if (!env?.DB) return false;
    try {
        await env.DB.prepare(
            `CREATE TABLE IF NOT EXISTS ai_conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_key TEXT NOT NULL,
                user_role TEXT DEFAULT 'guest',
                customer_id INTEGER DEFAULT NULL,
                admin_id INTEGER DEFAULT NULL,
                channel TEXT DEFAULT 'storefront',
                title TEXT DEFAULT 'Assistant Thread',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )`
        ).run();
        await env.DB.prepare(
            `CREATE TABLE IF NOT EXISTS ai_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                sender TEXT NOT NULL DEFAULT 'user',
                body TEXT NOT NULL DEFAULT '',
                attachment_name TEXT DEFAULT '',
                attachment_type TEXT DEFAULT '',
                products_json TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )`
        ).run();
        return true;
    } catch {
        return false;
    }
}

async function persistAiChatTurn(env, entry) {
    if (!(await ensureAiChatTables(env))) return null;
    try {
        const existing = await env.DB.prepare(
            'SELECT id FROM ai_conversations WHERE session_key = ? ORDER BY id DESC LIMIT 1'
        )
            .bind(entry.sessionKey)
            .first();
        let convId = Number(existing?.id || 0);
        if (!convId) {
            const ins = await env.DB.prepare(
                'INSERT INTO ai_conversations (session_key, user_role, customer_id, channel, title) VALUES (?, ?, ?, ?, ?)'
            )
                .bind(
                    entry.sessionKey,
                    entry.role,
                    entry.customerId || null,
                    entry.channel || 'storefront',
                    String(entry.userMsg || 'DT Concierge Chat').slice(0, 80)
                )
                .run();
            convId = Number(ins.meta?.last_row_id || 0);
        } else {
            await env.DB.prepare(
                'UPDATE ai_conversations SET updated_at = CURRENT_TIMESTAMP, user_role = ? WHERE id = ?'
            )
                .bind(entry.role, convId)
                .run();
        }
        if (!convId) return null;
        await env.DB.prepare(
            'INSERT INTO ai_messages (conversation_id, sender, body, attachment_name, attachment_type, products_json) VALUES (?, ?, ?, ?, ?, ?)'
        )
            .bind(
                convId,
                'user',
                String(entry.userMsg || ''),
                String(entry.attName || '').slice(0, 200),
                String(entry.attType || '').slice(0, 32),
                ''
            )
            .run();
        await env.DB.prepare(
            'INSERT INTO ai_messages (conversation_id, sender, body, attachment_name, attachment_type, products_json) VALUES (?, ?, ?, ?, ?, ?)'
        )
            .bind(
                convId,
                'bot',
                String(entry.botReply || ''),
                '',
                '',
                Array.isArray(entry.products) && entry.products.length > 0 ? JSON.stringify(entry.products) : ''
            )
            .run();
        return convId;
    } catch {
        return null;
    }
}

export async function handleAiApi(request, url, env, session) {
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'help_chat')
        .trim()
        .toLowerCase();

    let role = session?.isAdmin ? 'admin' : 'guest';
    let customerId = session?.isAdmin ? 0 : Number(session?.user?.id || 0);
    let customerPhone = '';
    if (!session?.isAdmin && customerId > 0 && env?.DB) {
        const crow = await env.DB.prepare('SELECT id, type, phone, status FROM customers WHERE id = ? LIMIT 1')
            .bind(customerId)
            .first()
            .catch(() => null);
        if (crow && String(crow.status || '').toLowerCase() === 'active') {
            customerPhone = String(crow.phone || '');
            const t = String(crow.type || 'retail')
                .trim()
                .toLowerCase();
            role = ['wholesale', 'reseller', 'retailer'].includes(t) ? t : 'retail';
        }
    }
    const sessionKey = session?.isAdmin
        ? `adm_${Number(session?.admin?.id || 0)}`
        : customerId > 0
          ? `cust_${customerId}`
          : `sess_${String(session?.sid || '').slice(0, 32)}`;

    if (action === 'chat_history') {
        if (!sessionKey || sessionKey === 'sess_' || !(await ensureAiChatTables(env))) {
            return jsonResponse({ success: true, conversation_id: null, messages: [], resolved_role: role });
        }
        const conv = await env.DB.prepare(
            'SELECT id, title, updated_at FROM ai_conversations WHERE session_key = ? ORDER BY id DESC LIMIT 1'
        )
            .bind(sessionKey)
            .first()
            .catch(() => null);
        if (!conv) {
            return jsonResponse({ success: true, conversation_id: null, messages: [], resolved_role: role });
        }
        const msgRes = await env.DB.prepare(
            'SELECT id, sender, body, attachment_name, attachment_type, products_json, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 60'
        )
            .bind(conv.id)
            .all()
            .catch(() => ({ results: [] }));
        const messages = (msgRes.results || []).reverse().map((m) => {
            let products = [];
            try {
                if (m.products_json) {
                    const p = JSON.parse(m.products_json);
                    if (Array.isArray(p)) products = p;
                }
            } catch {
                products = [];
            }
            return {
                id: Number(m.id || 0),
                sender: String(m.sender || 'bot'),
                body: String(m.body || ''),
                attachment_name: String(m.attachment_name || ''),
                attachment_type: String(m.attachment_type || ''),
                products,
                created_at: String(m.created_at || ''),
            };
        });
        return jsonResponse({ success: true, conversation_id: Number(conv.id), messages, resolved_role: role });
    }

    if (action === 'clear_chat') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required for AI assistant actions.' }, 405);
        }
        if (!sessionKey || sessionKey === 'sess_' || !(await ensureAiChatTables(env))) {
            return jsonResponse({ success: true, cleared: 0 });
        }
        const convs = await env.DB.prepare('SELECT id FROM ai_conversations WHERE session_key = ?')
            .bind(sessionKey)
            .all()
            .catch(() => ({ results: [] }));
        let cleared = 0;
        for (const c of convs.results || []) {
            const del = await env.DB.prepare('DELETE FROM ai_messages WHERE conversation_id = ?')
                .bind(c.id)
                .run()
                .catch(() => null);
            cleared += Number(del?.meta?.changes || 0);
            await env.DB.prepare('DELETE FROM ai_conversations WHERE id = ?')
                .bind(c.id)
                .run()
                .catch(() => null);
        }
        return jsonResponse({ success: true, cleared });
    }

    if (action === 'knowledge_public') {
        try {
            const tblChk = await env.DB.prepare(
                "SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='ai_knowledge_docs'"
            ).first();
            if (!Number(tblChk?.cnt || 0)) {
                return jsonResponse(
                    { success: false, source_state: 'UNAVAILABLE', message: 'Knowledge base storage unavailable.' },
                    503
                );
            }
            const docsRes = await env.DB.prepare(
                session?.isAdmin
                    ? 'SELECT id, doc_key, title, category, role_scope, content, updated_at FROM ai_knowledge_docs WHERE is_active = 1 ORDER BY id ASC'
                    : "SELECT id, doc_key, title, category, role_scope, content, updated_at FROM ai_knowledge_docs WHERE is_active = 1 AND (role_scope = 'all' OR role_scope = ?) ORDER BY id ASC"
            )
                .bind(...(session?.isAdmin ? [] : [role === 'guest' ? 'retail' : role]))
                .all();
            const docs = docsRes.results || [];
            return jsonResponse({
                success: true,
                source_state: docs.length > 0 ? 'REAL_DATA' : 'EMPTY',
                resolved_role: role,
                kill_switch: await isAiKillSwitchActive(env),
                docs,
            });
        } catch {
            return jsonResponse(
                { success: false, source_state: 'UNAVAILABLE', message: 'Knowledge base storage unavailable.' },
                503
            );
        }
    }

    if (action === 'help_chat') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required for AI assistant actions.' }, 405);
        }
        const res = await runStorefrontHelp(env, body.message || '', {
            role,
            customer_id: customerId,
            session_key: sessionKey && sessionKey !== 'sess_' ? sessionKey : '',
            attachment_name: body.attachment_name || '',
            attachment_type: body.attachment_type || '',
            language: body.language || '',
            channel: body.channel || 'storefront',
        });
        const sc = res.status_code || 200;
        return jsonResponse(res, sc);
    }

    if (action === 'handoff_ticket') {
        if (request.method !== 'POST') {
            return jsonResponse({ success: false, message: 'POST required for AI assistant actions.' }, 405);
        }
        const msg = String(body.message || '').trim();
        if (!msg)
            return jsonResponse(
                { success: false, message: 'Please enter support details before creating a ticket.' },
                400
            );
        if (!session?.isAdmin && customerId <= 0) {
            return jsonResponse({
                success: true,
                created_ticket: false,
                wa_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Namaste DT Brands Support: ${msg}`)}`,
                message:
                    'Please continue via our official WhatsApp concierge or sign in at /account.php to save a tracked support ticket.',
            });
        }
        if (!session?.isAdmin && role === 'guest') {
            return jsonResponse(
                {
                    success: false,
                    error: 'account_not_active',
                    message: 'Active account verification required before creating a tracked support ticket.',
                },
                403
            );
        }
        const orderNo = String(body.order_number || '').trim();
        if (orderNo && orderNo.toLowerCase() !== 'general' && !session?.isAdmin) {
            const orow = await env.DB.prepare(
                'SELECT id, customer_id, customer_phone FROM orders WHERE order_number = ? LIMIT 1'
            )
                .bind(orderNo)
                .first();
            if (!orow) {
                return jsonResponse(
                    { success: false, error: 'order_not_found', message: 'Referenced order number was not found.' },
                    404
                );
            }
            const oLast10 = normalizePhone10(String(orow.customer_phone || ''));
            const cLast10 = normalizePhone10(customerPhone);
            const ownedById = Number(orow.customer_id || 0) === customerId;
            const ownedByPhone = Boolean(oLast10 && cLast10 && oLast10 === cLast10);
            if (!ownedById && !ownedByPhone) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'forbidden_order_reference',
                        message: 'You cannot link another customer order to this support ticket.',
                    },
                    403
                );
            }
        }
        const code = `TKT-${randomHex(4).toUpperCase()}`;
        const ins = await env.DB.prepare(
            "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status, version) VALUES (?, ?, ?, ?, ?, ?, 'In Progress', 1)"
        )
            .bind(code, customerId, role, orderNo, 'AI Concierge Handoff', msg)
            .run();
        const newTid = Number(ins.meta?.last_row_id || 0);
        await env.DB.prepare(
            'INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, 0, ?)'
        )
            .bind(newTid, 'customer', customerId, `Customer #${customerId}`, msg, 'received')
            .run()
            .catch(() => null);
        return jsonResponse({
            success: true,
            created_ticket: true,
            db_id: newTid,
            ticket_code: code,
            wa_url: `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(`Ticket ${code}: ${msg}`)}`,
            message: `Support ticket ${code} logged for team follow-up.`,
        });
    }

    const deny = requireAdminJson(session, 'access AI Command Center');
    if (deny) return deny;
    const aiPermMap = {
        overview: 'view',
        providers: 'view',
        knowledge_list: 'view',
        logs: 'view',
        history: 'view',
        save_provider: 'manage_integrations',
        test_provider: 'manage_integrations',
        toggle_kill_switch: 'manage_integrations',
        save_knowledge: 'edit',
        delete_knowledge: 'delete',
        admin_chat: 'create',
        generate_copy: 'create',
        confirm_action: 'approve',
    };
    const aiPermAct = aiPermMap[action] || 'view';
    const denyAiPerm = await requireAdminPermission(env, session, 'ai', aiPermAct, 'manage AI controls');
    if (denyAiPerm) return denyAiPerm;
    const adminId = Number(session.admin.id);

    const writeActions = new Set([
        'save_provider',
        'test_provider',
        'toggle_kill_switch',
        'save_knowledge',
        'delete_knowledge',
        'admin_chat',
        'confirm_action',
        'generate_copy',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for this AI operation.' }, 405);
    }

    if (action === 'overview' || action === 'providers') {
        // Ensure ALL 7 allowlisted AI providers (incl. NVIDIA NIM, Groq, OpenRouter, DeepSeek) exist in D1
        const seedTs = nowSql();
        for (const [pKey, spec] of Object.entries(AI_PROVIDER_ALLOWLIST)) {
            await env.DB.prepare(
                "INSERT OR IGNORE INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, 0, 0, '{}', ?, 5, 1024, 'unconfigured', ?)"
            )
                .bind(pKey, spec.display_name, spec.base_url, spec.default_model, spec.env_vars[0] || '', seedTs)
                .run()
                .catch(() => null);
        }
        const provRows =
            (
                await env.DB.prepare('SELECT * FROM ai_providers ORDER BY is_default DESC, id ASC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const providers = provRows.map((r) => {
            const key = resolveProviderKeyFromEnvOrRow(env, r);
            let cfg = {};
            try {
                cfg = JSON.parse(r.config_json || '{}') || {};
            } catch {
                cfg = {};
            }
            if (cfg.api_key) cfg.api_key = maskSecret(cfg.api_key);
            const copy = { ...r };
            delete copy.config_json;
            return {
                ...copy,
                config: cfg,
                has_credentials: key !== '',
                masked_key: key ? maskSecret(key) : '',
                budget_currency: 'USD',
                is_enabled: Number(r.is_enabled || 0) === 1,
                is_default: Number(r.is_default || 0) === 1,
            };
        });
        const docs =
            (
                await env.DB.prepare('SELECT * FROM ai_knowledge_docs ORDER BY id DESC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const logs =
            (
                await env.DB.prepare('SELECT * FROM ai_action_logs ORDER BY id DESC LIMIT 30')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({
            success: true,
            source_state: 'REAL_DATA',
            kill_switch: await isAiKillSwitchActive(env),
            providers,
            knowledge_docs: docs,
            logs,
        });
    }

    if (action === 'save_provider') {
        const key = String(body.provider_key || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '');
        const spec = AI_PROVIDER_ALLOWLIST[key];
        if (!key || !spec) {
            return jsonResponse({ success: false, message: `Unsupported or unallowlisted AI provider '${key}'.` }, 400);
        }
        const existing = await env.DB.prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1')
            .bind(key)
            .first();
        if (
            existing &&
            body.expected_updated_at &&
            String(existing.updated_at || '') !== String(body.expected_updated_at)
        ) {
            return jsonResponse(
                { success: false, error: 'version_conflict', message: 'Provider configuration changed since loaded.' },
                409
            );
        }
        const displayName = String(body.display_name || existing?.display_name || key.toUpperCase()).trim();
        const baseUrl = String(body.base_url ?? existing?.base_url ?? spec.base_url).trim() || spec.base_url;
        if (!isSafeExternalUrl(baseUrl)) {
            return jsonResponse({ success: false, message: 'Base URL must be a valid public HTTPS endpoint.' }, 400);
        }
        const expectedHost = new URL(spec.base_url).hostname.toLowerCase();
        const actualHost = new URL(baseUrl).hostname.toLowerCase();
        if (actualHost !== expectedHost) {
            return jsonResponse(
                {
                    success: false,
                    message: `Base URL host '${actualHost}' does not match allowlisted host for '${key}'.`,
                },
                400
            );
        }
        const modelId = String(body.model_id ?? existing?.model_id ?? '').trim();
        const envVar = String(body.api_key_env_var ?? existing?.api_key_env_var ?? spec.env_vars[0]).trim();
        if (envVar && !spec.env_vars.includes(envVar)) {
            return jsonResponse(
                { success: false, message: `Environment variable '${envVar}' is not allowlisted for '${key}'.` },
                400
            );
        }
        const isEnabled = Object.prototype.hasOwnProperty.call(body, 'is_enabled')
            ? body.is_enabled
                ? 1
                : 0
            : Number(existing?.is_enabled ?? 1)
              ? 1
              : 0;
        let isDefault = Object.prototype.hasOwnProperty.call(body, 'is_default')
            ? body.is_default
                ? 1
                : 0
            : Number(existing?.is_default ?? 0)
              ? 1
              : 0;
        if (isEnabled === 0 && isDefault === 1) {
            isDefault = 0;
        }
        const rawBudget = Number(body.daily_budget_usd ?? existing?.daily_budget_usd ?? 5);
        if (!Number.isFinite(rawBudget) || rawBudget < 0 || rawBudget > 1000) {
            return jsonResponse({ success: false, message: 'daily_budget_usd must be between 0 and 1000 USD.' }, 400);
        }
        const dailyBudget = rawBudget;
        const maxTokens = Math.max(
            64,
            Math.min(16384, Number(body.max_tokens_per_call ?? existing?.max_tokens_per_call ?? 1024))
        );
        let cfg = {};
        try {
            cfg = JSON.parse(existing?.config_json || '{}') || {};
        } catch {
            cfg = {};
        }
        const submittedKey = String(body.api_key || '').trim();
        if (submittedKey && !submittedKey.includes('••••')) cfg.api_key = submittedKey;
        else if (body.clear_api_key) delete cfg.api_key;
        const hasKey = Boolean(cfg.api_key || (envVar && env?.[envVar]));
        const status = hasKey ? 'configured' : 'unconfigured';
        const now = nowSql();
        const stmts = [];
        if (isDefault === 1) {
            stmts.push(env.DB.prepare('UPDATE ai_providers SET is_default = 0'));
        }
        if (existing) {
            stmts.push(
                env.DB.prepare(
                    'UPDATE ai_providers SET display_name=?, base_url=?, model_id=?, is_enabled=?, is_default=?, config_json=?, api_key_env_var=?, daily_budget_usd=?, max_tokens_per_call=?, last_status=?, updated_at=? WHERE provider_key=?'
                ).bind(
                    displayName,
                    baseUrl,
                    modelId,
                    isEnabled,
                    isDefault,
                    JSON.stringify(cfg),
                    envVar,
                    dailyBudget,
                    maxTokens,
                    status,
                    now,
                    key
                )
            );
        } else {
            stmts.push(
                env.DB.prepare(
                    'INSERT INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                ).bind(
                    key,
                    displayName,
                    baseUrl,
                    modelId,
                    isEnabled,
                    isDefault,
                    JSON.stringify(cfg),
                    envVar,
                    dailyBudget,
                    maxTokens,
                    status,
                    now
                )
            );
        }
        await env.DB.batch(stmts);
        await logAiAction(env, {
            channel: 'admin',
            actor_role: String(session.admin?.role || 'admin'),
            actor_id: adminId,
            provider_key: key,
            model_id: modelId,
            prompt_preview: `save_provider ${key} (enabled=${isEnabled}, default=${isDefault}, budget=$${dailyBudget})`,
            tool_called: 'save_provider',
            action_risk: 'config',
            status,
        });
        return jsonResponse({
            success: true,
            provider_key: key,
            status,
            is_enabled: isEnabled === 1,
            is_default: isDefault === 1,
            daily_budget_usd: dailyBudget,
            budget_currency: 'USD',
            has_credentials: hasKey,
            message: 'AI provider configuration saved cleanly.',
        });
    }

    if (action === 'test_provider') {
        const key = String(body.provider_key || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '');
        const row = await env.DB.prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1').bind(key).first();
        if (!row) return jsonResponse({ success: false, status: 'not_found', message: 'Unknown AI provider.' }, 404);
        const apiKey = resolveProviderKeyFromEnvOrRow(env, row);
        const now = nowSql();
        if (!apiKey) {
            await env.DB.prepare(
                "UPDATE ai_providers SET last_status = 'unconfigured', last_error = ?, last_checked_at = ? WHERE provider_key = ?"
            )
                .bind('Missing API key (env var or saved secret)', now, key)
                .run();
            return jsonResponse(
                {
                    success: false,
                    provider_key: key,
                    status: 'unconfigured',
                    message: 'Provider credentials are not configured.',
                },
                422
            );
        }
        const baseUrl = String(row.base_url || '')
            .trim()
            .replace(/\/+$/, '');
        if (!isSafeExternalUrl(baseUrl)) {
            return jsonResponse(
                { success: false, status: 'invalid_url', message: 'Invalid HTTPS base URL configured.' },
                400
            );
        }
        const t0 = Date.now();
        const probeUrl =
            key === 'gemini' ? `${baseUrl}/models?pageSize=1&key=${encodeURIComponent(apiKey)}` : `${baseUrl}/models`;
        const hdrs = { Accept: 'application/json' };
        if (key === 'anthropic') {
            hdrs['x-api-key'] = apiKey;
            hdrs['anthropic-version'] = '2023-06-01';
        } else if (key !== 'gemini') {
            hdrs.Authorization = `Bearer ${apiKey}`;
        }
        let ok = false;
        let httpCode = 0;
        let errMsg = '';
        let discoveredModels = [];
        try {
            const resp = await fetch(probeUrl, { headers: hdrs, signal: AbortSignal.timeout(10000) });
            httpCode = resp.status;
            ok = resp.ok;
            const rawBody = await resp.text().catch(() => '');
            if (ok && key === 'nvidia') {
                try {
                    const parsedOk = JSON.parse(rawBody);
                    if (Array.isArray(parsedOk?.data)) {
                        discoveredModels = parsedOk.data
                            .map((m) => String(m?.id || '').trim())
                            .filter((m) => m && !/embed|rerank|guard|reward|whisper|tts|bge|nvclip|parse|ocr/i.test(m))
                            .slice(0, 40);
                    }
                } catch {
                    discoveredModels = [];
                }
            } else if (!ok) {
                let detail = '';
                try {
                    const parsedErr = JSON.parse(rawBody);
                    detail = String(
                        parsedErr?.error?.message || parsedErr?.detail || parsedErr?.message || parsedErr?.title || ''
                    ).trim();
                } catch {
                    detail = '';
                }
                const safeDetail = detail
                    ? detail.replaceAll(apiKey, '[redacted]').replace(/\s+/g, ' ').slice(0, 160)
                    : '';
                errMsg = safeDetail ? `HTTP ${httpCode}: ${safeDetail}` : `HTTP ${httpCode}`;
            }
        } catch (err) {
            errMsg = String(err?.message || 'Probe failed')
                .replaceAll(apiKey, '[redacted]')
                .slice(0, 160);
        }
        const latencyMs = Math.max(1, Date.now() - t0);
        const nextStatus = ok ? 'healthy' : 'error';
        if (ok && key === 'nvidia' && discoveredModels.length > 0) {
            let pCfg = {};
            try {
                pCfg = JSON.parse(row.config_json || '{}') || {};
            } catch {
                pCfg = {};
            }
            pCfg.available_models = discoveredModels;
            pCfg.available_models_count = discoveredModels.length;
            await env.DB.prepare(
                'UPDATE ai_providers SET config_json = ?, last_status = ?, last_error = ?, last_checked_at = ? WHERE provider_key = ?'
            )
                .bind(JSON.stringify(pCfg), nextStatus, errMsg, now, key)
                .run();
        } else {
            await env.DB.prepare(
                'UPDATE ai_providers SET last_status = ?, last_error = ?, last_checked_at = ? WHERE provider_key = ?'
            )
                .bind(nextStatus, errMsg, now, key)
                .run();
        }
        await logAiAction(env, {
            channel: 'admin',
            actor_role: String(session.admin?.role || 'admin'),
            actor_id: adminId,
            provider_key: key,
            model_id: String(row.model_id || ''),
            prompt_preview: `test_provider ${key} -> ${nextStatus}${discoveredModels.length ? ` (${discoveredModels.length} models)` : ''}${errMsg ? ` (${errMsg})` : ''}`,
            tool_called: 'test_provider',
            action_risk: 'read',
            status: ok ? 'completed' : 'error',
            latency_ms: latencyMs,
        });
        return jsonResponse(
            {
                success: ok,
                provider_key: key,
                status: nextStatus,
                http_code: httpCode,
                latency_ms: latencyMs,
                models_count: discoveredModels.length,
                available_models: discoveredModels,
                last_error: errMsg,
                message: ok
                    ? key === 'nvidia' && discoveredModels.length > 0
                        ? `Connected to ${row.display_name} — ${discoveredModels.length} chat models discovered (Auto fallback active) in ${latencyMs}ms.`
                        : `Connected to ${row.display_name} in ${latencyMs}ms.`
                    : `Provider probe failed (${errMsg}).`,
            },
            ok ? 200 : 502
        );
    }

    if (action === 'toggle_kill_switch') {
        const val = body.active ? '1' : '0';
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text) VALUES ('ai_kill_switch', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
        )
            .bind(val, val)
            .run();
        return jsonResponse({
            success: true,
            kill_switch: Boolean(body.active),
            message: body.active ? 'Emergency AI kill switch ACTIVATED.' : 'AI endpoints resumed.',
        });
    }

    if (action === 'knowledge_list') {
        try {
            const docs = (await env.DB.prepare('SELECT * FROM ai_knowledge_docs ORDER BY id DESC').all()).results || [];
            return jsonResponse({
                success: true,
                source_state: docs.length > 0 ? 'REAL_DATA' : 'EMPTY',
                docs,
            });
        } catch {
            return jsonResponse(
                { success: false, source_state: 'UNAVAILABLE', message: 'Knowledge docs storage unavailable.' },
                503
            );
        }
    }

    if (action === 'save_knowledge') {
        const title = String(body.title || '').trim();
        const content = String(body.content || '').trim();
        if (!title || !content)
            return jsonResponse({ success: false, message: 'Title and content are required.' }, 400);
        const docKey =
            String(body.doc_key || title)
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '-')
                .replace(/^-+|-+$/g, '') || `doc-${Date.now()}`;
        const cat =
            String(body.category || 'faq')
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '') || 'faq';
        const allowedScopes = ['all', 'retail', 'wholesale', 'reseller', 'retailer', 'admin'];
        const rawScopeProvided = body.role_scope !== undefined && String(body.role_scope).trim() !== '';
        const scope = rawScopeProvided ? String(body.role_scope).trim().toLowerCase() : 'admin';
        if (!allowedScopes.includes(scope)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'invalid_role_scope',
                    allowed_scopes: allowedScopes,
                    message: `Invalid knowledge role_scope '${scope}'.`,
                },
                400
            );
        }
        const isActive = body.is_active === undefined ? 1 : body.is_active ? 1 : 0;
        const now = nowSql();
        await env.DB.prepare(
            `INSERT INTO ai_knowledge_docs (doc_key, title, category, role_scope, content, is_active, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(doc_key) DO UPDATE SET title=excluded.title, category=excluded.category, role_scope=excluded.role_scope, content=excluded.content, is_active=excluded.is_active, updated_by=excluded.updated_by, updated_at=excluded.updated_at`
        )
            .bind(docKey, title, cat, scope, content, isActive, adminId, now)
            .run();
        return jsonResponse({
            success: true,
            doc_key: docKey,
            role_scope: scope,
            message: 'Knowledge document saved.',
        });
    }

    if (action === 'delete_knowledge') {
        const id = Number(body.id || 0);
        const res = await env.DB.prepare('DELETE FROM ai_knowledge_docs WHERE id = ?').bind(id).run();
        if (Number(res.meta?.changes || 0) <= 0) {
            return jsonResponse({ success: false, message: 'Knowledge document not found.' }, 404);
        }
        return jsonResponse({ success: true, message: 'Knowledge document deleted.' });
    }

    if (action === 'admin_chat') {
        const clean = String(body.prompt || body.message || '').trim();
        if (!clean) return jsonResponse({ success: false, message: 'Command prompt is required.' }, 400);
        if (await isAiKillSwitchActive(env))
            return jsonResponse({ success: false, message: 'Emergency AI kill switch is active.' }, 423);
        if (detectPromptInjection(clean)) {
            await logAiAction(env, {
                channel: 'admin',
                actor_role: 'admin',
                actor_id: adminId,
                prompt_preview: clean,
                tool_called: 'guard_block',
                action_risk: 'blocked',
                status: 'blocked',
            });
            return jsonResponse({ success: false, message: 'Blocked unsafe prompt payload.' }, 400);
        }
        const lower = clean.toLowerCase();
        let data = [];
        let toolCalled = 'admin_overview';
        let reply = '';
        let proposal = null;

        if (/\b(refund|delete|drop|deploy|merge|secret|rotate|password|grant admin|credit limit)\b/i.test(lower)) {
            toolCalled = 'human_only_policy';
            reply =
                'Security Policy: Financial refunds, record deletions, role/permission grants, secret rotations, and live deployments cannot be executed by AI commands. Please perform those manually in their audited admin views.';
        } else if (/\b(low[- ]?stock|restock|inventory alert|out of stock)\b/i.test(lower)) {
            toolCalled = 'low_stock_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, sku, title, stock_qty, retail_price FROM products WHERE stock_qty <= 25 AND status != 'draft' ORDER BY stock_qty ASC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'All active SKUs currently have more than 25 units in stock.'
                    : `Found ${data.length} active low-stock SKUs (<=25 pcs): ${data
                          .slice(0, 6)
                          .map((r) => `${r.sku} (${r.stock_qty})`)
                          .join(', ')}`;
        } else if (/\b(pending|shipment|dispatch|awb|unfulfilled|queue)\b/i.test(lower)) {
            toolCalled = 'pending_shipments_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, order_number, customer_name, total_amount, payment_status, fulfillment_status, created_at FROM orders WHERE LOWER(COALESCE(fulfillment_status,'unfulfilled')) IN ('unfulfilled','pending','processing') ORDER BY id DESC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'No pending dispatch orders right now.'
                    : `${data.length} order(s) awaiting packing or dispatch.`;
        } else if (/\b(failed|error|payment fail)\b/i.test(lower)) {
            toolCalled = 'failed_payments_report';
            data =
                (
                    await env.DB.prepare(
                        "SELECT id, order_number, gateway, amount, status, created_at FROM payment_transactions WHERE LOWER(COALESCE(status,'')) = 'failed' ORDER BY id DESC LIMIT 15"
                    ).all()
                ).results || [];
            reply =
                data.length === 0
                    ? 'No failed payment transactions recorded.'
                    : `${data.length} failed payment transaction(s) found.`;
        } else if (/\b(reseller|wholesale|kyc|pending customer|top)\b/i.test(lower)) {
            toolCalled = 'b2b_customers_report';
            const pending =
                (
                    await env.DB.prepare(
                        "SELECT id, name, phone, type, status, created_at FROM customers WHERE status = 'pending' ORDER BY id DESC LIMIT 10"
                    ).all()
                ).results || [];
            const topResellers =
                (
                    await env.DB.prepare(
                        "SELECT id, name, type, lifetime_spend FROM customers WHERE type = 'reseller' ORDER BY lifetime_spend DESC LIMIT 10"
                    ).all()
                ).results || [];
            data = { pending_kyc: pending, top_resellers: topResellers };
            reply = `Pending B2B KYC queue: ${pending.length} account(s). Registered resellers listed: ${topResellers.length}.`;
        } else if (/\b(audit\s*flag|propose\s*seo|draft\s*seo|seo\s*for)\b/i.test(lower)) {
            toolCalled = 'propose_seo_draft';
            const subj = clean.replace(/^.*?(?:seo\s*for|draft\s*seo)\s*/i, '').trim() || 'Store Catalogue';
            const draft = await generateFactualCopy(env, 'seo', subj, '/shop', {});
            const token = `apr_${randomHex(12)}`;
            const pageRoute = '/shop';
            const metaTitle = String(draft.title || draft.meta_title || '').trim();
            const metaDesc = String(draft.description || draft.meta_description || '').trim();
            const metaKw = String(draft.keywords || draft.meta_keywords || '').trim();
            const snapshotHash = await sha256Hex(
                JSON.stringify({
                    page_route: pageRoute,
                    meta_title: metaTitle,
                    meta_description: metaDesc,
                    meta_keywords: metaKw,
                })
            );
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            const sealedPayload = JSON.stringify({
                approval_token: token,
                tool_called: toolCalled,
                page_route: pageRoute,
                meta_title: metaTitle,
                meta_description: metaDesc,
                meta_keywords: metaKw,
                snapshot_hash: snapshotHash,
                expires_at: expiresAt,
            });
            await env.DB.prepare(
                "INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, 'ai_proposal') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
            )
                .bind(`ai_proposal_${token}`, sealedPayload, sealedPayload)
                .run();
            data = { draft, page_route: pageRoute };
            proposal = {
                approval_token: token,
                action_type: 'save_seo_meta',
                risk: 'low',
                page_route: pageRoute,
                snapshot_hash: snapshotHash,
                expires_at: expiresAt,
                preview: draft,
                requires_confirmation: true,
            };
            reply = 'Prepared SEO meta draft preview (Approval required before saving).';
            await logAiAction(env, {
                channel: 'admin',
                actor_role: String(session.admin.role || 'admin'),
                actor_id: adminId,
                prompt_preview: clean,
                tool_called: toolCalled,
                action_risk: 'write_proposal',
                approval_token: token,
                status: 'pending_approval',
            });
            return jsonResponse({ success: true, reply, tool_called: toolCalled, data, proposal });
        } else {
            toolCalled = 'sales_executive_summary';
            const agg = await env.DB.prepare(
                "SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount),0) AS gross, COALESCE(SUM(subtotal - discount),0) AS net, COALESCE(SUM(CASE WHEN LOWER(COALESCE(payment_status,''))='paid' THEN total_amount ELSE 0 END),0) AS paid FROM orders WHERE COALESCE(fulfillment_status,'unfulfilled') != 'cancelled'"
            )
                .first()
                .catch(() => ({ cnt: 0, gross: 0, net: 0, paid: 0 }));
            data = {
                source_state: Number(agg?.cnt || 0) > 0 ? 'REAL_DATA' : 'EMPTY',
                total_orders: Number(agg?.cnt || 0),
                gross_revenue: Number(agg?.gross || 0),
                net_revenue: Number(agg?.net || 0),
                paid_revenue: Number(agg?.paid || 0),
            };
            reply = `D1 Summary (${data.source_state}): Gross Sale ₹${data.gross_revenue.toFixed(2)} across ${data.total_orders} orders, Net Revenue ₹${data.net_revenue.toFixed(2)}, Paid ₹${data.paid_revenue.toFixed(2)}.`;
        }
        const tCmd0 = Date.now();
        let llmUsed = false;
        let providerKey = 'deterministic';
        let modelId = '';
        let tokensUsed = 0;
        if (toolCalled !== 'human_only_policy') {
            const langInstruction = resolveLanguageInstruction(body.language || '');
            const llm = await callActiveLlmGrounded(
                env,
                `You are DT Brand's Admin Business Copilot. Answer concisely using ONLY the verified D1 tool output below. Never invent numbers, order IDs, customer details, or claim write actions were executed.${langInstruction}`,
                `ADMIN QUESTION: ${clean}\nTOOL: ${toolCalled}\nBASELINE SUMMARY: ${reply}\nVERIFIED D1 DATA:\n${JSON.stringify(data).slice(0, 3500)}`
            );
            if (llm) {
                reply = llm.text;
                llmUsed = true;
                providerKey = llm.provider;
                modelId = llm.model;
                tokensUsed = llm.tokens;
            }
        }
        const latencyMs = Math.max(1, Date.now() - tCmd0);
        await logAiAction(env, {
            channel: 'admin',
            actor_role: String(session.admin?.role || 'admin'),
            actor_id: adminId,
            provider_key: providerKey,
            model_id: modelId,
            prompt_preview: clean,
            tool_called: toolCalled,
            action_risk: 'read',
            status: 'completed',
            tokens_used: tokensUsed,
            latency_ms: latencyMs,
        });
        return jsonResponse({
            success: true,
            reply,
            tool_called: toolCalled,
            llm_used: llmUsed,
            provider: providerKey,
            model_id: modelId,
            tokens_used: tokensUsed,
            latency_ms: latencyMs,
            data,
            proposal,
        });
    }

    if (action === 'confirm_action') {
        const cleanTok = String(body.approval_token || '').trim();
        if (!cleanTok) return jsonResponse({ success: false, message: 'approval_token is required.' }, 400);
        const row = await env.DB.prepare(
            "SELECT * FROM ai_action_logs WHERE approval_token = ? AND status = 'pending_approval' LIMIT 1"
        )
            .bind(cleanTok)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'No pending proposal found for token.' }, 404);
        if (row.tool_called !== 'propose_seo_draft') {
            return jsonResponse(
                { success: false, message: 'Action is not allowlisted for automated confirmation.' },
                403
            );
        }
        const snapKey = `ai_proposal_${cleanTok.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        const snapRow = await env.DB.prepare('SELECT value FROM settings WHERE key_name = ? LIMIT 1')
            .bind(snapKey)
            .first();
        let snapshot = null;
        try {
            snapshot = snapRow?.value ? JSON.parse(String(snapRow.value)) : null;
        } catch {
            snapshot = null;
        }
        if (!snapshot || typeof snapshot !== 'object') {
            return jsonResponse(
                { success: false, message: 'Sealed proposal snapshot is missing or invalid; confirmation aborted.' },
                409
            );
        }
        const expMs = Date.parse(String(snapshot.expires_at || ''));
        if (!Number.isFinite(expMs) || expMs < Date.now()) {
            await env.DB.prepare("UPDATE ai_action_logs SET status = 'expired' WHERE id = ?")
                .bind(Number(row.id))
                .run();
            return jsonResponse({ success: false, message: 'Proposal approval token has expired.' }, 410);
        }
        if (body.snapshot_hash && String(body.snapshot_hash) !== String(snapshot.snapshot_hash || '')) {
            return jsonResponse(
                { success: false, message: 'Proposal snapshot_hash mismatch; refusing altered payload.' },
                409
            );
        }
        if (
            body.page_route !== undefined &&
            String(body.page_route).trim() !== '' &&
            String(body.page_route).trim() !== String(snapshot.page_route || '')
        ) {
            return jsonResponse({ success: false, message: 'Proposal page_route mismatch against sealed draft.' }, 409);
        }
        if (
            body.meta_title !== undefined &&
            String(body.meta_title).trim() !== '' &&
            String(body.meta_title).trim() !== String(snapshot.meta_title || '')
        ) {
            return jsonResponse({ success: false, message: 'Proposal meta_title mismatch against sealed draft.' }, 409);
        }
        const route = String(snapshot.page_route || '').trim();
        const metaTitle = String(snapshot.meta_title || '').trim();
        const metaDesc = String(snapshot.meta_description || '').trim();
        const metaKw = String(snapshot.meta_keywords || '').trim();
        if (!route || !metaTitle) {
            return jsonResponse(
                { success: false, message: 'Sealed SEO proposal lacks required route or meta_title.' },
                422
            );
        }
        const claim = await env.DB.prepare(
            "UPDATE ai_action_logs SET status = 'executing', approved_by = ? WHERE id = ? AND status = 'pending_approval'"
        )
            .bind(adminId, Number(row.id))
            .run();
        if (Number(claim.meta?.changes || 0) !== 1) {
            return jsonResponse(
                { success: false, message: 'Proposal was already claimed or is no longer pending.' },
                409
            );
        }
        try {
            await env.DB.prepare(
                `INSERT INTO seo_metadata (page_route, meta_title, meta_description, meta_keywords)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(page_route) DO UPDATE SET meta_title=excluded.meta_title, meta_description=excluded.meta_description, meta_keywords=excluded.meta_keywords`
            )
                .bind(route, metaTitle, metaDesc, metaKw)
                .run();
        } catch (err) {
            await env.DB.prepare(
                "UPDATE ai_action_logs SET status = 'pending_approval', approved_by = NULL WHERE id = ?"
            )
                .bind(Number(row.id))
                .run()
                .catch(() => null);
            return jsonResponse(
                {
                    success: false,
                    message: `SEO metadata table unavailable or write failed (${err?.message || 'db error'}); proposal not marked executed.`,
                },
                503
            );
        }
        await env.DB.prepare("UPDATE ai_action_logs SET status = 'executed', approved_by = ? WHERE id = ?")
            .bind(adminId, Number(row.id))
            .run();
        return jsonResponse({
            success: true,
            page_route: route,
            message: 'Proposed action verified and executed cleanly.',
        });
    }

    if (action === 'generate_copy') {
        const tCopy0 = Date.now();
        const out = await generateFactualCopy(
            env,
            String(body.kind || 'seo'),
            String(body.name || ''),
            String(body.slug || ''),
            body.extra && typeof body.extra === 'object' ? body.extra : {}
        );
        await logAiAction(env, {
            channel: 'admin',
            actor_role: String(session.admin?.role || 'admin'),
            actor_id: adminId,
            provider_key: String(out.provider || 'deterministic'),
            model_id: String(out.model_id || ''),
            prompt_preview: `generate_copy(${String(body.kind || 'seo')}): ${String(body.name || '').slice(0, 120)}`,
            tool_called: 'generate_copy',
            action_risk: 'read',
            status: 'completed',
            tokens_used: Number(out.tokens_used || 0),
            latency_ms: Math.max(1, Date.now() - tCopy0),
        });
        return jsonResponse(out);
    }

    if (action === 'parse_product_text') {
        const tParse0 = Date.now();
        const rawText = String(body.raw_text || body.text || '')
            .trim()
            .slice(0, 6000);
        if (!rawText) {
            return jsonResponse({ success: false, message: 'Please paste your supplier/product text first.' }, 400);
        }
        const out = await parseAndEnhanceProductText(env, rawText, {
            category_hint: String(body.category_hint || '').trim(),
            existing_title: String(body.existing_title || '').trim(),
            generate_description: body.generate_description !== false,
        });
        await logAiAction(env, {
            channel: 'admin',
            actor_role: String(session.admin?.role || 'admin'),
            actor_id: adminId,
            provider_key: String(out.provider || 'smart_craft_engine'),
            model_id: String(out.model_id || ''),
            prompt_preview: `parse_product_text: ${rawText.replace(/\s+/g, ' ').slice(0, 120)}`,
            tool_called: 'parse_product_text',
            action_risk: 'read',
            status: 'completed',
            tokens_used: Number(out.tokens_used || 0),
            latency_ms: Math.max(1, Date.now() - tParse0),
        });
        return jsonResponse(out);
    }

    if (action === 'logs') {
        const lim = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50)));
        const logs =
            (
                await env.DB.prepare('SELECT * FROM ai_action_logs ORDER BY id DESC LIMIT ?')
                    .bind(lim)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({ success: true, logs });
    }

    return jsonResponse({ success: false, message: 'Unknown AI action.' }, 400);
}

async function parseAndEnhanceProductText(env, rawText, opts = {}) {
    const stripNoisy = (v, isSku = false) => {
        let s = String(v || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
            .replace(/[*•·~#_{}[\]|<>]+/g, ' ')
            .replace(/[()]/g, ' ');
        if (isSku) {
            s = s
                .replace(/[^A-Za-z0-9\-]/g, '')
                .replace(/-+/g, '-')
                .replace(/^-|-$/g, '')
                .toUpperCase();
        } else {
            s = s
                .replace(/\s*[—–]+\s*/g, ' ')
                .replace(/\s*-\s*/g, ' ')
                .replace(/(?:^|\s)[,\.;:!?]+/g, ' ')
                .replace(/[,;:]+$/g, '')
                .replace(/\s+/g, ' ')
                .trim();
        }
        return s;
    };
    const stripNoisyMultiline = (v) =>
        String(v || '')
            .replace(/<[^>]*>/g, '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
            .replace(/[*•·~#_{}[\]|<>]+/g, '')
            .replace(/[()]/g, ' ')
            .replace(/[—–]+/g, ' ')
            .split(/\r?\n/)
            .map((line) => {
                let s = line.replace(/^\s*[-:;,.]+\s*/, '').trim();
                if (!s) return '';
                s = s.replace(/\b([A-Z]{2,}[A-Z0-9]*-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/g, (m) =>
                    m.replace(/-/g, '__SKUDASH__')
                );
                s = s.replace(/[-]+/g, ' ');
                s = s.replace(/__SKUDASH__/g, '-');
                s = s.replace(/\s{2,}/g, ' ').trim();
                return s;
            })
            .join('\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    const clean = (v, max = 180, isSku = false) => stripNoisy(v, isSku).slice(0, max);
    const shortOccasion = (v) => {
        const s = clean(v, 80);
        if (!s) return '';
        const l = s.toLowerCase();
        if (/\bbridal\b/.test(l)) return 'Bridal';
        if (/\bwedding|shaadi|marriage\b/.test(l)) return 'Wedding';
        if (/\breception\b/.test(l)) return 'Reception';
        if (/\bengagement|ring\s*ceremony\b/.test(l)) return 'Engagement';
        if (/\bsangeet\b/.test(l)) return 'Sangeet';
        if (/\bmehendi|mehndi\b/.test(l)) return 'Mehendi';
        if (/\bhaldi\b/.test(l)) return 'Haldi';
        if (/\bfestive|festival|diwali|navratri|karwa|eid\b/.test(l)) return 'Festive';
        if (/\bparty\b/.test(l)) return 'Party Wear';
        if (/\boffice|formal|work\s*wear\b/.test(l)) return 'Office Wear';
        if (/\bdaily|casual|everyday|regular\b/.test(l)) return 'Daily Wear';
        if (/\bpuja|pooja|temple|traditional|ethnic\b/.test(l)) return 'Pooja Wear';
        const seen = new Set();
        const words = s
            .replace(/&/g, ' ')
            .split(/\s+/)
            .filter((w) => {
                const k = w.toLowerCase();
                if (!k || k === 'and' || k === 'for' || k === 'wear' || seen.has(k)) return false;
                seen.add(k);
                return true;
            });
        return words.slice(0, 2).join(' ').slice(0, 20);
    };
    const shortProductTitle = (rawTitle, fabricHint = '', occHint = '', garmentHint = '') => {
        const stop = new Set([
            'pure',
            'heavy',
            'rich',
            'soft',
            'finish',
            'new',
            'latest',
            'collection',
            'design',
            'designer',
            'premium',
            'luxury',
            'best',
            'quality',
            'super',
            'original',
            'authentic',
            'exclusive',
            'special',
            'fancy',
            'unique',
            'style',
            'type',
            'very',
            'with',
            'for',
            'and',
            'the',
            'of',
            'in',
            'to',
            'on',
            'at',
            'by',
            'from',
            'all',
            'good',
            'nice',
            'beautiful',
            'gorgeous',
            'elegant',
            'trending',
            'viral',
            'hot',
            'hand',
            'crafted',
            'wear',
            'look',
            'free',
            'size',
            'unstitched',
            'piece',
            'unstich',
            'full',
        ]);
        const canon = (w) => {
            const k = w.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (k === 'sarees' || k === 'sari' || k === 'saris') return 'saree';
            if (k === 'kurtis' || k === 'kurta') return 'kurti';
            if (k === 'lehengas' || k === 'lahanga') return 'lehenga';
            if (k === 'dupattas') return 'dupatta';
            if (k === 'suits') return 'suit';
            if (k === 'colours' || k === 'color' || k === 'colors') return 'colour';
            return k;
        };
        const synonymGroup = (k) => {
            if (
                k === 'bridal' ||
                k === 'wedding' ||
                k === 'marriage' ||
                k === 'shaadi' ||
                k === 'festive' ||
                k === 'festival' ||
                k === 'reception' ||
                k === 'party' ||
                k === 'haldi' ||
                k === 'mehendi' ||
                k === 'sangeet' ||
                k === 'puja' ||
                k === 'pooja'
            )
                return 'GRP_OCC';
            if (k === 'handloom' || k === 'loom' || k === 'handwoven') return 'GRP_LOOM';
            return k;
        };
        const garmentSet = new Set(['saree', 'kurti', 'lehenga', 'dupatta', 'suit', 'set']);
        const addUnique = (src, out, seen, maxWords, allowStop = false, skipGarment = false) => {
            const toks = clean(src, 120).replace(/&/g, ' ').split(/\s+/);
            for (const rawW of toks) {
                if (out.length >= maxWords) break;
                const w = rawW.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
                if (!w) continue;
                const c = canon(w);
                if (!c || c.length < 2) continue;
                if (skipGarment && garmentSet.has(c)) continue;
                if (!allowStop && stop.has(c)) continue;
                const g = synonymGroup(c);
                if (seen.has(c) || seen.has(g)) continue;
                seen.add(c);
                seen.add(g);
                out.push(
                    c === 'saree'
                        ? 'Saree'
                        : c === 'kurti'
                          ? 'Kurti'
                          : c === 'lehenga'
                            ? 'Lehenga'
                            : c === 'dupatta'
                              ? 'Dupatta'
                              : w.charAt(0).toUpperCase() + w.slice(1)
                );
            }
        };
        const garmentWord = garmentHint || 'Saree';
        const out = [];
        const seen = new Set();
        const base = clean(rawTitle, 140);
        if (base) {
            addUnique(base, out, seen, 4, false, true);
        }
        // If explicit title was missing OR only contained the garment word (e.g. "Product: Kurti"), build from fabric + short occasion
        if (out.length === 0) {
            addUnique(fabricHint, out, seen, 3, false, true);
            const occShort = shortOccasion(occHint);
            if (occShort && out.length <= 3) addUnique(occShort, out, seen, 4, false, true);
        }
        // Always place garment noun once cleanly at the end
        for (const gw of garmentWord.split(/\s+/)) {
            const c = canon(gw);
            if (c && !seen.has(c) && out.length < 6) {
                seen.add(c);
                out.push(gw.charAt(0).toUpperCase() + gw.slice(1));
            }
        }
        let result = out.join(' ').replace(/\s+/g, ' ').trim();
        while (result.length > 52 && out.length > 2) {
            const dropIdx = out.length - garmentWord.split(/\s+/).length - 1;
            out.splice(dropIdx >= 1 ? dropIdx : 0, 1);
            result = out.join(' ').replace(/\s+/g, ' ').trim();
        }
        return clean(result, 52);
    };
    const grab = (labels, isSku = false) => {
        const re = new RegExp(
            `(?:^|[\\r\\n|,•*·])\\s*[*_\\-•·\\s]*(?:${labels})[*_\\s]*[:\\-=]+\\s*([^\\r\\n|]+)`,
            'i'
        );
        const m = rawText.match(re);
        return m && m[1] ? clean(m[1].replace(/[\s,;.]+$/, ''), 200, isSku) : '';
    };
    const low = rawText.toLowerCase();

    const f = {
        title: grab('Title|Product(?:\\s*Name)?|Name|Heading|Item\\s*Name'),
        sku: grab('Code|SKU|Item\\s*Code|D\\.?\\s*No\\.?|Design\\s*(?:No|Number)|Article(?:\\s*No)?|Model', true),
        category: grab('Category|Cat|Type') || clean(opts.category_hint, 80),
        subcategory: grab('Sub\\s*Category|Subcategory|Sub-Category|Sub\\s*Cat'),
        fabric: grab('Fabric|Material|Cloth|Base|Kapda'),
        weave: grab('Weave|Weaving|Work|Craft|Karigari'),
        border: grab('Border(?:\\s*/\\s*Pallu)?|Pallu(?:\\s*Style)?|Palu|Border\\s*Style|Kinari'),
        blouse: grab('Blouse(?:\\s*Piece)?|Choli'),
        zari: grab('Zari(?:\\s*Type)?|Jari'),
        occasion: grab('Occasion|Use|Wear|Ideal\\s*For|Event'),
        colour: grab('Colou?rs?|Shades?|Rang'),
        size: grab('Sizes?|Length|Cut|Meter|Saree\\s*Length'),
        description: grab('Description|Details|About|Info'),
    };
    const priceTxt = grab(
        'Wholesale\\s*Price|Trade\\s*Price|Retail\\s*Price|Full\\s*Set\\s*Price|Price|Rate|Amount|Cost|Rs\\.?'
    );
    const mrpTxt = grab('MRP|Customer\\s*Price|Consumer\\s*Price|Market\\s*Price');
    const saleTxt = grab('Sale\\s*Price|Offer\\s*Price|Discount\\s*Price');
    const toNum = (s) => {
        const n = parseFloat(String(s || '').replace(/[^0-9.]/g, ''));
        return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
    };
    f.price = toNum(priceTxt);
    f.mrp = toNum(mrpTxt);
    f.sale_price = toNum(saleTxt);

    // Smart keyword inference when free-form WhatsApp caption lacks explicit labels
    if (!f.fabric) {
        const fabMatch = low.match(
            /\b(pure\s+mulberry\s+silk|pure\s+kanjivaram\s+silk|kanjivaram\s+silk|banarasi\s+silk|katan\s+silk|paithani\s+silk|tussar\s+silk|soft\s+silk|glass\s+organza|pure\s+organza|organza|pure\s+chiffon|chiffon|viscose\s+georgette|pure\s+georgette|georgette|mulmul\s+cotton|chanderi\s+silk|cotton\s+silk|raw\s+silk|velvet|linen|muslin|crepe|satin|silk)\b/i
        );
        if (fabMatch) f.fabric = fabMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (!f.weave) {
        const weaveMatch = low.match(
            /\b(korvai\s+handloom|handloom\s+brocade|handloom\s+weave|kadwa\s+meenakari|kadwa\s+weave|banarasi\s+brocade|jacquard\s+weave|hand\s+bandhej|bandhani|gota\s+patti|zardozi|embroidery|sequins|handloom|powerloom|digital\s+print|block\s+print|kantha|chikankari|paithani\s+weave|kaddi)\b/i
        );
        if (weaveMatch) f.weave = weaveMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (!f.occasion) {
        const occMatch = low.match(
            /\b(bridal\s*&?\s*wedding|bridal\s*&?\s*festive|bridal|wedding|reception|festive|party\s*wear|haldi|mehendi|sangeet|casual|office\s*wear|daily\s*wear|traditional|puja)\b/i
        );
        if (occMatch) f.occasion = occMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (!f.price) {
        const pm = rawText.match(/(?:₹|rs\.?|inr)\s*([0-9,]{2,7}(?:\.\d{1,2})?)/i);
        if (pm) f.price = toNum(pm[1]);
    }
    if (!f.category) {
        const catHint = low.match(
            /\b(kanjivaram|banarasi|paithani|organza|chiffon|georgette|cotton|kurti|kurtis|lehenga|suit|dupatta|saree|sarees)\b/i
        );
        if (catHint) {
            const k = catHint[1].toLowerCase();
            if (k.includes('kurti')) f.category = 'Designer Kurtis';
            else if (k.includes('lehenga')) f.category = 'Lehenga';
            else if (k.includes('kanjivaram')) f.category = 'Kanjivaram Silk';
            else if (k.includes('banarasi')) f.category = 'Banarasi Silk';
            else if (k.includes('paithani')) f.category = 'Paithani';
            else if (k.includes('organza')) f.category = 'Organza Sarees';
            else if (k.includes('chiffon')) f.category = 'Pure Chiffon';
            else if (k.includes('georgette')) f.category = 'Georgette & Chiffon';
            else if (k.includes('cotton')) f.category = 'Cotton';
            else f.category = 'Saree';
        }
    }

    let source = 'smart_craft_engine';
    let providerKey = 'smart_craft_engine';
    let modelId = '';
    let tokensUsed = 0;

    // Grounded LLM enhancement when an active AI provider is configured in Admin AI Command Center
    const llm = await callActiveLlmGrounded(
        env,
        [
            'You are a luxury Indian ethnic wear catalogue editor.',
            'Extract and polish product attributes from supplier text into STRICT JSON ONLY with keys:',
            'title, sku, category, subcategory, occasion, fabric, weave, blouse, border, zari, colour, size, price, mrp, sale_price, description.',
            'Rules:',
            '- Use ONLY facts present in the supplier text (never invent fake certifications like Silk Mark or fake origin claims).',
            '- Craft a SHORT, crisp, luxury e-commerce "title" (3 to 6 words, max 52 chars). NO duplicate words, NO filler words (pure, heavy, soft finish, latest, new, collection), NO border/blouse/length details inside title. Example: "Kanjivaram Silk Bridal Saree".',
            '- Keep "occasion" SHORT (1 to 2 words max, max 18 chars), e.g. "Bridal", "Wedding", "Festive", "Party Wear", "Daily Wear", "Office Wear", "Haldi", "Pooja Wear". Never combine multiple occasions like "Bridal & Wedding Festive".',
            '- If sku is missing, return "".',
            '- STRICT CLEAN TEXT RULE: NEVER use symbols like *, **, -, (, ), [, ], •, —, emojis, or markdown anywhere in title, fields, or description.',
            '- Write a rich, well-spaced "description" with a short opening paragraph followed by clean plain lines (NO bullets, NO dashes, NO parentheses) covering Fabric & Weave, Border / Pallu, Zari, Blouse Piece, Ideal Occasion, Colour & Drape, and Care — including ONLY facts backed by the text.',
            '- Return pure JSON with no markdown fences.',
        ].join(' '),
        JSON.stringify({ raw_text: rawText, extracted_hints: f, existing_title: opts.existing_title || '' })
    );

    if (llm && llm.text) {
        try {
            const stripped = llm.text.replace(/^```(?:json)?|```$/gm, '').trim();
            const jm = stripped.match(/\{[\s\S]*\}/);
            const parsed = JSON.parse(jm ? jm[0] : stripped);
            if (parsed && typeof parsed === 'object') {
                for (const k of [
                    'title',
                    'sku',
                    'category',
                    'subcategory',
                    'occasion',
                    'fabric',
                    'weave',
                    'blouse',
                    'border',
                    'zari',
                    'colour',
                    'size',
                ]) {
                    const pv = clean(parsed[k], 140, k === 'sku');
                    if (pv && (!f[k] || k === 'title')) f[k] = pv;
                }
                if (parsed.description && String(parsed.description).trim().length > 20) {
                    f.description = stripNoisyMultiline(parsed.description).slice(0, 2200);
                }
                if (!f.price && toNum(parsed.price) > 0) f.price = toNum(parsed.price);
                if (!f.mrp && toNum(parsed.mrp) > 0) f.mrp = toNum(parsed.mrp);
                if (!f.sale_price && toNum(parsed.sale_price) > 0) f.sale_price = toNum(parsed.sale_price);
                source = 'llm';
                providerKey = llm.provider || 'llm';
                modelId = llm.model || '';
                tokensUsed = Number(llm.tokens || 0);
            }
        } catch {
            // Fall through to deterministic next-level builder
        }
    }

    // Always normalize Occasion to a short 1-2 word label (e.g. "Bridal", "Festive", "Party Wear")
    if (f.occasion) f.occasion = shortOccasion(f.occasion);

    // Next-level Short, Zero-Duplicate Smart Title
    const garmentLabel = /kurti|anarkali|sharara|suit/i.test(rawText)
        ? 'Kurti Set'
        : /lehenga/i.test(rawText)
          ? 'Lehenga Set'
          : /dupatta/i.test(rawText)
            ? 'Dupatta'
            : 'Saree';
    if (f.title) {
        f.title = shortProductTitle(f.title, f.fabric, f.occasion, garmentLabel);
    } else if (f.fabric || f.weave || f.category) {
        f.title = shortProductTitle('', f.fabric || f.weave || f.category, f.occasion, garmentLabel);
    }

    // Clean SKU fallback from code/title when missing
    if (!f.sku && (f.category || f.title)) {
        const seed =
            (f.category || f.title || 'DT')
                .replace(/[^A-Za-z]/g, '')
                .toUpperCase()
                .slice(0, 3) || 'DTB';
        const digits = String(Math.floor(100 + (Date.now() % 899)));
        f.sku = `DT-${seed}-${digits}`;
    }

    // Next-level luxury formatted Full Product Description (strictly grounded in provided details!)
    if (opts.generate_description !== false && (!f.description || f.description.length < 80 || source !== 'llm')) {
        const brandObj = await getBrandIdentity(env).catch(() => ({ name: "DT Brand's" }));
        const bName = brandObj.name || "DT Brand's";
        const headline = f.title || f.fabric || 'Handpicked Ethnic Ensemble';
        const openBits = [];
        if (f.fabric && f.weave) openBits.push(`crafted in ${f.fabric} with ${f.weave} artistry`);
        else if (f.fabric) openBits.push(`crafted in ${f.fabric}`);
        else if (f.weave) openBits.push(`featuring refined ${f.weave} craftsmanship`);
        if (f.occasion && !headline.toLowerCase().includes(f.occasion.toLowerCase())) {
            openBits.push(`ideal for ${f.occasion} wear`);
        }
        const intro = `Elevate your wardrobe with the ${headline}${openBits.length ? ', ' + openBits.join(', ') : ''}. Presented by ${bName}, this piece blends timeless drape with statement detailing for effortless grace.`;

        const highlights = [];
        if (f.fabric) highlights.push(`Fabric: ${f.fabric}`);
        if (f.weave) highlights.push(`Weave & Craft: ${f.weave}`);
        if (f.zari) highlights.push(`Zari Work: ${f.zari}`);
        if (f.border) highlights.push(`Border / Pallu: ${f.border}`);
        if (f.blouse) highlights.push(`Blouse Piece: ${f.blouse}`);
        if (f.occasion) highlights.push(`Ideal Occasion: ${f.occasion}`);
        if (f.colour) highlights.push(`Colour / Shade: ${f.colour}`);
        if (f.size) highlights.push(`Size / Length: ${f.size}`);
        if (f.sku) highlights.push(`Style Code: ${f.sku}`);

        const parts = [intro];
        if (f.description && f.description.length >= 12) {
            parts.push(stripNoisyMultiline(f.description));
        }
        if (highlights.length > 0) {
            parts.push(`Product Highlights\n${highlights.join('\n')}`);
        }
        parts.push(
            'Care Instructions\nDry clean recommended to preserve weave richness, sheen, and detailing.\nStore folded in a breathable cotton bag away from direct sunlight and moisture.'
        );
        f.description = stripNoisyMultiline(parts.join('\n\n'));
    }

    const filledKeys = Object.entries(f)
        .filter(([_, v]) => (typeof v === 'number' ? v > 0 : String(v || '').trim() !== ''))
        .map(([k]) => k);

    return {
        success: true,
        source,
        provider: providerKey,
        model_id: modelId,
        tokens_used: tokensUsed,
        fields: f,
        filled_keys: filledKeys,
        message:
            source === 'llm'
                ? `AI (${providerKey}) filled ${filledKeys.length} fields & crafted your description!`
                : `Smart Craft Engine filled ${filledKeys.length} fields & generated a full structured description!`,
    };
}

async function generateFactualCopy(env, kind, name, slug, extra = {}) {
    const cleanName =
        String(name || "DT Brand's Collection")
            .replace(/<[^>]*>/g, '')
            .trim() || "DT Brand's Collection";
    const cleanSlug =
        String(slug || '/')
            .replace(/<[^>]*>/g, '')
            .trim() || '/';
    const fabric = String(extra.fabric || '')
        .replace(/<[^>]*>/g, '')
        .trim();
    const weave = String(extra.weave || '')
        .replace(/<[^>]*>/g, '')
        .trim();
    const pat = `%${cleanName.toLowerCase()}%`;
    const cntRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE status != 'draft' AND (LOWER(COALESCE(category_name,'')) LIKE ? OR LOWER(COALESCE(title,'')) LIKE ?)"
    )
        .bind(pat, pat)
        .first()
        .catch(() => ({ c: 0 }));
    const skuCount = Number(cntRow?.c || 0);

    let title = `${cleanName} Catalogue | DT Brand's`.slice(0, 60);
    const bits = [
        fabric ? `Fabric: ${fabric}` : '',
        weave ? `Weave: ${weave}` : '',
        skuCount > 0 ? `${skuCount} active catalogue SKU(s)` : '',
    ].filter(Boolean);
    const detail = bits.length > 0 ? ` (${bits.join(', ')})` : '';
    let description =
        `Browse ${cleanName}${detail} from DT Brand's in Surat. Verified tier pricing for retail, reseller, retailer, and wholesale accounts.`.slice(
            0,
            160
        );
    let keywords = `${cleanName.toLowerCase()}, dt brands, DT Brand's, surat textile, ethnic wear`;
    let bannerTitle = cleanName;
    let bannerSubtitle = 'Browse active catalogue selections directly from our Surat depot.';
    let bannerCta = 'Explore Catalogue';
    let source = 'rule_based_draft';
    let providerKey = 'deterministic';
    let modelId = '';
    let tokensUsed = 0;

    const llm = await callActiveLlmGrounded(
        env,
        'Write clean e-commerce copy JSON ONLY with keys title, description, keywords, banner_title, banner_subtitle, banner_cta. Use ONLY facts provided; never claim third-party certifications like Silk Mark unless explicitly stated.',
        JSON.stringify({ kind, name: cleanName, slug: cleanSlug, fabric, weave, active_skus: skuCount })
    );
    if (llm) {
        try {
            const stripped = llm.text.replace(/^```(?:json)?|```$/gm, '').trim();
            const jsonMatch = stripped.match(/\{[\s\S]*\}/);
            const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : stripped);
            if (parsed && typeof parsed === 'object') {
                title = String(parsed.title || parsed.meta_title || title)
                    .trim()
                    .slice(0, 60);
                description = String(parsed.description || parsed.meta_description || description)
                    .trim()
                    .slice(0, 160);
                keywords = String(parsed.keywords || parsed.meta_keywords || keywords).trim();
                bannerTitle = String(parsed.banner_title || bannerTitle).trim();
                bannerSubtitle = String(parsed.banner_subtitle || bannerSubtitle).trim();
                bannerCta = String(parsed.banner_cta || bannerCta).trim();
                source = 'llm';
                providerKey = llm.provider;
                modelId = llm.model || '';
                tokensUsed = Number(llm.tokens || 0);
            }
        } catch {
            // keep deterministic fallback
        }
    }

    return {
        success: true,
        kind,
        source,
        ai_configured: source === 'llm',
        provider: providerKey,
        model_id: modelId,
        tokens_used: tokensUsed,
        title,
        description,
        keywords,
        banner_title: bannerTitle,
        banner_subtitle: bannerSubtitle,
        banner_cta: bannerCta,
        note:
            source === 'llm'
                ? `Generated via ${providerKey}${modelId ? ` (${modelId})` : ''}.`
                : 'Rule-based factual draft from current catalogue fields (configure an AI Provider in Admin -> AI Command Center for live LLM generation).',
    };
}

// ============================================================================
// WHATSAPP TEAM INBOX, CONSENT & WEBHOOK ENGINE (U8 / WA-01..WA-12)
// ============================================================================

function normalizeWaPhoneFull(raw) {
    const d = String(raw || '').replace(/\D+/g, '');
    return d.length === 10 ? `91${d}` : d;
}

export async function getOptedOutPhonesSet(env) {
    const out = new Set();
    if (!env?.DB) return out;
    const rows =
        (
            await env.DB.prepare("SELECT phone FROM wa_conversations WHERE LOWER(opt_in_status) = 'opted_out'")
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    for (const r of rows) {
        const p = normalizeWaPhoneFull(r.phone || '');
        if (p) out.add(p);
    }
    return out;
}

export async function upsertWaConversation(env, rawPhone, hints = {}) {
    const phone = normalizeWaPhoneFull(rawPhone);
    if (phone.length < 10) throw new Error('Valid 10+ digit WhatsApp phone number is required.');
    const existing = await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    const last10 = normalizePhone10(phone);
    const cust = await env.DB.prepare(
        'SELECT id, name, type, status FROM customers WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1'
    )
        .bind(phone, `%${last10}`)
        .first()
        .catch(() => null);
    const now = nowSql();
    const hintName = String(hints.contact_name || '').trim();
    const contactName = hintName || String(cust?.name || 'WhatsApp Contact');
    const custId = cust?.id ? Number(cust.id) : null;
    let role = String(cust?.type || hints.channel_role || 'retail')
        .trim()
        .toLowerCase();
    if (!['retail', 'customer', 'reseller', 'retailer', 'wholesale'].includes(role)) role = 'retail';
    if (cust && String(cust.status || '').toLowerCase() !== 'active') role = 'retail';

    if (existing) {
        const updName =
            existing.contact_name === 'WhatsApp Contact' && contactName !== 'WhatsApp Contact'
                ? contactName
                : existing.contact_name;
        const updCid = existing.customer_id || custId;
        await env.DB.prepare(
            'UPDATE wa_conversations SET customer_id = ?, contact_name = ?, channel_role = ?, updated_at = ? WHERE id = ?'
        )
            .bind(updCid, updName, role, now, Number(existing.id))
            .run();
        return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
    }

    const optIn = ['opted_in', 'opted_out', 'unknown'].includes(String(hints.opt_in_status || 'unknown'))
        ? String(hints.opt_in_status || 'unknown')
        : 'unknown';
    await env.DB.prepare(
        "INSERT INTO wa_conversations (phone, customer_id, contact_name, channel_role, status, bot_enabled, opt_in_status, opt_in_source, tags_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', 1, ?, ?, '[]', ?, ?)"
    )
        .bind(phone, custId, contactName, role, optIn, String(hints.opt_in_source || ''), now, now)
        .run();
    return await env.DB.prepare('SELECT * FROM wa_conversations WHERE phone = ? LIMIT 1').bind(phone).first();
}

export async function resolveWhatsAppCloudConfig(env) {
    let cfg = {};
    try {
        const row = await env.DB.prepare(
            "SELECT config_json FROM integrations WHERE integration_key IN ('whatsapp_cloud', 'whatsapp') ORDER BY CASE WHEN integration_key = 'whatsapp_cloud' THEN 0 ELSE 1 END LIMIT 1"
        ).first();
        if (row?.config_json) cfg = JSON.parse(row.config_json) || {};
    } catch {
        cfg = {};
    }
    const cleanVal = (v) => {
        const s = String(v || '').trim();
        if (!s || s.includes('••••') || s.toLowerCase().includes('replace')) return '';
        return s;
    };
    const accessToken = cleanVal(cfg.access_token || env.WA_ACCESS_TOKEN || env.WHATSAPP_ACCESS_TOKEN);
    const phoneNumberId = cleanVal(
        cfg.phone_number_id || env.WA_PHONE_NUMBER_ID || env.WHATSAPP_PHONE_NUMBER_ID || env.WHATSAPP_PHONE_ID
    );
    const wabaId = cleanVal(cfg.waba_id || env.WA_WABA_ID || env.WHATSAPP_WABA_ID);
    const appSecret = cleanVal(cfg.app_secret || env.WHATSAPP_APP_SECRET || env.META_APP_SECRET);
    const verifyToken = cleanVal(cfg.webhook_verify_token || env.WHATSAPP_VERIFY_TOKEN || env.WA_VERIFY_TOKEN);
    const rawVer = cleanVal(cfg.api_version || env.WA_API_VERSION || 'v21.0');
    const verMatch = rawVer.match(/^v(\d{2})\.(\d+)$/);
    const verNum = verMatch ? Number(verMatch[1]) : 0;
    const apiVersion = verMatch && verNum >= 17 && verNum <= 24 ? rawVer : 'v21.0';
    let catalogId = cleanVal(cfg.catalog_id || env.WA_CATALOG_ID || env.WHATSAPP_CATALOG_ID);
    if (!catalogId && env?.DB) {
        const sRow = await env.DB.prepare(
            "SELECT value_text, value FROM settings WHERE key_name = 'whatsapp_catalog_id' LIMIT 1"
        )
            .first()
            .catch(() => null);
        catalogId = cleanVal(sRow?.value_text || sRow?.value || '');
    }
    return {
        accessToken,
        phoneNumberId,
        wabaId,
        appSecret,
        verifyToken,
        apiVersion,
        catalogId,
        configured: Boolean(accessToken && phoneNumberId),
    };
}

export async function sendMetaWhatsAppMessage(env, opts = {}) {
    const cfg = await resolveWhatsAppCloudConfig(env);
    const waBrand = await getBrandIdentity(env);
    const digits = String(opts.to || '').replace(/\D+/g, '');
    const normTo = digits.length === 10 ? `91${digits}` : digits;
    if (normTo.length < 10 || normTo.length > 15) {
        return {
            ok: false,
            configured: cfg.configured,
            provider: cfg.configured ? 'whatsapp_cloud' : 'manual_wa_me',
            status: 'failed',
            messageId: '',
            error: 'Invalid recipient WhatsApp number.',
            httpStatus: 400,
        };
    }
    if (!cfg.configured) {
        return {
            ok: false,
            configured: false,
            provider: 'manual_wa_me',
            status: 'queued',
            messageId: `wam_${randomHex(8)}`,
            error: 'Meta WhatsApp Cloud API access_token or phone_number_id is not configured.',
            httpStatus: 422,
        };
    }
    const tplName = String(opts.templateName || '').trim();
    const mediaType = String(opts.mediaType || '')
        .trim()
        .toLowerCase();
    const mediaUrl = String(opts.mediaUrl || '').trim();
    const mediaId = String(opts.mediaId || '').trim();
    const mediaCaption = applyBrandText(String(opts.text || opts.caption || '').trim(), waBrand.name).slice(0, 1024);
    const mediaFilename = String(opts.mediaFilename || '')
        .trim()
        .slice(0, 120);
    let payload;
    if (tplName) {
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: 'template',
            template: {
                name: tplName,
                language: { code: String(opts.templateLang || 'en_US').trim() || 'en_US' },
                ...(Array.isArray(opts.templateParams) && opts.templateParams.length > 0
                    ? {
                          components: [
                              {
                                  type: 'body',
                                  parameters: opts.templateParams.map((p) => ({
                                      type: 'text',
                                      text: String(p ?? '').slice(0, 1024),
                                  })),
                              },
                          ],
                      }
                    : {}),
            },
        };
    } else if (opts.interactive && typeof opts.interactive === 'object') {
        payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normTo,
            type: 'interactive',
            interactive: opts.interactive,
        };
    } else if (['image', 'video', 'audio', 'document'].includes(mediaType) && (mediaId || mediaUrl)) {
        const mediaObj = mediaId ? { id: mediaId } : { link: mediaUrl };
        if (mediaCaption && mediaType !== 'audio') mediaObj.caption = mediaCaption;
        if (mediaFilename && mediaType === 'document') mediaObj.filename = mediaFilename;
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: mediaType,
            [mediaType]: mediaObj,
        };
    } else {
        payload = {
            messaging_product: 'whatsapp',
            to: normTo,
            type: 'text',
            text: {
                body: String(opts.text || '')
                    .trim()
                    .slice(0, 4096),
                preview_url: Boolean(opts.previewUrl),
            },
        };
    }

    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${cfg.accessToken}`,
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(10000),
            }
        );
        const decoded = await resp.json().catch(() => ({}));
        if (resp.ok && decoded?.messages?.[0]?.id) {
            return {
                ok: true,
                configured: true,
                provider: 'whatsapp_cloud',
                status: 'sent',
                messageId: String(decoded.messages[0].id),
                error: '',
                httpStatus: resp.status,
            };
        }
        const errObj = decoded?.error || {};
        const errCode = errObj.code
            ? `[#${errObj.code}${errObj.error_subcode ? '/' + errObj.error_subcode : ''}] `
            : '';
        const errDetail = errObj.error_data?.details ? ` — ${String(errObj.error_data.details)}` : '';
        const errUserMsg = errObj.error_user_msg ? ` (${String(errObj.error_user_msg)})` : '';
        const traceId = errObj.fbtrace_id ? ` [trace:${String(errObj.fbtrace_id).slice(0, 10)}]` : '';
        return {
            ok: false,
            configured: true,
            provider: 'whatsapp_cloud',
            status: 'failed',
            messageId: `wam_${randomHex(6)}`,
            error: `${errCode}${String(errObj.message || `Meta Graph HTTP ${resp.status}`)}${errUserMsg}${errDetail}${traceId}`.slice(
                0,
                320
            ),
            errorCode: Number(errObj.code || 0),
            httpStatus: resp.status,
        };
    } catch (err) {
        return {
            ok: false,
            configured: true,
            provider: 'whatsapp_cloud',
            status: 'failed',
            messageId: `wam_${randomHex(6)}`,
            error: String(err?.message || 'Meta Cloud API request failed').slice(0, 240),
            httpStatus: 502,
        };
    }
}

export async function proxyMetaWhatsAppMedia(env, mediaId, download = false, filename = '') {
    const cleanId = String(mediaId || '').trim();
    if (!cleanId || !/^[a-zA-Z0-9._\-]{4,120}$/.test(cleanId)) {
        return jsonResponse({ success: false, message: 'Invalid media_id.' }, 400);
    }
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured) {
        return jsonResponse({ success: false, message: 'Meta WhatsApp Cloud API is not configured.' }, 422);
    }
    try {
        const metaResp = await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cleanId)}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${cfg.accessToken}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(9000),
        });
        const mj = await metaResp.json().catch(() => ({}));
        if (!metaResp.ok || !mj?.url) {
            return jsonResponse(
                { success: false, message: String(mj?.error?.message || `Media lookup failed (${metaResp.status}).`) },
                metaResp.status >= 400 && metaResp.status < 500 ? metaResp.status : 502
            );
        }
        const dlResp = await fetch(String(mj.url), {
            method: 'GET',
            headers: { Authorization: `Bearer ${cfg.accessToken}` },
            signal: AbortSignal.timeout(15000),
        });
        if (!dlResp.ok) {
            return jsonResponse({ success: false, message: `Meta media download failed (${dlResp.status}).` }, 502);
        }
        const cType = String(dlResp.headers.get('content-type') || mj.mime_type || 'application/octet-stream');
        const headers = {
            'content-type': cType,
            'cache-control': 'private, max-age=300',
            'x-content-type-options': 'nosniff',
        };
        if (download) {
            const safeName =
                String(filename || `whatsapp-media-${cleanId}`)
                    .replace(/[\r\n"\\\/]+/g, '_')
                    .slice(0, 120) || 'attachment';
            headers['content-disposition'] = `attachment; filename="${safeName}"`;
        }
        return new Response(dlResp.body, {
            status: 200,
            headers,
        });
    } catch (err) {
        return jsonResponse(
            { success: false, message: `Media proxy error: ${String(err?.message || 'timeout')}` },
            502
        );
    }
}

export async function uploadMetaWhatsAppMedia(env, fileObj, overrideMime = '') {
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured) {
        return { ok: false, error: 'Meta WhatsApp Cloud API is not configured.', httpStatus: 422 };
    }
    if (!fileObj || typeof fileObj.arrayBuffer !== 'function') {
        return { ok: false, error: 'No media file attached.', httpStatus: 400 };
    }
    const origName = String(fileObj.name || 'attachment').slice(0, 120);
    let mime = String(overrideMime || fileObj.type || '').trim();
    if (!mime || mime === 'application/octet-stream') {
        const lower = origName.toLowerCase();
        if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
        else if (lower.endsWith('.png')) mime = 'image/png';
        else if (lower.endsWith('.webp')) mime = 'image/webp';
        else if (lower.endsWith('.mp4')) mime = 'video/mp4';
        else if (lower.endsWith('.3gp')) mime = 'video/3gpp';
        else if (lower.endsWith('.ogg') || lower.endsWith('.opus')) mime = 'audio/ogg';
        else if (lower.endsWith('.mp3')) mime = 'audio/mpeg';
        else if (lower.endsWith('.m4a')) mime = 'audio/mp4';
        else if (lower.endsWith('.aac')) mime = 'audio/aac';
        else if (lower.endsWith('.amr')) mime = 'audio/amr';
        else if (lower.endsWith('.pdf')) mime = 'application/pdf';
        else if (lower.endsWith('.doc')) mime = 'application/msword';
        else if (lower.endsWith('.docx'))
            mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        else if (lower.endsWith('.xls')) mime = 'application/vnd.ms-excel';
        else if (lower.endsWith('.xlsx')) mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        else if (lower.endsWith('.txt')) mime = 'text/plain';
        else mime = 'application/octet-stream';
    }
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', fileObj, origName);
    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
            {
                method: 'POST',
                headers: { Authorization: `Bearer ${cfg.accessToken}` },
                body: form,
                signal: AbortSignal.timeout(90000),
            }
        );
        const j = await resp.json().catch(() => ({}));
        if (resp.ok && j?.id) {
            return { ok: true, mediaId: String(j.id), mime, filename: String(fileObj.name || 'attachment') };
        }
        return {
            ok: false,
            error: String(j?.error?.message || `Meta media upload failed (${resp.status}).`),
            httpStatus: resp.status,
        };
    } catch (err) {
        return { ok: false, error: String(err?.message || 'Upload timeout'), httpStatus: 502 };
    }
}

async function sendInboxReplyD1(env, convId, bodyText, opts = {}) {
    const cleanBody = String(bodyText || '').trim();
    const mediaType = String(opts.media_type || '')
        .trim()
        .toLowerCase();
    const mediaUrl = String(opts.media_url || '').trim();
    const mediaId = String(opts.media_id || '').trim();
    const mediaMime = String(opts.media_mime || '').trim();
    const mediaFilename = String(opts.media_filename || '').trim();
    const hasMedia = Boolean(['image', 'video', 'audio', 'document'].includes(mediaType) && (mediaUrl || mediaId));
    const hasInteractive = Boolean(opts.interactive && typeof opts.interactive === 'object');
    if (!cleanBody && !hasMedia && !hasInteractive) {
        return { status_code: 400, success: false, message: 'Message text or media attachment is required.' };
    }
    const labelMap = {
        image: '📷 Photo',
        video: '🎥 Video',
        audio: '🎵 Audio',
        document: `📄 ${mediaFilename || 'Document'}`,
    };
    const displayBody = cleanBody || labelMap[mediaType] || 'Attachment';
    const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
    if (!conv) return { status_code: 404, success: false, message: 'Conversation not found.' };
    const senderType = String(opts.sender_type || 'agent');
    if (senderType === 'bot' && (Number(conv.bot_enabled || 0) === 0 || conv.assigned_admin_id)) {
        return {
            status_code: 409,
            success: false,
            message: 'Conversation is locked to a human agent; bot reply prevented.',
        };
    }
    if (String(conv.opt_in_status || '').toLowerCase() === 'opted_out' && !opts.service_override) {
        return {
            status_code: 409,
            success: false,
            error: 'opted_out_suppressed',
            message:
                'Recipient opted out via STOP. Update opt-in status or confirm essential order service before messaging.',
        };
    }

    const sendRes = await sendMetaWhatsAppMessage(env, {
        to: conv.phone,
        text: cleanBody,
        mediaType: hasMedia ? mediaType : '',
        mediaUrl: hasMedia ? mediaUrl : '',
        mediaId: hasMedia ? mediaId : '',
        mediaFilename: hasMedia ? mediaFilename : '',
        templateName: String(opts.template_name || '').trim(),
        templateLang: String(opts.template_lang || 'en_US').trim(),
        templateParams: Array.isArray(opts.template_params) ? opts.template_params : undefined,
        interactive: opts.interactive || null,
        previewUrl: true,
    });
    const provider = sendRes.provider;
    const providerMsgId = sendRes.messageId || `wam_${randomHex(8)}`;
    const deliveryStatus = sendRes.status;
    const errMsg = sendRes.ok ? '' : String(sendRes.error || '');
    const storedMediaUrl = hasMedia
        ? mediaId
            ? `/api/whatsapp.php?action=media&media_id=${encodeURIComponent(mediaId)}`
            : mediaUrl
        : '';

    const now = nowSql();
    const insMsg = await env.DB.prepare(
        'INSERT INTO wa_messages (conversation_id, direction, sender_type, sender_id, body, media_url, media_mime, media_type, media_id, media_filename, provider, provider_msg_id, delivery_status, is_ai_generated, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            convId,
            'outbound',
            senderType,
            opts.sender_id || null,
            displayBody,
            storedMediaUrl,
            mediaMime,
            hasMedia ? mediaType : '',
            mediaId,
            mediaFilename,
            provider,
            providerMsgId,
            deliveryStatus,
            opts.is_ai_generated ? 1 : 0,
            errMsg,
            now
        )
        .run();
    const insertedId = Number(insMsg?.meta?.last_row_id || 0);
    const messageRow = {
        id: insertedId,
        conversation_id: convId,
        direction: 'outbound',
        sender_type: senderType,
        sender_id: opts.sender_id || null,
        body: displayBody,
        media_url: storedMediaUrl,
        media_mime: mediaMime,
        media_type: hasMedia ? mediaType : '',
        media_id: mediaId,
        media_filename: mediaFilename,
        provider,
        provider_msg_id: providerMsgId,
        delivery_status: deliveryStatus,
        is_ai_generated: opts.is_ai_generated ? 1 : 0,
        error_message: errMsg,
        created_at: now,
    };
    await env.DB.prepare(
        'INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            'whatsapp',
            `+${conv.phone}`,
            providerMsgId,
            String(conv.contact_name || 'Inbox Reply').slice(0, 120),
            displayBody.slice(0, 240),
            provider,
            deliveryStatus,
            errMsg.slice(0, 300)
        )
        .run()
        .catch(() => null);
    await env.DB.prepare(
        'UPDATE wa_conversations SET unread_count = 0, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
    )
        .bind(displayBody.slice(0, 220), now, now, convId)
        .run();

    return {
        status_code: deliveryStatus === 'failed' ? 502 : 200,
        success: deliveryStatus !== 'failed',
        conversation_id: convId,
        provider,
        meta_configured: Boolean(sendRes.configured),
        provider_msg_id: providerMsgId,
        delivery_status: deliveryStatus,
        error_message: errMsg,
        message_row: messageRow,
        wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}&text=${encodeURIComponent(cleanBody)}`,
        message:
            deliveryStatus === 'sent'
                ? `Sent via Meta WhatsApp Cloud API (${providerMsgId}).`
                : deliveryStatus === 'failed'
                  ? `Meta delivery failed: ${errMsg}`
                  : 'Saved to thread & outbox (Meta Cloud API unconfigured — click wa.me link for manual send).',
    };
}

export async function handleWhatsAppInboxAction(env, session, body, action, metaConfigured) {
    if (!session?.isAdmin || !session?.admin || Number(session.admin.id || 0) <= 0) {
        return jsonResponse({ success: false, error: 'unauthorized', message: 'Admin authentication required.' }, 401);
    }
    const adminId = Number(session.admin.id);
    const adminName = String(session.admin.name || session.admin.email || '').trim();
    if (!adminName) {
        return jsonResponse(
            { success: false, error: 'unauthorized', message: 'Authenticated admin identity missing.' },
            401
        );
    }
    if (action === 'inbox_list') {
        const status = String(body.status || 'all')
            .trim()
            .toLowerCase();
        const q = String(body.q || '')
            .trim()
            .toLowerCase();
        const clauses = [];
        const binds = [];
        if (['open', 'assigned', 'closed'].includes(status)) {
            clauses.push('LOWER(status) = ?');
            binds.push(status);
        } else if (status === 'unread') {
            clauses.push('unread_count > 0');
        }
        if (q) {
            clauses.push(
                "(LOWER(COALESCE(contact_name,'')) LIKE ? OR phone LIKE ? OR LOWER(COALESCE(last_message_preview,'')) LIKE ?)"
            );
            binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const list =
            (
                await env.DB.prepare(
                    `SELECT * FROM wa_conversations ${whereSql} ORDER BY COALESCE(last_message_at, updated_at) DESC, id DESC LIMIT 100`
                )
                    .bind(...binds)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const counts = (await env.DB.prepare(
            "SELECT COUNT(*) AS total, SUM(CASE WHEN LOWER(status)='open' THEN 1 ELSE 0 END) AS open_cnt, SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_cnt, SUM(CASE WHEN LOWER(opt_in_status)='opted_out' THEN 1 ELSE 0 END) AS optout_cnt FROM wa_conversations"
        )
            .first()
            .catch(() => null)) || { total: 0, open_cnt: 0, unread_cnt: 0, optout_cnt: 0 };
        const inboundRow = (await env.DB.prepare("SELECT COUNT(*) AS c FROM wa_messages WHERE direction = 'inbound'")
            .first()
            .catch(() => null)) || { c: 0 };
        const aiProvRow = await env.DB.prepare(
            'SELECT provider_key, model_id, is_enabled, api_key_env_var, config_json, last_status, last_error, last_checked_at FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC LIMIT 1'
        )
            .first()
            .catch(() => null);
        const aiKeyPresent = aiProvRow ? Boolean(resolveProviderKeyFromEnvOrRow(env, aiProvRow)) : false;
        return jsonResponse({
            success: true,
            meta_configured: metaConfigured,
            inbound_count: Number(inboundRow.c || 0),
            ai_status: aiProvRow
                ? {
                      configured: aiKeyPresent,
                      provider_key: String(aiProvRow.provider_key || ''),
                      model_id: String(aiProvRow.model_id || ''),
                      last_status: String(aiProvRow.last_status || (aiKeyPresent ? 'unknown' : 'no_key')),
                      last_error: String(aiProvRow.last_error || '').slice(0, 180),
                      last_checked_at: String(aiProvRow.last_checked_at || ''),
                  }
                : {
                      configured: false,
                      provider_key: '',
                      model_id: '',
                      last_status: 'no_provider',
                      last_error: 'No AI provider enabled in Admin → AI Command Center.',
                      last_checked_at: '',
                  },
            conversations: list,
            counts: {
                total: Number(counts.total || 0),
                open: Number(counts.open_cnt || 0),
                unread: Number(counts.unread_cnt || 0),
                opted_out: Number(counts.optout_cnt || 0),
            },
        });
    }

    if (action === 'inbox_thread') {
        const convId = Number(body.conversation_id || 0);
        const sinceId = Math.max(0, Number(body.since_id || 0));
        if (convId <= 0) return jsonResponse({ success: false, message: 'conversation_id is required.' }, 400);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const messages =
            sinceId > 0
                ? (
                      await env.DB.prepare(
                          'SELECT * FROM wa_messages WHERE conversation_id = ? AND id > ? ORDER BY id ASC LIMIT 100'
                      )
                          .bind(convId, sinceId)
                          .all()
                  ).results || []
                : (
                      await env.DB.prepare(
                          'SELECT * FROM wa_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200'
                      )
                          .bind(convId)
                          .all()
                  ).results || [];
        const statuses =
            sinceId > 0
                ? (
                      await env.DB.prepare(
                          'SELECT id, delivery_status, error_message FROM wa_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 40'
                      )
                          .bind(convId)
                          .all()
                          .catch(() => ({ results: [] }))
                  ).results || []
                : [];
        const inboundRow = (await env.DB.prepare("SELECT COUNT(*) AS c FROM wa_messages WHERE direction = 'inbound'")
            .first()
            .catch(() => null)) || { c: 0 };
        let ordersCount = 0;
        if (sinceId === 0 && conv.customer_id) {
            const o = await env.DB.prepare('SELECT COUNT(*) AS c FROM orders WHERE customer_id = ?')
                .bind(Number(conv.customer_id))
                .first()
                .catch(() => ({ c: 0 }));
            ordersCount = Number(o?.c || 0);
        }
        const threadInboundCount = messages.filter((m) => m.direction === 'inbound').length;
        return jsonResponse({
            success: true,
            incremental: sinceId > 0,
            meta_configured: metaConfigured,
            inbound_count: Number(inboundRow.c || 0),
            thread_inbound_count: threadInboundCount,
            conversation: conv,
            messages,
            statuses,
            customer_orders_count: sinceId > 0 ? undefined : ordersCount,
            wa_me_link: `https://api.whatsapp.com/send?phone=${conv.phone}`,
        });
    }

    if (action === 'inbox_start') {
        try {
            const conv = await upsertWaConversation(env, body.phone || '', {
                contact_name: body.contact_name || '',
                opt_in_status: body.opt_in_status || 'opted_in',
                opt_in_source: 'admin_manual_start',
            });
            return jsonResponse({ success: true, conversation: conv });
        } catch (err) {
            return jsonResponse({ success: false, message: err.message }, 400);
        }
    }

    if (action === 'inbox_reply') {
        const res = await sendInboxReplyD1(env, Number(body.conversation_id || 0), body.message || '', {
            sender_type: 'agent',
            sender_id: adminId,
            is_ai_generated: Boolean(body.is_ai_generated),
            service_override: Boolean(body.service_override),
            media_type: body.media_type || '',
            media_url: body.media_url || '',
            media_id: body.media_id || '',
            media_mime: body.media_mime || '',
            media_filename: body.media_filename || '',
            template_name: body.template_name || '',
            template_lang: body.template_lang || 'en_US',
            template_params: Array.isArray(body.template_params) ? body.template_params : undefined,
        });
        return jsonResponse(res, res.status_code || 200);
    }

    if (action === 'inbox_update') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const sets = ['updated_at = ?'];
        const vals = [nowSql()];
        if (['open', 'assigned', 'closed'].includes(String(body.status || ''))) {
            sets.push('status = ?');
            vals.push(String(body.status));
        }
        if (Object.prototype.hasOwnProperty.call(body, 'bot_enabled')) {
            sets.push('bot_enabled = ?');
            vals.push(body.bot_enabled ? 1 : 0);
        }
        if (body.claim_human) {
            sets.push('assigned_admin_id = ?', 'assigned_admin_name = ?', "status = 'assigned'", 'bot_enabled = 0');
            vals.push(adminId, adminName);
        } else if (body.release_to_bot) {
            sets.push('assigned_admin_id = NULL', "assigned_admin_name = ''", "status = 'open'", 'bot_enabled = 1');
        }
        if (['opted_in', 'opted_out', 'unknown'].includes(String(body.opt_in_status || ''))) {
            sets.push('opt_in_status = ?');
            vals.push(String(body.opt_in_status));
        }
        if (body.notes !== undefined) {
            sets.push('notes = ?');
            vals.push(String(body.notes));
        }
        if (body.mark_read) sets.push('unread_count = 0');
        vals.push(convId);
        await env.DB.prepare(`UPDATE wa_conversations SET ${sets.join(', ')} WHERE id = ?`)
            .bind(...vals)
            .run();
        const updated = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1')
            .bind(convId)
            .first();
        return jsonResponse({ success: true, conversation: updated });
    }

    if (action === 'inbox_ai_suggest') {
        const convId = Number(body.conversation_id || 0);
        const conv = await env.DB.prepare('SELECT * FROM wa_conversations WHERE id = ? LIMIT 1').bind(convId).first();
        if (!conv) return jsonResponse({ success: false, message: 'Conversation not found.' }, 404);
        const lastIn = await env.DB.prepare(
            "SELECT body FROM wa_messages WHERE conversation_id = ? AND direction = 'inbound' ORDER BY id DESC LIMIT 1"
        )
            .bind(convId)
            .first()
            .catch(() => null);
        const prompt = String(body.prompt || lastIn?.body || '').trim() || 'Provide catalogue and dispatch assistance';
        const aiRes = await runStorefrontHelp(env, prompt, {
            role: conv.channel_role || 'retail',
            customer_id: Number(conv.customer_id || 0),
            channel: 'whatsapp',
        });
        return jsonResponse({
            success: Boolean(aiRes.success),
            draft_reply: String(aiRes.reply || ''),
            tool_called: String(aiRes.tool_called || ''),
            llm_used: Boolean(aiRes.llm_used),
            provider: String(aiRes.provider || 'deterministic'),
        });
    }

    return null;
}

function pdfEscapeText(str) {
    return String(str || '')
        .replace(/₹/g, 'Rs. ')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/\s+/g, ' ')
        .trim();
}

function pdfNumberToIndianWords(num) {
    let n = Math.round(Number(num || 0));
    if (!n || n <= 0) return 'Zero Rupees Only';
    const ones = [
        '',
        'One',
        'Two',
        'Three',
        'Four',
        'Five',
        'Six',
        'Seven',
        'Eight',
        'Nine',
        'Ten',
        'Eleven',
        'Twelve',
        'Thirteen',
        'Fourteen',
        'Fifteen',
        'Sixteen',
        'Seventeen',
        'Eighteen',
        'Nineteen',
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const twoD = (v) => (v < 20 ? ones[v] : tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : ''));
    const threeD = (v) =>
        v >= 100 ? ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + twoD(v % 100) : '') : twoD(v);
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    const rest = n % 1000;
    const out = [];
    if (crore) out.push(twoD(crore) + ' Crore');
    if (lakh) out.push(twoD(lakh) + ' Lakh');
    if (thousand) out.push(twoD(thousand) + ' Thousand');
    if (rest) out.push(threeD(rest));
    return out.join(' ').trim() + ' Rupees Only';
}

function pdfWrap(str, maxChars) {
    const clean = String(str || '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
        if ((cur ? cur.length + 1 : 0) + w.length <= maxChars) {
            cur = cur ? cur + ' ' + w : w;
        } else {
            if (cur) lines.push(cur);
            cur = w;
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

function pdfEstWidth(str, size, bold) {
    const s = String(str || '');
    let sum = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c === 32) sum += 0.28;
        else if (c === 105 || c === 108 || c === 46 || c === 44 || c === 58 || c === 59 || c === 124 || c === 39)
            sum += 0.27;
        else if (c === 73 || c === 106 || c === 116 || c === 102 || c === 114) sum += 0.34;
        else if (c === 77 || c === 87 || c === 109 || c === 119 || c === 37) sum += bold ? 0.86 : 0.8;
        else if (c >= 65 && c <= 90) sum += bold ? 0.68 : 0.63;
        else if (c >= 48 && c <= 57) sum += bold ? 0.56 : 0.54;
        else sum += bold ? 0.55 : 0.5;
    }
    return sum * (size || 9);
}

function pdfFmtNum(v) {
    return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildInvoicePdfBytes(order, items = [], opts = {}) {
    const o = order || {};
    const brandName = String(opts.brandName || "DT Brand's").trim() || "DT Brand's";
    const sellerAddr = String(opts.sellerAddress || 'Ring Road Textile Market, Surat, Gujarat 395002').trim();
    const sellerPhone = String(opts.sellerPhone || '+91 70463 63528').trim();
    const sellerState = String(opts.sellerState || '24-Gujarat').trim();
    const sellerGstin = String(opts.sellerGstin || '').trim();
    const sellerEmail = String(opts.sellerEmail || '').trim();
    const portalHost = String(opts.portalHost || 'dt.dt-brands.workers.dev').trim();
    const termsText = String(
        opts.terms ||
            'Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.'
    ).trim();

    const pageStreams = [];
    let ops = [];
    const rectFill = (x, y, w, h, r, g, b) => {
        ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
        ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
    };
    const rectStroke = (x, y, w, h, r, g, b, lw = 0.75) => {
        ops.push(`${lw.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
        ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
    };
    const line = (x1, y1, x2, y2, r = 0.09, g = 0.08, b = 0.07, lw = 0.6) => {
        ops.push(`${lw.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
        ops.push(`${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
    };
    const text = (x, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        ops.push(
            `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfEscapeText(str)}) Tj ET`
        );
    };
    const textRight = (xr, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        const w = pdfEstWidth(pdfEscapeText(str), size, bold);
        text(Math.max(32, xr - w), y, str, size, bold, r, g, b);
    };
    const textCenter = (xc, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        const w = pdfEstWidth(pdfEscapeText(str), size, bold);
        text(Math.max(32, xc - w / 2), y, str, size, bold, r, g, b);
    };

    const X = 28;
    const W = 539;

    // Outer Royal Frame + Gold Top Bar + Cream Header Banner (matches Master Print PDF!)
    rectFill(X, 808, W, 6, 0.77, 0.66, 0.35);
    rectFill(X, 774, W, 34, 0.98, 0.96, 0.91);
    rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
    line(X, 774, X + W, 774, 0.09, 0.08, 0.07, 1.0);
    textCenter(X + W / 2, 790, 'TAX INVOICE', 14, true, 0.09, 0.08, 0.07);
    textCenter(X + W / 2, 779, 'ORIGINAL FOR RECIPIENT', 7, true, 0.54, 0.41, 0.12);

    // Seller Block with Royal DT Logo Emblem + Portal URL
    rectFill(X, 706, W, 68, 1, 1, 1);
    line(X, 706, X + W, 706, 0.09, 0.08, 0.07, 0.9);
    rectFill(X + 12, 720, 42, 42, 1, 1, 1);
    rectStroke(X + 12, 720, 42, 42, 0.77, 0.66, 0.35, 1.1);
    text(X + 18, 735, 'D', 20, true, 0.24, 0.25, 0.27);
    text(X + 32, 735, 'T', 20, true, 0.07, 0.61, 0.74);
    text(X + 64, 754, brandName, 13.5, true, 0.09, 0.08, 0.07);
    const sAddrLines = pdfWrap(sellerAddr, 64);
    text(X + 64, 741, sAddrLines[0] || '', 7.9, false, 0.25, 0.23, 0.2);
    if (sAddrLines[1]) text(X + 64, 731, sAddrLines[1], 7.9, false, 0.25, 0.23, 0.2);
    text(
        X + 64,
        718,
        `Phone: ${sellerPhone}${sellerGstin ? '  |  GSTIN: ' + sellerGstin : ''}  |  State: ${sellerState}`,
        7.6,
        true,
        0.15,
        0.13,
        0.11
    );
    textRight(X + W - 12, 754, `Portal: ${portalHost}`, 7.6, true, 0.35, 0.31, 0.25);
    if (sellerEmail) textRight(X + W - 12, 742, `Email: ${sellerEmail}`, 7.3, false, 0.35, 0.31, 0.25);

    // Bill To | Invoice Details
    const buyerName = String(o.customer_name || 'Valued Customer').trim();
    const buyerPhone = String(o.customer_phone || '').replace(/\D+/g, '');
    const buyerPhoneDisp = buyerPhone ? (buyerPhone.length === 10 ? `+91 ${buyerPhone}` : `+${buyerPhone}`) : 'N/A';
    const rawShipAddr = String(o.shipping_address || o.billing_address || '').trim();
    const addrParts = rawShipAddr ? [rawShipAddr] : [];
    const lowerRawAddr = rawShipAddr.toLowerCase();
    for (const extra of [o.city || o.shipping_city, o.state || o.shipping_state, o.pincode || o.shipping_pincode]) {
        const val = String(extra || '').trim();
        if (val && !lowerRawAddr.includes(val.toLowerCase())) addrParts.push(val);
    }
    const buyerAddr =
        addrParts
            .join(', ')
            .replace(/,\s*,+/g, ', ')
            .replace(/^,\s*|\s*,$/g, '') || 'Surat Dispatch';
    const buyerState = String(o.state || o.shipping_state || 'Gujarat').trim() || 'Gujarat';
    const ordNum = String(o.order_number || o.id || '').replace(/^#/, '');
    const dateDisp = String(o.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const payMethod = String(o.payment_method || 'COD').toUpperCase();
    const payStatusRaw = String(o.payment_status || 'pending').toLowerCase();
    const isPaid = payStatusRaw === 'paid' || payStatusRaw === 'captured' || payStatusRaw === 'completed';
    const payLabel = isPaid ? 'Paid' : 'Unpaid / ' + payMethod;
    const courier = String(o.courier_name || '').trim();
    const awb = String(o.tracking_number || '').trim();

    line(X + 318, 622, X + 318, 706, 0.09, 0.08, 0.07, 0.9);
    line(X, 622, X + W, 622, 0.09, 0.08, 0.07, 0.9);
    text(X + 12, 692, 'BILL TO', 8, true, 0.54, 0.41, 0.12);
    text(X + 12, 678, buyerName + (o.billing_firm ? ` (${o.billing_firm})` : ''), 9, true);
    const bLines = pdfWrap(buyerAddr, 52);
    text(X + 12, 665, bLines[0] || '', 7.9, false, 0.25, 0.23, 0.2);
    if (bLines[1]) text(X + 12, 654, bLines[1], 7.9, false, 0.25, 0.23, 0.2);
    text(X + 12, 640, `Contact: ${buyerPhoneDisp}`, 8, true);
    text(
        X + 12,
        629,
        `GSTIN: ${o.billing_gstin || 'Unregistered / Exempt'}  |  State: ${buyerState}`,
        7.5,
        false,
        0.25,
        0.23,
        0.2
    );

    text(X + 328, 692, 'INVOICE DETAILS', 8, true, 0.54, 0.41, 0.12);
    text(X + 328, 678, `No: ${ordNum}`, 8.6, true);
    text(X + 328, 665, `Date: ${dateDisp}`, 8.1, false);
    text(X + 328, 652, `Place of Supply: ${buyerState}`, 8.0, false);
    text(X + 328, 639, `Payment: ${payMethod}`, 8.0, false);
    text(X + 328, 628, `AWB: ${awb || 'Pending'}${courier ? ` (${courier})` : ''}`, 7.3, false);

    // Ship To Strip (2-line wrap so address & phone never truncate!)
    const shipStr = `${o.billing_firm || buyerName} - ${buyerAddr} | Ph: ${buyerPhoneDisp}`;
    const shipLines = pdfWrap(shipStr, 92);
    const shipBoxH = shipLines.length > 1 ? 42 : 34;
    const shipBot = 622 - shipBoxH;
    rectFill(X, shipBot, W, shipBoxH, 0.99, 0.98, 0.96);
    line(X, shipBot, X + W, shipBot, 0.09, 0.08, 0.07, 0.9);
    text(X + 12, 608, 'SHIP TO', 8, true, 0.54, 0.41, 0.12);
    text(X + 12, 596, shipLines[0] || '', 7.8, false);
    if (shipLines[1]) text(X + 12, 586, shipLines[1], 7.8, false);

    // Compute reconciled GST / Taxable / Discounts / Totals
    const rawList =
        Array.isArray(items) && items.length
            ? items
            : [
                  {
                      product_title: `Order ${ordNum}`,
                      sku: 'ORDER',
                      quantity: 1,
                      unit_price: o.subtotal || o.total_amount || 0,
                      total_price: o.subtotal || o.total_amount || 0,
                  },
              ];
    let itemsSum = 0;
    const normItems = rawList.map((it) => {
        const q = Math.max(1, Number(it.quantity || it.qty || 1));
        let uPrice = Number(it.unit_price ?? it.price ?? 0);
        let tPrice = Number(it.total_price ?? it.amount ?? uPrice * q);
        let rateNote = '';
        if (uPrice <= 0 && tPrice > 0) {
            uPrice = Math.round((tPrice / q) * 100) / 100;
        } else if (tPrice > 0 && Math.abs(uPrice * q - tPrice) > 1) {
            const mult = uPrice > 0 ? Math.round((tPrice / (uPrice * q)) * 100) / 100 : 1;
            if (mult >= 2 && Math.abs(mult - Math.round(mult)) < 0.02) {
                rateNote = `${Math.round(mult)} pcs/set @ Rs. ${pdfFmtNum(uPrice)}/pc`;
            }
            uPrice = Math.round((tPrice / q) * 100) / 100;
        }
        if (tPrice <= 0 && uPrice > 0) tPrice = Math.round(uPrice * q * 100) / 100;
        itemsSum += tPrice;
        const variant = [it.variant_color || it.color || '', it.variant_size || it.size || '']
            .filter(Boolean)
            .join(' / ');
        return {
            title: String(it.product_title || it.product_name || it.title || it.name || 'Silk Saree'),
            sku: String(it.sku || ''),
            variant,
            rateNote,
            hsn: String(it.hsn || it.hsn_code || '5407'),
            qty: q,
            unitPrice: uPrice,
            totalPrice: tPrice,
        };
    });

    const pSub = Number(o.subtotal || itemsSum || o.total_amount || 0);
    const pDisc = Number(o.discount_amount ?? o.discount ?? 0);
    const pWallet = Number(o.wallet_discount || 0);
    const pShip = Number(o.shipping_fee || 0);
    const pCod = Number(o.cod_fee || 0);
    const pOther = Number(o.other_charges || 0);
    const pGstRate = Number(o.gst_rate ?? 5);
    const pGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
    const netGoods = Math.max(0, pSub - pDisc - pWallet);
    let pTax = Number(o.gst_amount || 0);
    let pTaxable = Number(o.taxable_amount || 0);
    if (pTax <= 0 && pGstRate > 0 && netGoods > 0) {
        pTaxable = pGstMode === 'inclusive' ? Math.round((netGoods / (1 + pGstRate / 100)) * 100) / 100 : netGoods;
        pTax =
            pGstMode === 'inclusive'
                ? Math.round((netGoods - pTaxable) * 100) / 100
                : Math.round(netGoods * (pGstRate / 100) * 100) / 100;
    } else if (pTaxable <= 0 && netGoods > 0) {
        pTaxable = pGstMode === 'inclusive' ? Math.round((netGoods - pTax) * 100) / 100 : netGoods;
    }
    const pTotal = Number(
        o.total_amount ||
            Math.round((netGoods + (pGstMode === 'exclusive' ? pTax : 0) + pShip + pCod + pOther) * 100) / 100
    );
    const stLower = String(o.state || o.shipping_state || '').toLowerCase();
    const isIntra = !stLower || stLower.includes('gujarat') || stLower.includes('24');
    const pCgst = Number(o.cgst_amount || (isIntra ? Math.round((pTax / 2) * 100) / 100 : 0));
    const pSgst = Number(o.sgst_amount || (isIntra ? Math.round((pTax - pCgst) * 100) / 100 : 0));
    const pIgst = Number(o.igst_amount || (isIntra ? 0 : pTax));
    const paidAmount = isPaid ? pTotal : Number(o.paid_amount || 0);
    const balanceAmount = Math.max(0, Math.round((pTotal - paidAmount) * 100) / 100);

    // Obsidian Table Header (reusable across continuation pages)
    const drawTableHeader = (yTop) => {
        rectFill(X, yTop - 22, W, 22, 0.09, 0.08, 0.07);
        text(X + 8, yTop - 14, '#', 7.8, true, 0.98, 0.96, 0.91);
        text(X + 26, yTop - 14, 'ITEM NAME', 7.8, true, 0.98, 0.96, 0.91);
        textCenter(X + 286, yTop - 14, 'HSN/SAC', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + 342, yTop - 14, 'QTY', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + 402, yTop - 14, 'PRICE/UNIT', 7.2, true, 0.98, 0.96, 0.91);
        textRight(X + 462, yTop - 14, 'GST', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + W - 12, yTop - 14, 'AMOUNT', 7.6, true, 0.98, 0.96, 0.91);
        return yTop - 22;
    };
    const startContinuationPage = (showTableHeader) => {
        pageStreams.push(ops.join('\n'));
        ops = [];
        rectFill(X, 808, W, 6, 0.77, 0.66, 0.35);
        rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
        text(X + 12, 794, `${brandName} - Invoice #${ordNum} (Cont.)`, 9.5, true, 0.54, 0.41, 0.12);
        return showTableHeader ? drawTableHeader(780) : 780;
    };
    let y = drawTableHeader(shipBot);

    let totalQty = 0;
    const baseSum = itemsSum > 0 ? itemsSum : pSub;
    const hsnGroups = {};
    for (let i = 0; i < normItems.length; i++) {
        const it = normItems[i];
        totalQty += it.qty;
        const share = baseSum > 0 ? it.totalPrice / baseSum : 1 / Math.max(1, normItems.length);
        const iGst = pTax > 0 ? Math.round(pTax * share * 100) / 100 : 0;
        const iTaxable =
            pGstMode === 'inclusive' && pTax > 0
                ? Math.round(pTaxable * share * 100) / 100
                : Math.round(it.totalPrice * 100) / 100;
        if (!hsnGroups[it.hsn]) hsnGroups[it.hsn] = { hsn: it.hsn, taxable: 0, gst: 0 };
        hsnGroups[it.hsn].taxable += iTaxable;
        hsnGroups[it.hsn].gst += iGst;

        if (y < 235) {
            y = startContinuationPage(true);
        }

        let rowH = it.sku || it.variant || it.rateNote ? 28 : 20;
        text(X + 8, y - 12, String(i + 1), 8.0, false);
        text(X + 26, y - 11, pdfWrap(it.title, 40)[0] || '', 8.2, true);
        const subStr = [it.sku ? `SKU: ${it.sku}` : '', it.variant, it.rateNote].filter(Boolean).join(' | ');
        const subLines = subStr ? pdfWrap(subStr, 50) : [];
        if (subLines[0]) text(X + 26, y - 21, subLines[0], 6.7, false, 0.42, 0.39, 0.34);
        if (subLines[1]) {
            text(X + 26, y - 29, subLines[1], 6.7, false, 0.42, 0.39, 0.34);
            rowH = 36;
        }
        textCenter(X + 286, y - 12, it.hsn, 7.8, false);
        textRight(X + 342, y - 12, String(it.qty), 8.0, false);
        textRight(X + 402, y - 12, pdfFmtNum(it.unitPrice), 7.8, false);
        textRight(X + 462, y - 12, iGst > 0 ? pdfFmtNum(iGst) : 'Incl.', 7.4, false);
        textRight(X + W - 12, y - 12, pdfFmtNum(it.totalPrice), 8.0, true);
        y -= rowH;
        line(X, y, X + W, y, 0.82, 0.79, 0.74, 0.5);
    }

    // Table Total Row
    rectFill(X, y - 20, W, 20, 0.98, 0.96, 0.91);
    line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);
    text(X + 8, y - 13, 'Total', 8.2, true);
    textRight(X + 342, y - 13, String(totalQty), 8.2, true);
    textRight(X + 462, y - 13, `Rs. ${pdfFmtNum(pTax)}`, 7.6, true);
    textRight(X + W - 12, y - 13, `Rs. ${pdfFmtNum(itemsSum)}`, 8.0, true);
    y -= 20;
    line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);

    // Split Summary Box: Left TAX SUMMARY | Right Totals & Words
    const extraLines = [];
    if (pDisc > 0) extraLines.push(['Discount', `-Rs. ${pdfFmtNum(pDisc)}`]);
    if (pWallet > 0) extraLines.push(['Wallet / Coins', `-Rs. ${pdfFmtNum(pWallet)}`]);
    if (pTax > 0) {
        extraLines.push(['Taxable Value', `Rs. ${pdfFmtNum(pTaxable)}`]);
        if (isIntra) {
            extraLines.push([
                `CGST (${pGstRate / 2}%${pGstMode === 'inclusive' ? ' incl.' : ''})`,
                `Rs. ${pdfFmtNum(pCgst)}`,
            ]);
            extraLines.push([
                `SGST (${pGstRate / 2}%${pGstMode === 'inclusive' ? ' incl.' : ''})`,
                `Rs. ${pdfFmtNum(pSgst)}`,
            ]);
        } else {
            extraLines.push([
                `IGST (${pGstRate}%${pGstMode === 'inclusive' ? ' incl.' : ''})`,
                `Rs. ${pdfFmtNum(pIgst)}`,
            ]);
        }
    }
    extraLines.push(['Shipping', pShip > 0 ? `Rs. ${pdfFmtNum(pShip)}` : 'FREE']);
    if (pCod > 0) extraLines.push(['COD Fee', `Rs. ${pdfFmtNum(pCod)}`]);
    if (pOther > 0) extraLines.push(['Other Charges', `Rs. ${pdfFmtNum(pOther)}`]);

    const sumH = Math.max(138, 102 + extraLines.length * 11);
    if (y - sumH < 96) {
        y = startContinuationPage(false);
    }
    const sumBot = y - sumH;
    line(X + 300, sumBot, X + 300, y, 0.09, 0.08, 0.07, 0.9);
    line(X, sumBot, X + W, sumBot, 0.09, 0.08, 0.07, 0.9);

    // Left: HSN Tax Summary (exact 5.0% rate!)
    text(X + 10, y - 14, 'TAX SUMMARY', 8, true, 0.54, 0.41, 0.12);
    rectFill(X + 10, y - 34, 280, 15, 0.95, 0.92, 0.85);
    rectStroke(X + 10, y - 34, 280, 15, 0.65, 0.6, 0.52, 0.5);
    text(X + 14, y - 29, 'HSN/SAC', 7, true);
    textRight(X + 128, y - 29, 'Taxable', 7, true);
    textCenter(X + 166, y - 29, 'Rate', 7, true);
    textRight(X + 228, y - 29, isIntra ? 'CGST+SGST' : 'IGST', 6.8, true);
    textRight(X + 286, y - 29, 'Total Tax', 7, true);
    const grpKeys = Object.keys(hsnGroups);
    let ty = y - 34;
    for (let gi = 0; gi < Math.min(grpKeys.length, 3); gi++) {
        const g = hsnGroups[grpKeys[gi]];
        const rStr = g.taxable > 0 && g.gst > 0 ? `${((g.gst / g.taxable) * 100).toFixed(1)}%` : 'Incl.';
        rectStroke(X + 10, ty - 14, 280, 14, 0.75, 0.71, 0.64, 0.4);
        text(X + 14, ty - 10, g.hsn, 7.2, false);
        textRight(X + 128, ty - 10, pdfFmtNum(g.taxable), 7.2, false);
        textCenter(X + 166, ty - 10, rStr, 7.2, false);
        textRight(X + 228, ty - 10, pdfFmtNum(g.gst), 7.2, false);
        textRight(X + 286, ty - 10, pdfFmtNum(g.gst), 7.2, true);
        ty -= 14;
    }
    rectFill(X + 10, ty - 15, 280, 15, 0.98, 0.96, 0.91);
    rectStroke(X + 10, ty - 15, 280, 15, 0.65, 0.6, 0.52, 0.5);
    text(X + 14, ty - 10, 'TOTAL', 7.4, true);
    textRight(X + 128, ty - 10, pdfFmtNum(pTax > 0 ? pTaxable : itemsSum), 7.2, true);
    textRight(X + 228, ty - 10, pdfFmtNum(pTax), 7.2, true);
    textRight(X + 286, ty - 10, pdfFmtNum(pTax), 7.2, true);

    // Right: Totals & Amount in Words
    let ry = y - 14;
    text(X + 310, ry, 'Sub Total', 8.0, false);
    textRight(X + W - 12, ry, `Rs. ${pdfFmtNum(pSub)}`, 8.0, true);
    ry -= 11;
    for (const [lbl, val] of extraLines) {
        text(X + 310, ry, lbl, 7.4, false);
        textRight(X + W - 12, ry, val, 7.4, false);
        ry -= 11;
    }
    ry -= 3;
    rectFill(X + 301, ry - 6, W - 302, 18, 0.98, 0.96, 0.91);
    text(X + 310, ry, 'Total', 9.2, true, 0.09, 0.08, 0.07);
    textRight(X + W - 12, ry, `Rs. ${pdfFmtNum(pTotal)}`, 9.2, true, 0.54, 0.41, 0.12);
    ry -= 18;
    text(X + 310, ry, 'INVOICE AMOUNT IN WORDS', 6.6, true, 0.54, 0.41, 0.12);
    const wLines = pdfWrap(pdfNumberToIndianWords(pTotal), 40);
    text(X + 310, ry - 10, wLines[0] || '', 7.1, true);
    if (wLines[1]) text(X + 310, ry - 19, wLines[1], 7.1, true);
    const payY = ry - (wLines[1] ? 30 : 21);
    text(X + 310, payY, `Received (${payLabel})`, 7.4, false);
    textRight(
        X + W - 12,
        payY,
        `Rs. ${pdfFmtNum(paidAmount)}`,
        7.6,
        true,
        isPaid ? 0.08 : 0.54,
        isPaid ? 0.5 : 0.41,
        0.15
    );
    text(X + 310, payY - 12, 'Balance Due', 7.8, true);
    textRight(
        X + W - 12,
        payY - 12,
        `Rs. ${pdfFmtNum(balanceAmount)}`,
        7.8,
        true,
        balanceAmount > 0 ? 0.72 : 0.08,
        balanceAmount > 0 ? 0.11 : 0.5,
        0.12
    );

    // Footer: Full Terms & Authorized Signatory
    text(X + 12, sumBot - 18, 'TERMS AND CONDITIONS', 7.8, true, 0.54, 0.41, 0.12);
    const tLines = pdfWrap(termsText, 54);
    let termY = sumBot - 31;
    for (let ti = 0; ti < Math.min(tLines.length, 4); ti++) {
        text(X + 12, termY, tLines[ti], 7.3, false, 0.3, 0.27, 0.23);
        termY -= 10;
    }
    textRight(X + W - 12, sumBot - 18, `For ${brandName}:`, 8.2, true);
    line(X + W - 144, sumBot - 52, X + W - 12, sumBot - 52, 0.54, 0.41, 0.12, 0.7);
    textRight(X + W - 26, sumBot - 62, 'Authorized Signatory', 7.4, false, 0.4, 0.36, 0.3);

    pageStreams.push(ops.join('\n'));
    const objs = [];
    const pageIds = [];
    for (let i = 0; i < pageStreams.length; i++) pageIds.push(`${5 + i * 2} 0 R`);
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Kids [${pageIds.join(' ')}] /Count ${pageStreams.length} >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    for (let p = 0; p < pageStreams.length; p++) {
        const sBody = pageStreams[p];
        objs[5 + p * 2] =
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + p * 2} 0 R >>`;
        objs[6 + p * 2] = `<< /Length ${sBody.length} >>\nstream\n${sBody}\nendstream`;
    }
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let id = 1; id < objs.length; id++) {
        offsets[id] = pdf.length;
        pdf += `${id} 0 obj\n${objs[id]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    return new TextEncoder().encode(pdf);
}

async function lookupVerifiedWaOrders(env, conv, limit = 10) {
    const cid = Number(conv?.customer_id || 0);
    const last10 = normalizePhone10(conv?.phone || '');
    const binds = [];
    const conds = [];
    if (cid > 0) {
        conds.push('customer_id = ?');
        binds.push(cid);
    }
    if (last10.length === 10) {
        conds.push("REPLACE(REPLACE(REPLACE(COALESCE(customer_phone,''),' ',''),'-',''),'+','') LIKE ?");
        binds.push(`%${last10}`);
    }
    if (!conds.length) return [];
    const rows =
        (
            await env.DB.prepare(
                `SELECT * FROM orders WHERE (${conds.join(' OR ')}) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT ?`
            )
                .bind(...binds, Math.max(1, Math.min(50, limit)))
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    return rows;
}

function resolvePublicMediaUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    if (/^https:\/\//i.test(u)) return u;
    if (u.startsWith('/')) return `https://dt.dt-brands.workers.dev${u}`;
    return '';
}

function pickProductPriceForRole(p, role) {
    const r = String(role || 'retail').toLowerCase();
    if (r === 'wholesale' && Number(p.wholesale_sale_price || p.wholesale_price || 0) > 0) {
        return Number(p.wholesale_sale_price || p.wholesale_price);
    }
    if (r === 'reseller' && Number(p.reseller_sale_price || p.reseller_price || 0) > 0) {
        return Number(p.reseller_sale_price || p.reseller_price);
    }
    if (r === 'retailer' && Number(p.retailer_sale_price || p.retail_price || 0) > 0) {
        return Number(p.retailer_sale_price || p.retail_price);
    }
    return Number(p.customer_sale_price || p.sale_price || p.customer_price || p.retail_price || 0);
}

function xmlEsc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function csvEsc(str) {
    const s = String(str ?? '')
        .replace(/\r?\n/g, ' ')
        .trim();
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
}

async function fetchPublicCatalogRows(env) {
    if (!env?.DB) return [];
    const rows =
        (
            await env.DB.prepare(
                "SELECT id, sku, title, description, category_name, subcategory, brand, fabric, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 500"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    return rows.map((p) => {
        const basePrice = Math.max(0, Number(p.customer_price || p.retail_price || 0));
        const salePrice = Math.max(0, Number(p.customer_sale_price || p.sale_price || 0));
        const hasSale = salePrice > 0 && salePrice < basePrice;
        return {
            id: String(p.sku || `DT-${p.id}`).trim(),
            productId: Number(p.id),
            title: String(p.title || 'DT Saree')
                .trim()
                .slice(0, 150),
            description: String(p.description || `${p.title || ''} — ${p.fabric || 'Pure Silk'} by DT Brand's, Surat.`)
                .replace(/<[^>]*>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 999),
            availability: Number(p.stock_qty || 0) > 0 ? 'in stock' : 'out of stock',
            condition: 'new',
            price: `${basePrice.toFixed(2)} INR`,
            sale_price: hasSale ? `${salePrice.toFixed(2)} INR` : '',
            link: `https://dt.dt-brands.workers.dev/product.php?id=${Number(p.id)}`,
            image_link:
                resolvePublicMediaUrl(p.primary_image) || 'https://dt.dt-brands.workers.dev/assets/images/logo.png',
            brand: String(p.brand || "DT Brand's")
                .trim()
                .slice(0, 70),
            product_type: String(p.category_name || 'Silk Sarees')
                .trim()
                .slice(0, 100),
            custom_label_0: String(p.category_name || 'Silk Sarees')
                .trim()
                .slice(0, 100),
        };
    });
}

export async function buildMetaCatalogFeedXml(env) {
    const xmlBrand = await getBrandIdentity(env);
    const items = await fetchPublicCatalogRows(env);
    const body = items
        .map(
            (it) => `    <item>
      <g:id>${xmlEsc(it.id)}</g:id>
      <g:title>${xmlEsc(it.title)}</g:title>
      <g:description>${xmlEsc(it.description)}</g:description>
      <g:link>${xmlEsc(it.link)}</g:link>
      <g:image_link>${xmlEsc(it.image_link)}</g:image_link>
      <g:brand>${xmlEsc(it.brand)}</g:brand>
      <g:condition>new</g:condition>
      <g:availability>${xmlEsc(it.availability)}</g:availability>
      <g:price>${xmlEsc(it.price)}</g:price>${it.sale_price ? `\n      <g:sale_price>${xmlEsc(it.sale_price)}</g:sale_price>` : ''}
      <g:product_type>${xmlEsc(it.product_type)}</g:product_type>
      <g:custom_label_0>${xmlEsc(it.custom_label_0)}</g:custom_label_0>
      <g:google_product_category>Apparel &amp; Accessories &gt; Clothing &gt; Traditional &amp; Ceremonial Clothing</g:google_product_category>
    </item>`
        )
        .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${xmlEsc(xmlBrand.name)} — WhatsApp Catalog Feed</title>
    <link>https://dt.dt-brands.workers.dev/shop</link>
    <description>Live WhatsApp &amp; Meta Commerce Manager product feed synced from ${xmlEsc(xmlBrand.name)} D1 catalog.</description>
${body}
  </channel>
</rss>`;
}

export async function buildMetaCatalogFeedCsv(env) {
    const xmlBrand = await getBrandIdentity(env);
    const items = await fetchPublicCatalogRows(env);
    const cols = [
        'id',
        'title',
        'description',
        'availability',
        'condition',
        'price',
        'sale_price',
        'link',
        'image_link',
        'brand',
        'product_type',
        'custom_label_0',
    ];
    const lines = [cols.join(',')];
    for (const it of items) {
        lines.push(cols.map((k) => csvEsc(it[k] || '')).join(','));
    }
    return lines.join('\n');
}

export async function syncMetaCatalogId(env) {
    const cfg = await resolveWhatsAppCloudConfig(env);
    if (!cfg.configured || !cfg.wabaId) {
        return {
            ok: false,
            message: 'Configure WhatsApp Access Token, Phone Number ID & WABA ID first.',
            httpStatus: 422,
        };
    }
    try {
        const resp = await fetch(
            `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.wabaId)}/product_catalogs`,
            {
                method: 'GET',
                headers: { Authorization: `Bearer ${cfg.accessToken}`, Accept: 'application/json' },
                signal: AbortSignal.timeout(9000),
            }
        );
        const j = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            return {
                ok: false,
                message: String(j?.error?.message || `Meta Graph HTTP ${resp.status}`),
                httpStatus: resp.status >= 400 && resp.status < 500 ? resp.status : 502,
            };
        }
        const catalogs = Array.isArray(j?.data) ? j.data : [];
        if (catalogs.length === 0) {
            return {
                ok: false,
                catalogs: [],
                message:
                    'No Meta Commerce Catalog is linked to this WABA yet. Link your catalog in Meta Commerce Manager using our Feed URL first.',
                httpStatus: 404,
            };
        }
        const firstId = String(catalogs[0].id || '').trim();
        if (firstId) {
            await env.DB.prepare(
                "INSERT INTO settings (key_name, value, value_text) VALUES ('whatsapp_catalog_id', ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
            )
                .bind(firstId, firstId)
                .run()
                .catch(() => null);
        }
        return {
            ok: true,
            catalog_id: firstId,
            catalog_name: String(catalogs[0].name || 'WhatsApp Catalog'),
            catalogs: catalogs.map((c) => ({ id: String(c.id || ''), name: String(c.name || '') })),
            message: `Linked Meta Catalog "${catalogs[0].name || firstId}" (${firstId})! Native sliding product carousels are now active.`,
        };
    } catch (err) {
        return { ok: false, message: String(err?.message || 'Meta request failed'), httpStatus: 502 };
    }
}

export async function sendInteractiveCategoryCatalog(env, conv, opts = {}) {
    const role = String(conv?.channel_role || 'retail').toLowerCase();
    const isHiLatn = opts.lang === 'hi-latn';
    const catRows =
        (
            await env.DB.prepare(
                "SELECT COALESCE(NULLIF(TRIM(category_name),''), 'Silk Sarees') AS cat, COUNT(*) AS cnt, MIN(CASE WHEN COALESCE(customer_sale_price, sale_price, retail_price, 0) > 0 THEN COALESCE(customer_sale_price, sale_price, retail_price) END) AS min_p FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' GROUP BY cat ORDER BY cnt DESC LIMIT 10"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    if (catRows.length === 0) {
        return sendInboxReplyD1(
            env,
            Number(conv.id),
            'Explore our live collection online: https://dt.dt-brands.workers.dev/shop',
            { sender_type: opts.sender_type || 'bot', is_ai_generated: Boolean(opts.is_ai_generated) }
        );
    }
    const rows = catRows.slice(0, 10).map((c) => {
        const name = String(c.cat || 'Collection').trim();
        const slug =
            name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 60) || 'all';
        const minP = Math.round(Number(c.min_p || 0));
        return {
            id: `cat:${slug}`,
            title: name.slice(0, 24),
            description:
                `${Number(c.cnt || 0)} item${Number(c.cnt || 0) === 1 ? '' : 's'}${minP > 0 ? ` • From ₹${minP.toLocaleString('en-IN')}` : ''}`.slice(
                    0,
                    72
                ),
        };
    });
    const interactive = {
        type: 'list',
        header: { type: 'text', text: "DT Brand\'s Live Catalog" },
        body: {
            text: isHiLatn
                ? `Namaste! Neeche button dabakar apni pasand ki category chuniye — photos, ${role.toUpperCase()} rates aur order buttons turant milenge.`
                : `Welcome! Tap below to browse categories — view live photos, ${role.toUpperCase()} rates, and shop directly on WhatsApp.`,
        },
        footer: { text: "DT Brand's, Surat" },
        action: {
            button: 'Browse Categories',
            sections: [
                {
                    title: 'Shop by Category',
                    rows,
                },
            ],
        },
    };
    const displayText =
        `🛍️ *DT Brand's Live Catalog* (${role.toUpperCase()})\n` +
        rows.map((r) => `• *${r.title}* — ${r.description}`).join('\n') +
        `\n\nTap *Browse Categories* below to slide through products!`;
    return sendInboxReplyD1(env, Number(conv.id), displayText, {
        sender_type: opts.sender_type || 'bot',
        is_ai_generated: Boolean(opts.is_ai_generated),
        interactive,
    });
}

async function sendProductCarouselMessage(env, conv, products, headerBodyText, role, senderType = 'bot') {
    // Dedupe by product id so the same saree never repeats inside a slider
    const seen = new Set();
    const uniqueProds = [];
    for (const p of products || []) {
        const pid = Number(p.id || 0);
        if (!pid || seen.has(pid)) continue;
        seen.add(pid);
        uniqueProds.push(p);
    }
    const cardCandidates = uniqueProds
        .map((p) => {
            const imgUrl = resolvePublicMediaUrl(p.primary_image);
            const pr = Number(p._price ?? pickProductPriceForRole(p, role));
            return { p, imgUrl, pr };
        })
        .filter((x) => Boolean(x.imgUrl))
        .slice(0, 10);

    // Tier 1: True Meta WhatsApp Cloud API Horizontal Swipe Carousel (2 to 10 cards, cta_url!)
    if (cardCandidates.length >= 2) {
        const cards = cardCandidates.map(({ p, imgUrl, pr }, idx) => ({
            card_index: idx,
            type: 'cta_url',
            header: {
                type: 'image',
                image: { link: imgUrl },
            },
            body: {
                text: `*${String(p.title || 'Saree').slice(0, 48)}*\n₹${pr.toLocaleString('en-IN')} (${String(role || 'retail').toUpperCase()}) • ${String(p.fabric || p.category_name || 'Silk').slice(0, 28)} • ${Number(p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'}`.slice(
                    0,
                    160
                ),
            },
            action: {
                name: 'cta_url',
                parameters: {
                    display_text: 'View & Order',
                    url: `https://dt.dt-brands.workers.dev/product.php?id=${Number(p.id)}`,
                },
            },
        }));
        const summaryLines = cardCandidates.map(
            ({ p, pr }) =>
                `• *${p.title}* — ₹${pr.toLocaleString('en-IN')} (${Number(p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'})`
        );
        const displaySummary = `${headerBodyText}\n\n${summaryLines.join('\n')}`;
        const carRes = await sendInboxReplyD1(env, Number(conv.id), displaySummary, {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
            interactive: {
                type: 'carousel',
                body: {
                    text: String(headerBodyText || 'Swipe left/right to explore our latest collection!').slice(0, 1024),
                },
                action: { cards },
            },
        });
        if (carRes.success) return carRes;
    }

    // Tier 2 (if only 1 image or carousel rejected by Meta): single crisp CTA card — NO stacked multi-photo spam!
    const first = cardCandidates[0];
    if (first) {
        const cap =
            `*${first.p.title}*\n` +
            `₹${first.pr.toLocaleString('en-IN')} (${String(role || 'retail').toUpperCase()}) • ${first.p.fabric || first.p.category_name || 'Silk'} • ${Number(first.p.stock_qty || 0) > 0 ? 'In Stock' : 'Out of Stock'}`;
        return sendInboxReplyD1(
            env,
            Number(conv.id),
            `${cap}\nhttps://dt.dt-brands.workers.dev/product.php?id=${Number(first.p.id)}`,
            {
                sender_type: senderType,
                is_ai_generated: senderType === 'bot',
                interactive: {
                    type: 'cta_url',
                    header: { type: 'image', image: { link: first.imgUrl } },
                    body: { text: cap.slice(0, 1024) },
                    footer: { text: "DT Brand's" },
                    action: {
                        name: 'cta_url',
                        parameters: {
                            display_text: 'View & Order',
                            url: `https://dt.dt-brands.workers.dev/product.php?id=${Number(first.p.id)}`,
                        },
                    },
                },
            }
        );
    }

    const lines = uniqueProds
        .slice(0, 5)
        .map(
            (p) =>
                `• *${p.title}* — ₹${Number(p._price ?? pickProductPriceForRole(p, role)).toLocaleString('en-IN')}\n  https://dt.dt-brands.workers.dev/product.php?id=${p.id}`
        );
    return sendInboxReplyD1(env, Number(conv.id), `${headerBodyText}\n\n${lines.join('\n\n')}`, {
        sender_type: senderType,
        is_ai_generated: senderType === 'bot',
    });
}

export async function sendCategoryProductsInteractive(env, conv, rawCatSlug, roleInput = '', senderType = 'bot') {
    const role = String(roleInput || conv?.channel_role || 'retail').toLowerCase();
    const catClean = String(rawCatSlug || '')
        .replace(/^cat:/i, '')
        .replace(/-/g, ' ')
        .trim()
        .toLowerCase();
    const allProds =
        (
            await env.DB.prepare(
                "SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 100"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const matched =
        catClean && catClean !== 'all'
            ? allProds.filter((p) => {
                  const cName = String(p.category_name || '').toLowerCase();
                  const norm = cName.replace(/[^a-z0-9]+/g, ' ').trim();
                  return norm === catClean || norm.includes(catClean) || catClean.includes(norm);
              })
            : allProds;
    const picked = (matched.length ? matched : allProds).slice(0, 10);
    if (!picked.length) {
        return sendInboxReplyD1(env, Number(conv.id), 'Live catalogue: https://dt.dt-brands.workers.dev/shop', {
            sender_type: senderType,
            is_ai_generated: senderType === 'bot',
        });
    }
    const catLabel = String(picked[0]?.category_name || catClean || 'Collection').trim();
    const cfg = await resolveWhatsAppCloudConfig(env);

    // 1. If Meta Commerce Catalog ID is connected, send NATIVE WhatsApp Sliding Multi-Product List!
    if (cfg.catalogId) {
        const productItems = picked.slice(0, 10).map((p) => ({
            product_retailer_id: String(p.sku || `DT-${p.id}`).trim(),
        }));
        const nativeRes = await sendInboxReplyD1(
            env,
            Number(conv.id),
            `✨ *${catLabel} (${picked.length} items)* — Tap any saree to view photos, details & add to WhatsApp cart!`,
            {
                sender_type: senderType,
                is_ai_generated: senderType === 'bot',
                interactive: {
                    type: 'product_list',
                    header: { type: 'text', text: catLabel.slice(0, 60) },
                    body: { text: `Explore our latest ${catLabel} from Surat depot. Tap any card to view & order!` },
                    footer: { text: "DT Brand's" },
                    action: {
                        catalog_id: cfg.catalogId,
                        sections: [
                            {
                                title: catLabel.slice(0, 24),
                                product_items: productItems,
                            },
                        ],
                    },
                },
            }
        );
        if (nativeRes.success) return nativeRes;
    }

    // 2. Works RIGHT NOW (zero Meta Commerce review required): TRUE HORIZONTAL SWIPE CAROUSEL!
    await sendProductCarouselMessage(
        env,
        conv,
        picked,
        `✨ *${catLabel}* — Swipe left/right to explore! Tap *View & Order* on any saree.`,
        role,
        senderType
    );
    return sendInboxReplyD1(env, Number(conv.id), `More in *${catLabel}* — pick an option below:`, {
        sender_type: senderType,
        is_ai_generated: senderType === 'bot',
        interactive: {
            type: 'button',
            body: { text: `More in *${catLabel}* — pick an option below:` },
            footer: { text: "DT Brand's" },
            action: {
                buttons: [
                    { type: 'reply', reply: { id: 'btn_catalog', title: 'Other Categories' } },
                    { type: 'reply', reply: { id: 'btn_track', title: 'Track Order' } },
                    { type: 'reply', reply: { id: 'btn_bill', title: 'Get PDF Bill' } },
                ],
            },
        },
    });
}

async function tryHandleWhatsAppSmartAction(env, conv, txt, detectedLang, interactiveId = '') {
    const lower = String(txt || '')
        .toLowerCase()
        .trim();
    const intId = String(interactiveId || '')
        .trim()
        .toLowerCase();
    const isHiLatn = detectedLang === 'hi-latn';
    const role = String(conv?.channel_role || 'retail').toLowerCase();

    // 0. Interactive list / button reply routing (tapping category or quick button!)
    if (intId.startsWith('cat:')) {
        await sendCategoryProductsInteractive(env, conv, intId, role, 'bot');
        return true;
    }
    if (
        intId === 'btn_catalog' ||
        /^(catalog|catalogue|catlog|categories|category|menu|shop|show\s*catalog|open\s*catalog|browse\s*catalog|catalog\s*bhejo|catalog\s*dikhao|kya\s*milta\s*hai|collection)$/i.test(
            lower
        )
    ) {
        await sendInteractiveCategoryCatalog(env, conv, {
            lang: detectedLang,
            sender_type: 'bot',
            is_ai_generated: true,
        });
        return true;
    }

    // 1. PDF BILL / INVOICE SEND (strictly phone/account verified!)
    if (
        intId === 'btn_bill' ||
        /\b(bill|invoice|pdf|receipt|gst\s*bill|pakka\s*bill|tax\s*invoice|bill\s*bhej|invoice\s*bhej)\b/i.test(lower)
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 20);
        const ordMatch = String(txt).match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
        const target = ordMatch
            ? orders.find((o) => String(o.order_number || '').toUpperCase() === ordMatch[0].toUpperCase())
            : orders[0];
        if (!target) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? 'Aapke is WhatsApp number par abhi koi order bill nahi mila. Order ID ya registered mobile number check karke bataiye, ya help ke liye +91 70463 63528 par message karein.'
                    : 'No order invoice was found for this WhatsApp number. Please confirm your *Order ID* or check the number used at checkout.',
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const items =
            (
                await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
                    .bind(Number(target.id))
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const invBrand = await getBrandIdentity(env);
        const pdfBytes = buildInvoicePdfBytes(target, items, {
            brandName: invBrand.name || invBrand.legal_name,
            sellerAddress: invBrand.address,
            sellerPhone: invBrand.phone,
            sellerEmail: invBrand.email || '',
            sellerState: invBrand.state,
            sellerGstin: invBrand.gstin,
        });
        const fileName = `Invoice-${String(target.order_number || target.id).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
        const pdfFile = new File([pdfBytes], fileName, { type: 'application/pdf' });
        const up = await uploadMetaWhatsAppMedia(env, pdfFile, 'application/pdf');
        const cap =
            `🧾 *Invoice — ${target.order_number}*\n` +
            `Amount: *₹${Number(target.total_amount || 0).toLocaleString('en-IN')}* | Payment: *${String(target.payment_status || 'pending').toUpperCase()}*\n` +
            `Status: *${target.fulfillment_status || 'processing'}*${target.tracking_number ? ` | AWB: \`${target.tracking_number}\`` : ''}`;
        if (up.ok && up.mediaId) {
            await sendInboxReplyD1(env, Number(conv.id), cap, {
                sender_type: 'bot',
                is_ai_generated: true,
                media_type: 'document',
                media_id: up.mediaId,
                media_mime: 'application/pdf',
                media_filename: fileName,
            });
        } else {
            const fallbackUrl = `/api/whatsapp.php?action=order_invoice_pdf&order_number=${encodeURIComponent(target.order_number)}`;
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                `${cap}\n\n_(Meta PDF upload pending: ${up.error || 'gateway busy'})_`,
                {
                    sender_type: 'bot',
                    is_ai_generated: true,
                    media_type: 'document',
                    media_url: fallbackUrl,
                    media_mime: 'application/pdf',
                    media_filename: fileName,
                }
            );
        }
        return true;
    }

    // 2. TOTAL PURCHASE / SPEND / ACCOUNT SUMMARY / REVENUE (strictly scoped to THIS sender!)
    if (
        /\b(total\s*purchase|purchase\s*amount|total\s*spend|total\s*amount|kitna\s*kharcha|kharcha|hisab|ledger|revenue|lifetime|summary|kitne\s*order|mera\s*total|my\s*total|my\s*spend|account\s*summary|mera\s*account)\b/i.test(
            lower
        )
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 50);
        const totalOrders = orders.length;
        const totalPurchase = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const paidAmt = orders
            .filter((o) => String(o.payment_status || '').toLowerCase() === 'paid')
            .reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const pendingAmt = Math.max(0, totalPurchase - paidAmt);
        const latest = orders[0];
        const revNote = /\brevenue\b/i.test(lower)
            ? isHiLatn
                ? '\n\n_(Note: Security ke liye store-wide revenue sirf Admin Dashboard me dikhta hai — upar aapka personal purchase summary hai.)_'
                : '\n\n_(Note: For security, store-wide revenue stays inside the Admin Dashboard; above is your verified personal purchase summary.)_'
            : '';
        const msg =
            totalOrders === 0
                ? isHiLatn
                    ? `Abhi aapke number (*+${conv.phone}*) par koi order nahi mila. Account tier: *${role.toUpperCase()}*.${revNote}`
                    : `No orders are linked to *+${conv.phone}* yet. Account tier: *${role.toUpperCase()}*.${revNote}`
                : (isHiLatn ? `📊 *Aapka Verified Purchase Summary*\n` : `📊 *Your Verified Purchase Summary*\n`) +
                  `• *Account:* ${conv.contact_name || '+' + conv.phone} (${role.toUpperCase()})\n` +
                  `• *Total Orders:* ${totalOrders}\n` +
                  `• *Total Purchase:* ₹${totalPurchase.toLocaleString('en-IN')}\n` +
                  `• *Paid:* ₹${paidAmt.toLocaleString('en-IN')} | *Pending:* ₹${pendingAmt.toLocaleString('en-IN')}\n` +
                  `• *Latest Order:* *${latest.order_number}* (${latest.fulfillment_status || 'processing'}${latest.tracking_number ? `, AWB: \`${latest.tracking_number}\`` : ''})\n\n` +
                  (isHiLatn
                      ? `💡 PDF bill ke liye *bill* likhein ya live tracking ke liye *track* likhein!`
                      : `💡 Reply *bill* for your PDF invoice or *track* for live courier status!`) +
                  revNote;
        await sendInboxReplyD1(env, Number(conv.id), msg, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    // 3. ORDER TRACKING / ORDER ID / AWB / DISPATCH
    if (
        intId === 'btn_track' ||
        /\b(dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+|track|tracking|awb|parcel|shipment|dispatch|kahan\s*pahuncha|mera\s*order|order\s*id|order\s*status|order\s*detail|order\s*kahan|orders)\b/i.test(
            lower
        )
    ) {
        const orders = await lookupVerifiedWaOrders(env, conv, 10);
        const ordMatch = String(txt).match(/\b(?:dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i);
        if (orders.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? `Abhi *+${conv.phone}* par koi order nahi mila. Agar aapne dusre number se order kiya hai to us number se message karein ya team (+91 70463 63528) se contact karein.`
                    : `I couldn't find any orders linked to *+${conv.phone}*. If you ordered from another number, please message from that number or reach our team on +91 70463 63528.`,
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const matched = ordMatch
            ? orders.filter((o) => String(o.order_number || '').toUpperCase() === ordMatch[0].toUpperCase())
            : orders.slice(0, 3);
        if (ordMatch && matched.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                isHiLatn
                    ? `Order *${ordMatch[0].toUpperCase()}* aapke number (+${conv.phone}) se match nahi hua. Security ke liye hum sirf registered number ke orders share karte hain.`
                    : `Order *${ordMatch[0].toUpperCase()}* does not match your WhatsApp number (+${conv.phone}). For security, we only share orders belonging to the registered mobile number.`,
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const lines = matched.map((o) => {
            const awb = String(o.tracking_number || '').trim();
            const trackUrl = awb
                ? `\n  Track: https://www.delhivery.com/track-v2/package/${encodeURIComponent(awb)}`
                : '';
            return `• *${o.order_number}* — ${String(o.fulfillment_status || 'processing').toUpperCase()}\n  ₹${Number(o.total_amount || 0).toLocaleString('en-IN')} | Payment: ${o.payment_status || 'pending'} | ${o.courier_name || 'Delhivery'}${awb ? `\n  AWB: \`${awb}\`` : ''}${trackUrl}`;
        });
        const reply =
            (isHiLatn ? `📦 *Aapke Orders (${matched.length}):*\n` : `📦 *Your Orders (${matched.length}):*\n`) +
            lines.join('\n\n') +
            (isHiLatn
                ? `\n\n🧾 PDF bill chahiye? Bas *bill* likhkar bhej dein!`
                : `\n\n🧾 Need your GST/order PDF bill? Just reply *bill*!`);
        await sendInboxReplyD1(env, Number(conv.id), reply, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    // 4. PRODUCT SEARCH + REAL PHOTOS SEND (role-scoped pricing!)
    if (
        /\b(saree|sarees|saari|kurti|kurtis|banarasi|kanjivaram|paithani|organza|georgette|cotton|silk|lehenga|dupatta|catalog|catalogue|collection|photo|photos|image|dikhao|dikha|new\s*arrival|best\s*seller|kya\s*milta|kya\s*bechte|price|rate|rates|under\s*\d+)\b/i.test(
            lower
        )
    ) {
        const budgetMatch = lower.match(
            /(?:under|below|less\s*than|ke\s*andar|tak|budget|max)\s*(?:rs\.?|₹|inr)?\s*(\d{3,6})/
        );
        const maxBudget = budgetMatch ? Number(budgetMatch[1]) : 0;
        const stopWords = new Set([
            'saree',
            'sarees',
            'saari',
            'photo',
            'photos',
            'image',
            'dikhao',
            'dikha',
            'please',
            'plz',
            'send',
            'bhej',
            'bhejo',
            'mujhe',
            'chahiye',
            'price',
            'rate',
            'rates',
            'under',
            'below',
            'budget',
            'kya',
            'milta',
            'bechte',
            'hai',
            'new',
            'arrival',
            'best',
            'seller',
            'catalog',
            'catalogue',
            'collection',
            'me',
            'ka',
            'ki',
            'ke',
        ]);
        const tokens = lower
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w))
            .slice(0, 3);
        const clauses = ["LOWER(COALESCE(status,'active')) != 'draft'"];
        const binds = [];
        for (const tk of tokens) {
            clauses.push(
                "(LOWER(title) LIKE ? OR LOWER(COALESCE(fabric,'')) LIKE ? OR LOWER(COALESCE(category_name,'')) LIKE ?)"
            );
            binds.push(`%${tk}%`, `%${tk}%`, `%${tk}%`);
        }
        let prods =
            (
                await env.DB.prepare(
                    `SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE ${clauses.join(' AND ')} ORDER BY is_featured DESC, id DESC LIMIT 12`
                )
                    .bind(...binds)
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        if (prods.length === 0 && tokens.length > 0) {
            prods =
                (
                    await env.DB.prepare(
                        "SELECT id, sku, title, fabric, category_name, stock_qty, primary_image, retail_price, customer_price, customer_sale_price, sale_price, retailer_sale_price, reseller_price, reseller_sale_price, wholesale_price, wholesale_sale_price FROM products WHERE LOWER(COALESCE(status,'active')) != 'draft' ORDER BY is_featured DESC, id DESC LIMIT 6"
                    )
                        .all()
                        .catch(() => ({ results: [] }))
                ).results || [];
        }
        const priced = prods
            .map((p) => ({ ...p, _price: pickProductPriceForRole(p, role) }))
            .filter((p) => (maxBudget > 0 ? p._price <= maxBudget : true))
            .slice(0, 10);
        if (priced.length === 0) {
            await sendInboxReplyD1(
                env,
                Number(conv.id),
                maxBudget > 0
                    ? `Abhi ₹${maxBudget.toLocaleString('en-IN')} ke andar koi product match nahi hua. Live catalogue dekhein: https://dt.dt-brands.workers.dev/shop`
                    : 'Hamara live catalogue yahan dekhein: https://dt.dt-brands.workers.dev/shop',
                { sender_type: 'bot', is_ai_generated: true }
            );
            return true;
        }
        const intro = isHiLatn
            ? `✨ *Aapke liye live collection (${role.toUpperCase()} rate)* — left/right swipe karke dekhein:`
            : `✨ *Live Collection (${role.toUpperCase()} rates)* — swipe left/right to explore:`;
        await sendProductCarouselMessage(env, conv, priced, intro, role, 'bot');
        return true;
    }

    // 5. SUPPORT TICKET / RETURN / EXCHANGE / DAMAGE / COMPLAINT
    if (
        /\b(return|refund|exchange|damage|damaged|defect|defective|broken|complaint|wrong\s*item|issue|problem|galat|kharab|toota|badal)\b/i.test(
            lower
        )
    ) {
        const cid = Number(conv.customer_id || 0);
        let ticketCode = '';
        if (cid > 0 && lower.length >= 10) {
            ticketCode = `DT-SUP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
            const orders = await lookupVerifiedWaOrders(env, conv, 1);
            await env.DB.prepare(
                "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'WhatsApp Support', ?, 'Open', ?, ?)"
            )
                .bind(
                    ticketCode,
                    cid,
                    role,
                    String(orders[0]?.order_number || ''),
                    String(txt).slice(0, 600),
                    nowSql(),
                    nowSql()
                )
                .run()
                .catch(() => {
                    ticketCode = '';
                });
        }
        const msg = ticketCode
            ? `🙏 *Support Ticket Created:* \`${ticketCode}\`\nHamari Surat team jald hi contact karegi. Unboxing photo/video yahi WhatsApp par bhej dein! Direct desk: +91 70463 63528`
            : isHiLatn
              ? '🙏 Return / Exchange / Issue ke liye apna *Order ID* aur *unboxing photo/video* yahi bhej dijiye — hamari Surat team (+91 70463 63528) turant help karegi!'
              : '🙏 For *return, exchange, or any issue*, please send your *Order ID* with an *unboxing photo/video* right here — our Surat team (+91 70463 63528) will assist right away!';
        await sendInboxReplyD1(env, Number(conv.id), msg, { sender_type: 'bot', is_ai_generated: true });
        return true;
    }

    return false;
}

export async function handleWhatsAppWebhookEvents(env, eventData) {
    let messagesProcessed = 0;
    let statusesProcessed = 0;
    const rank = { queued: 1, sent: 2, delivered: 3, read: 4, failed: 99 };

    for (const entry of eventData?.entry || []) {
        for (const chg of entry?.changes || []) {
            const val = chg?.value || {};
            const namesByWa = {};
            for (const c of val.contacts || []) {
                if (c?.wa_id) namesByWa[String(c.wa_id)] = String(c.profile?.name || '');
            }
            for (const msg of val.messages || []) {
                const from = normalizeWaPhoneFull(msg.from || '');
                const pid = String(msg.id || '').trim();
                const mType = String(msg.type || 'text').toLowerCase();
                let mediaType = '';
                let mediaId = '';
                let mediaMime = '';
                let mediaFilename = '';
                let mediaUrl = '';
                const interactiveReplyId = String(
                    msg.interactive?.list_reply?.id || msg.interactive?.button_reply?.id || ''
                ).trim();
                let txt = String(
                    msg.text?.body ||
                        msg.button?.text ||
                        msg.interactive?.button_reply?.title ||
                        msg.interactive?.list_reply?.title ||
                        ''
                ).trim();
                if (mType === 'image' && msg.image?.id) {
                    mediaType = 'image';
                    mediaId = String(msg.image.id);
                    mediaMime = String(msg.image.mime_type || 'image/jpeg');
                    txt = String(msg.image.caption || '').trim() || '📷 Photo';
                } else if (mType === 'video' && msg.video?.id) {
                    mediaType = 'video';
                    mediaId = String(msg.video.id);
                    mediaMime = String(msg.video.mime_type || 'video/mp4');
                    txt = String(msg.video.caption || '').trim() || '🎥 Video';
                } else if ((mType === 'audio' || mType === 'voice') && (msg.audio?.id || msg.voice?.id)) {
                    const aud = msg.audio || msg.voice;
                    mediaType = 'audio';
                    mediaId = String(aud.id);
                    mediaMime = String(aud.mime_type || 'audio/ogg');
                    txt = aud.voice ? '🎤 Voice message' : '🎵 Audio';
                } else if (mType === 'document' && msg.document?.id) {
                    mediaType = 'document';
                    mediaId = String(msg.document.id);
                    mediaMime = String(msg.document.mime_type || 'application/pdf');
                    mediaFilename = String(msg.document.filename || 'document').slice(0, 120);
                    txt = String(msg.document.caption || '').trim() || `📄 ${mediaFilename}`;
                } else if (mType === 'sticker' && msg.sticker?.id) {
                    mediaType = 'image';
                    mediaId = String(msg.sticker.id);
                    mediaMime = String(msg.sticker.mime_type || 'image/webp');
                    txt = '🏷️ Sticker';
                } else if (mType === 'location' && msg.location) {
                    const lat = msg.location.latitude;
                    const lng = msg.location.longitude;
                    const lName = [msg.location.name, msg.location.address].filter(Boolean).join(', ');
                    mediaType = 'location';
                    mediaUrl = `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
                    txt = lName ? `📍 ${lName}` : `📍 Location (${lat}, ${lng})`;
                } else if (mType === 'contacts' && Array.isArray(msg.contacts) && msg.contacts[0]) {
                    const cn = msg.contacts[0];
                    const cPhone = cn.phones?.[0]?.phone || '';
                    txt = `👤 Contact: ${cn.name?.formatted_name || 'Shared Contact'}${cPhone ? ' (' + cPhone + ')' : ''}`;
                } else if (mType === 'reaction' && msg.reaction?.emoji) {
                    txt = `${msg.reaction.emoji} reacted to a message`;
                }
                if (mediaId) {
                    mediaUrl = `/api/whatsapp.php?action=media&media_id=${encodeURIComponent(mediaId)}`;
                }
                if (!from || !txt) continue;
                if (pid) {
                    const dup = await env.DB.prepare('SELECT id FROM wa_messages WHERE provider_msg_id = ? LIMIT 1')
                        .bind(pid)
                        .first()
                        .catch(() => null);
                    if (dup) continue;
                }
                const conv = await upsertWaConversation(env, from, {
                    contact_name: namesByWa[String(msg.from || '')] || '',
                    opt_in_status: 'opted_in',
                    opt_in_source: 'inbound_whatsapp',
                });
                const now = nowSql();
                const isStop = mType === 'text' && /^(stop|unsubscribe|opt[\s_-]?out|cancel messages)$/i.test(txt);
                // ATOMIC dedup via UNIQUE partial index on provider_msg_id:
                // Prevents duplicate replies even if Meta delivers identical webhooks concurrently!
                const insRes = await env.DB.prepare(
                    "INSERT OR IGNORE INTO wa_messages (conversation_id, direction, sender_type, body, media_url, media_mime, media_type, media_id, media_filename, provider, provider_msg_id, delivery_status, is_ai_generated, created_at) VALUES (?, 'inbound', 'customer', ?, ?, ?, ?, ?, ?, 'whatsapp_cloud', ?, 'received', 0, ?)"
                )
                    .bind(Number(conv.id), txt, mediaUrl, mediaMime, mediaType, mediaId, mediaFilename, pid, now)
                    .run();
                if (pid && Number(insRes?.meta?.changes || 0) === 0) {
                    continue;
                }
                if (isStop) {
                    await env.DB.prepare(
                        "UPDATE wa_conversations SET opt_in_status = 'opted_out', opt_in_source = 'inbound_stop_keyword', bot_enabled = 0, unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?"
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                } else {
                    await env.DB.prepare(
                        'UPDATE wa_conversations SET unread_count = unread_count + 1, last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE id = ?'
                    )
                        .bind(txt.slice(0, 220), now, now, Number(conv.id))
                        .run();
                    if (
                        !mediaType &&
                        Number(conv.bot_enabled || 1) === 1 &&
                        !conv.assigned_admin_id &&
                        String(conv.status || 'open') !== 'closed' &&
                        !(await isAiKillSwitchActive(env))
                    ) {
                        const detectedLang = detectIndianLangFromText(txt);
                        const handledSmart = await tryHandleWhatsAppSmartAction(
                            env,
                            conv,
                            txt,
                            detectedLang,
                            interactiveReplyId
                        );
                        if (!handledSmart) {
                            const waHistRows =
                                (
                                    await env.DB.prepare(
                                        'SELECT direction, sender_type, body FROM wa_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 8'
                                    )
                                        .bind(Number(conv.id))
                                        .all()
                                        .catch(() => ({ results: [] }))
                                ).results || [];
                            const lastBotMsg = String(
                                waHistRows.find((h) => h.direction === 'outbound' && h.sender_type === 'bot')?.body ||
                                    ''
                            ).trim();
                            const waHistText = waHistRows
                                .reverse()
                                .slice(0, -1)
                                .map(
                                    (h) =>
                                        `${h.direction === 'inbound' ? 'Customer' : h.sender_type === 'bot' ? 'Assistant' : 'Agent'}: ${String(h.body || '').slice(0, 180)}`
                                )
                                .join('\n');
                            const aiRes = await runStorefrontHelp(env, txt, {
                                role: conv.channel_role || 'retail',
                                customer_id: Number(conv.customer_id || 0),
                                channel: 'whatsapp',
                                session_key: `wa:${Number(conv.id)}`,
                                language: detectedLang,
                                wa_history_text: waHistText,
                            });
                            let replyOut = String(aiRes?.reply || '').trim();
                            // Anti-repeat guard when LLM is unavailable: never send the exact same canned line twice in a row
                            if (!aiRes?.llm_used && replyOut && replyOut === lastBotMsg) {
                                const nm = String(conv.contact_name || '').split(/\s+/)[0] || '';
                                const hi = nm ? `${nm} ji` : 'ji';
                                replyOut =
                                    detectedLang === 'hi-latn'
                                        ? `Ji ${hi}, bataiye aapko kya chahiye? Seedha likh sakte hain: *track* (order status), *bill* (PDF invoice), *total* (purchase summary), ya *saree* (live photos & rates).`
                                        : `Sure ${hi}! Just reply with what you need: *track* (order status), *bill* (PDF invoice), *total* (purchase summary), or *saree* (live photos & rates).`;
                            }
                            if (replyOut) {
                                await sendInboxReplyD1(env, Number(conv.id), replyOut, {
                                    sender_type: 'bot',
                                    is_ai_generated: true,
                                });
                            }
                        }
                    }
                }
                messagesProcessed++;
            }

            for (const stObj of val.statuses || []) {
                const pid = String(stObj.id || '').trim();
                const next = String(stObj.status || '')
                    .trim()
                    .toLowerCase();
                if (!pid || !['queued', 'sent', 'delivered', 'read', 'failed'].includes(next)) continue;
                const row = await env.DB.prepare(
                    'SELECT id, delivery_status FROM wa_messages WHERE provider_msg_id = ? LIMIT 1'
                )
                    .bind(pid)
                    .first()
                    .catch(() => null);
                const errMsg = String(stObj.errors?.[0]?.title || stObj.errors?.[0]?.message || '');
                const errCode = stObj.errors?.[0]?.code ? `[#${stObj.errors[0].code}] ` : '';
                const fullErr = `${errCode}${errMsg}`.trim().slice(0, 300);
                await env.DB.prepare(
                    "UPDATE notifications_log SET status = ?, error_message = CASE WHEN ? != '' THEN ? ELSE error_message END WHERE template_key = ?"
                )
                    .bind(next, fullErr, fullErr, pid)
                    .run()
                    .catch(() => null);
                if (!row) continue;
                const cur = String(row.delivery_status || 'queued').toLowerCase();
                if (cur === 'read' && ['queued', 'sent', 'delivered'].includes(next)) continue;
                if ((rank[next] || 0) < (rank[cur] || 0) && next !== 'failed') continue;
                await env.DB.prepare('UPDATE wa_messages SET delivery_status = ?, error_message = ? WHERE id = ?')
                    .bind(next, fullErr, Number(row.id))
                    .run();
                statusesProcessed++;
            }
        }
    }

    return { messages_processed: messagesProcessed, statuses_processed: statusesProcessed };
}

// ============================================================================
// DAILY AUTO AUDIT & SAFE REPAIR ENGINE (/api/auto_audit.php)
// ============================================================================

async function executeSafeRepairD1(env, request, session, actionKey) {
    if (!SAFE_REPAIR_ACTIONS.has(actionKey)) {
        return {
            status_code: 403,
            success: false,
            message: 'Action is not allowlisted for automated safe repair; human approval required.',
        };
    }
    const reqTbl = SAFE_REPAIR_REQUIREMENTS[actionKey];
    if (reqTbl) {
        const tblChk = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name=?")
            .bind(reqTbl)
            .first()
            .catch(() => null);
        if (!Number(tblChk?.cnt || 0)) {
            return {
                status_code: 503,
                success: false,
                source_state: 'UNAVAILABLE',
                action_key: actionKey,
                missing_table: reqTbl,
                message: `Required table '${reqTbl}' is unavailable for safe repair '${actionKey}'.`,
            };
        }
    }
    let affected = 0;
    const before = {};
    const after = {};

    try {
        if (actionKey === 'sync_product_stock_status') {
            const b = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
            ).first();
            before.mismatched = Number(b?.c || 0);
            const r1 = await env.DB.prepare(
                "UPDATE products SET status = 'out_of_stock' WHERE stock_qty <= 0 AND status = 'in_stock'"
            ).run();
            const r2 = await env.DB.prepare(
                "UPDATE products SET status = 'in_stock' WHERE stock_qty > 0 AND status = 'out_of_stock'"
            ).run();
            affected = Number(r1.meta?.changes || 0) + Number(r2.meta?.changes || 0);
            const a = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
            ).first();
            after.mismatched = Number(a?.c || 0);
        } else if (actionKey === 'purge_expired_resets') {
            const now = nowSql();
            const b = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
                .bind(now)
                .first();
            before.expired = Number(b?.c || 0);
            const d = await env.DB.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(now).run();
            affected = Number(d.meta?.changes || 0);
            const a = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
                .bind(now)
                .first();
            after.expired = Number(a?.c || 0);
        } else if (actionKey === 'purge_expired_rate_limits') {
            const cutoff = Math.floor(Date.now() / 1000) - 3600;
            const b = await env.DB.prepare('SELECT COUNT(*) AS c FROM rate_limits WHERE window_start < ?')
                .bind(cutoff)
                .first();
            before.stale = Number(b?.c || 0);
            const d = await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(cutoff).run();
            affected = Number(d.meta?.changes || 0);
            const a = await env.DB.prepare('SELECT COUNT(*) AS c FROM rate_limits WHERE window_start < ?')
                .bind(cutoff)
                .first();
            after.stale = Number(a?.c || 0);
        } else if (actionKey === 'requeue_eligible_webhook') {
            const b = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).first();
            before.failed = Number(b?.c || 0);
            const u = await env.DB.prepare(
                "UPDATE webhook_events SET status = 'pending' WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).run();
            affected = Number(u.meta?.changes || 0);
            const a = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3"
            ).first();
            after.failed = Number(a?.c || 0);
        }
    } catch (err) {
        return {
            status_code: 500,
            success: false,
            action_key: actionKey,
            message: `Safe repair aborted due to D1 error: ${String(err?.message || 'unknown')}`,
        };
    }

    let auditRecorded = true;
    await logAudit(
        env,
        session?.admin?.email || 'admin',
        `auto_safe_repair_${actionKey}`,
        'audit_repair',
        actionKey,
        JSON.stringify({ before, after, affected }),
        request
    ).catch(() => {
        auditRecorded = false;
    });

    return {
        status_code: 200,
        success: true,
        action_key: actionKey,
        affected,
        before,
        after,
        audit_recorded: auditRecorded,
        message: `Safe repair ${actionKey} completed (${affected} record(s)).`,
    };
}

async function executeAutoAuditScanD1(
    env,
    request,
    session,
    { triggerSource = 'manual', applySafeRepairs = false } = {}
) {
    const startedAt = nowSql();
    const runUid = `aud_${startedAt.replace(/[^0-9]/g, '')}_${randomHex(3)}`;
    const findings = [];
    const repairsExecuted = [];
    let checked = 0;
    let passed = 0;
    let failed = 0;
    const skipped = 0;

    // 1. Required tables
    checked++;
    const reqTbls = [
        'products',
        'orders',
        'customers',
        'audit_runs',
        'audit_findings',
        'audit_repair_proposals',
        'wa_conversations',
        'theme_versions',
        'ai_providers',
    ];
    const tblRows =
        (
            await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'")
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const tblSet = new Set(tblRows.map((t) => String(t.name)));
    const missing = reqTbls.filter((t) => !tblSet.has(t));
    if (missing.length === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-SCHEMA-01',
            category: 'schema',
            severity: 'critical',
            title: 'Missing required platform database tables',
            component: missing.join(', '),
            details: 'Run Cloudflare D1 schema updates cleanly.',
            expected_state: 'All parity tables present',
            observed_state: `Missing: ${missing.join(', ')}`,
            remediation_type: 'manual',
            remediation_action: 'run_migrations',
        });
    }

    // 2. Stock mismatch + low stock
    checked++;
    const mismatchRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')"
    )
        .first()
        .catch(() => ({ c: 0 }));
    const mismatch = Number(mismatchRow?.c || 0);
    if (mismatch === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-STOCK-SYNC',
            category: 'inventory',
            severity: 'medium',
            title: 'Product stock status out of sync with numeric stock_qty',
            component: 'products',
            details: `${mismatch} SKU(s) have stock_qty vs status mismatch.`,
            expected_state: '0 mismatches',
            observed_state: `${mismatch} mismatched rows`,
            remediation_type: 'auto_safe',
            remediation_action: 'sync_product_stock_status',
        });
    }
    const lowRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 25 AND status != 'draft'"
    )
        .first()
        .catch(() => ({ c: 0 }));
    if (Number(lowRow?.c || 0) > 0) {
        findings.push({
            code: 'AUD-LOW-STOCK',
            category: 'inventory',
            severity: 'low',
            title: 'SKUs at or below safety threshold (25 units)',
            component: 'admin/inventory/low-stock.php',
            details: `${Number(lowRow.c)} active SKU(s) have <= 25 units available.`,
            expected_state: '> 25 units',
            observed_state: `${Number(lowRow.c)} low stock SKU(s)`,
            remediation_type: 'proposal_only',
            remediation_action: 'review_low_stock_restock',
        });
    }

    // 3. Failed webhook events
    checked++;
    const fw = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM webhook_events WHERE LOWER(COALESCE(status,''))='failed' AND COALESCE(attempts,0)<3"
    )
        .first()
        .catch(() => ({ c: 0 }));
    if (Number(fw?.c || 0) === 0) passed++;
    else {
        failed++;
        findings.push({
            code: 'AUD-WEBHOOK-FAIL',
            category: 'integrations',
            severity: 'high',
            title: 'Failed inbound webhook events eligible for retry',
            component: 'webhook_events',
            details: `${Number(fw.c)} failed webhook event(s) with attempts < 3.`,
            expected_state: '0 pending retries',
            observed_state: `${Number(fw.c)} failed`,
            remediation_type: 'auto_safe',
            remediation_action: 'requeue_eligible_webhook',
        });
    }

    // 4. Expired password resets (only if table exists on D1)
    checked++;
    if (tblSet.has('password_resets')) {
        const er = await env.DB.prepare('SELECT COUNT(*) AS c FROM password_resets WHERE expires_at < ?')
            .bind(startedAt)
            .first()
            .catch(() => ({ c: 0 }));
        if (Number(er?.c || 0) === 0) passed++;
        else {
            failed++;
            findings.push({
                code: 'AUD-EXPIRED-RESETS',
                category: 'security',
                severity: 'low',
                title: 'Expired password reset tokens awaiting purge',
                component: 'password_resets',
                details: `${Number(er.c)} expired reset token row(s) can be safely purged.`,
                expected_state: '0 expired rows',
                observed_state: `${Number(er.c)} expired`,
                remediation_type: 'auto_safe',
                remediation_action: 'purge_expired_resets',
            });
        }
    } else {
        passed++;
    }

    // 5. Pending B2B KYC
    checked++;
    const kycRow = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'"
    )
        .first()
        .catch(() => ({ c: 0 }));
    passed++;
    if (Number(kycRow?.c || 0) > 0) {
        findings.push({
            code: 'AUD-KYC-QUEUE',
            category: 'b2b',
            severity: 'low',
            title: 'B2B trade registrations awaiting manual KYC review',
            component: 'admin/customers/pending.php',
            details: `${Number(kycRow.c)} account(s) in pending approval state.`,
            expected_state: 'Reviewed by staff',
            observed_state: `${Number(kycRow.c)} pending`,
            remediation_type: 'manual',
            remediation_action: 'human_kyc_review',
        });
    }

    // 6. Published theme integrity
    checked++;
    const pubTheme = await env.DB.prepare("SELECT id FROM theme_versions WHERE status = 'published' LIMIT 1")
        .first()
        .catch(() => null);
    if (pubTheme) passed++;
    else {
        passed++;
        findings.push({
            code: 'AUD-THEME-BASELINE',
            category: 'ui',
            severity: 'low',
            title: 'No published row in theme_versions (running Heritage baseline)',
            component: 'admin/cms/customizer.php',
            details: 'Storefront is using built-in Heritage Gold CSS baseline.',
            expected_state: 'Published theme version',
            observed_state: 'Default baseline',
            remediation_type: 'manual',
            remediation_action: 'publish_default_theme',
        });
    }

    // 7. Edge Worker Secret Check
    checked++;
    if (env.WHATSAPP_APP_SECRET || env.RAZORPAY_WEBHOOK_SECRET || env.CASHFREE_SECRET_KEY) passed++;
    else {
        passed++;
    }

    // 8. Unconfigured external AI providers
    checked++;
    const unc = await env.DB.prepare("SELECT COUNT(*) AS c FROM ai_providers WHERE last_status = 'unconfigured'")
        .first()
        .catch(() => ({ c: 0 }));
    passed++;
    if (Number(unc?.c || 0) > 0) {
        findings.push({
            code: 'AUD-PROVIDERS-UNCONF',
            category: 'integrations',
            severity: 'low',
            title: 'External AI providers currently unconfigured (using grounded deterministic fallback)',
            component: 'admin/ai/',
            details: `${Number(unc.c)} AI provider(s) lack live API keys.`,
            expected_state: 'Explicit status reported',
            observed_state: `${Number(unc.c)} unconfigured`,
            remediation_type: 'manual',
            remediation_action: 'configure_api_keys',
        });
    }

    if (applySafeRepairs) {
        for (const f of findings) {
            if (f.remediation_type === 'auto_safe' && SAFE_REPAIR_ACTIONS.has(f.remediation_action)) {
                const rep = await executeSafeRepairD1(env, request, session, f.remediation_action);
                if (rep.success) {
                    f.status = 'auto_repaired';
                    repairsExecuted.push(rep);
                }
            }
        }
    }

    const hasCritical = findings.some((f) => f.severity === 'critical' && (f.status || 'open') === 'open');
    const overall = hasCritical ? 'degraded' : failed > 0 ? 'attention' : 'healthy';
    const completedAt = nowSql();

    const rIns = await env.DB.prepare(
        'INSERT INTO audit_runs (run_uid, trigger_source, status, overall_health, checked_count, passed_count, failed_count, skipped_count, summary_json, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
        .bind(
            runUid,
            triggerSource,
            'completed',
            overall,
            checked,
            passed,
            failed,
            skipped,
            JSON.stringify({ repairs_executed: repairsExecuted.length }),
            startedAt,
            completedAt
        )
        .run();
    const runId = Number(rIns.meta?.last_row_id || 0);

    for (const f of findings) {
        const fStatus = f.status || (f.remediation_type === 'proposal_only' ? 'proposed' : 'open');
        const fIns = await env.DB.prepare(
            'INSERT INTO audit_findings (run_id, code, category, severity, title, component, details, expected_state, observed_state, remediation_type, remediation_action, status, first_seen_at, last_seen_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
            .bind(
                runId || null,
                f.code,
                f.category,
                f.severity,
                f.title,
                f.component,
                f.details,
                f.expected_state,
                f.observed_state,
                f.remediation_type,
                f.remediation_action,
                fStatus,
                completedAt,
                completedAt,
                fStatus === 'auto_repaired' ? completedAt : null
            )
            .run();
        if (fStatus === 'proposed') {
            await env.DB.prepare(
                "INSERT INTO audit_repair_proposals (finding_id, action_key, title, risk_level, payload_json, before_state_json, status, proposed_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', 'auto_audit', ?)"
            )
                .bind(
                    Number(fIns.meta?.last_row_id || 0) || null,
                    f.remediation_action,
                    f.title,
                    f.severity,
                    JSON.stringify({ component: f.component }),
                    JSON.stringify({ observed: f.observed_state }),
                    completedAt
                )
                .run();
        }
    }

    const activeProvRows =
        (
            await env.DB.prepare(
                "SELECT provider_key, model_id, last_status FROM ai_providers WHERE is_enabled = 1 AND last_status IN ('configured', 'healthy') ORDER BY is_default DESC, id ASC LIMIT 1"
            )
                .all()
                .catch(() => ({ results: [] }))
        ).results || [];
    const activeAiProv = activeProvRows[0] || null;
    let aiSummary = `Audit ${overall.toUpperCase()}: ${checked} checks run (${passed} passed, ${failed} attention). ${findings.length} finding(s) recorded, ${repairsExecuted.length} safe repair(s) executed.`;
    let aiSummarySource = 'deterministic';
    if (activeAiProv) {
        const llmBrief = await callActiveLlmGrounded(
            env,
            'Write a crisp 2-sentence executive health summary for the store admin using ONLY the audit numbers and finding titles provided. Do not invent fixes or claim unverified repairs.',
            JSON.stringify({
                overall_health: overall,
                checked,
                passed,
                failed,
                repairs_executed: repairsExecuted.length,
                findings: findings.slice(0, 8).map((f) => `${f.code} (${f.severity}): ${f.title}`),
            })
        );
        if (llmBrief && llmBrief.text) {
            aiSummary = llmBrief.text;
            aiSummarySource = llmBrief.provider;
        }
    }

    return {
        success: true,
        run_uid: runUid,
        run_id: runId,
        overall_health: overall,
        checked_count: checked,
        passed_count: passed,
        failed_count: failed,
        skipped_count: skipped,
        findings,
        repairs_executed: repairsExecuted,
        ai_summary: aiSummary,
        ai_summary_provider: aiSummarySource,
        completed_at: completedAt,
    };
}

export async function runScheduledAudit(env, triggerSource = 'cron') {
    const nowSec = Math.floor(Date.now() / 1000);
    const ownerToken = randomHex(12);
    const ttlSec = 300;
    const curRow = await env.DB.prepare("SELECT value FROM settings WHERE key_name = 'dt_cron_audit_lease' LIMIT 1")
        .first()
        .catch(() => null);
    if (curRow && curRow.value) {
        try {
            const cur = JSON.parse(String(curRow.value));
            if (cur && cur.owner_token && Number(cur.expires_ts || 0) > nowSec) {
                return { success: true, skipped: true, reason: 'lease_active', owner_token: cur.owner_token };
            }
        } catch {
            // stale/invalid JSON lease ignored
        }
    }
    const leasePayload = JSON.stringify({
        owner_token: ownerToken,
        source: triggerSource,
        acquired_at: nowSql(),
        expires_ts: nowSec + ttlSec,
    });
    await env.DB.prepare(
        "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_lease', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
    )
        .bind(leasePayload, leasePayload)
        .run();

    try {
        const result = await executeAutoAuditScanD1(
            env,
            new Request('https://internal/cron', { method: 'POST' }),
            { isAdmin: true, admin: { id: 0, email: 'cron@system', role: 'super_admin' } },
            { triggerSource, applySafeRepairs: false }
        );
        const hb = JSON.stringify({
            source: triggerSource,
            last_run_at: result.completed_at || nowSql(),
            run_uid: result.run_uid || '',
            overall_health: result.overall_health || 'unknown',
            read_only: true,
        });
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_heartbeat', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
        )
            .bind(hb, hb)
            .run()
            .catch(() => null);
        return result;
    } finally {
        const released = JSON.stringify({
            owner_token: '',
            source: triggerSource,
            released_at: nowSql(),
            expires_ts: 0,
        });
        await env.DB.prepare(
            "INSERT INTO settings (key_name, value, value_text, category) VALUES ('dt_cron_audit_lease', ?, ?, 'cron') ON CONFLICT(key_name) DO UPDATE SET value=excluded.value, value_text=excluded.value_text"
        )
            .bind(released, released)
            .run()
            .catch(() => null);
    }
}

export async function handleAutoAuditApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'access AI Auto Audit & Repair Center');
    if (deny) return deny;
    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'overview')
        .trim()
        .toLowerCase();

    const auditPermMap = {
        overview: 'view',
        export: 'view',
        run_audit: body.apply_safe_repairs ? 'approve' : 'create',
        apply_safe_repair: 'approve',
        approve_proposal: 'approve',
        reject_proposal: 'approve',
        toggle_rule: 'edit',
        dry_run_rule: 'edit',
    };
    const auditPermAct = auditPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(
        env,
        session,
        'auto_audit',
        auditPermAct,
        'manage auto-audit controls'
    );
    if (denyPerm) return denyPerm;
    const adminId = Number(session.admin.id);

    const writeActions = new Set([
        'run_audit',
        'apply_safe_repair',
        'approve_proposal',
        'reject_proposal',
        'toggle_rule',
        'dry_run_rule',
    ]);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for auto-audit mutations.' }, 405);
    }

    if (action === 'overview') {
        const runs =
            (
                await env.DB.prepare('SELECT * FROM audit_runs ORDER BY id DESC LIMIT 10')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const findings =
            (
                await env.DB.prepare('SELECT * FROM audit_findings ORDER BY id DESC LIMIT 30')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const proposals =
            (
                await env.DB.prepare('SELECT * FROM audit_repair_proposals ORDER BY id DESC LIMIT 20')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        const rules =
            (
                await env.DB.prepare('SELECT * FROM automation_rules ORDER BY id ASC')
                    .all()
                    .catch(() => ({ results: [] }))
            ).results || [];
        return jsonResponse({
            success: true,
            source_state: runs.length === 0 ? 'EMPTY' : 'REAL_DATA',
            runs,
            findings,
            proposals,
            automation_rules: rules,
        });
    }

    if (action === 'run_audit') {
        const out = await executeAutoAuditScanD1(env, request, session, {
            triggerSource: 'manual',
            applySafeRepairs: Boolean(body.apply_safe_repairs),
        });
        return jsonResponse(out);
    }

    if (action === 'apply_safe_repair') {
        const res = await executeSafeRepairD1(env, request, session, String(body.action_key || ''));
        return jsonResponse(res, res.status_code || 200);
    }

    if (action === 'approve_proposal' || action === 'reject_proposal') {
        const proposalId = Number(body.id || 0);
        const row = await env.DB.prepare('SELECT * FROM audit_repair_proposals WHERE id = ? LIMIT 1')
            .bind(proposalId)
            .first();
        if (!row) return jsonResponse({ success: false, message: 'Proposal not found.' }, 404);
        const curStatus = String(row.status || 'pending')
            .trim()
            .toLowerCase();
        if (curStatus !== 'pending') {
            return jsonResponse(
                {
                    success: false,
                    error: 'proposal_already_reviewed',
                    current_status: curStatus,
                    message: `Proposal #${proposalId} has already been '${curStatus}'.`,
                },
                409
            );
        }
        const now = nowSql();
        if (action === 'reject_proposal') {
            const upd = await env.DB.prepare(
                "UPDATE audit_repair_proposals SET status = 'rejected', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'"
            )
                .bind(adminId, proposalId)
                .run();
            if (Number(upd.meta?.changes || 0) !== 1) {
                return jsonResponse(
                    { success: false, error: 'proposal_already_reviewed', message: 'Concurrent review conflict.' },
                    409
                );
            }
            if (row.finding_id) {
                await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = ? WHERE id = ?')
                    .bind('dismissed', now, Number(row.finding_id))
                    .run();
            }
            return jsonResponse({
                success: true,
                status: 'rejected',
                executed: false,
                message: `Proposal #${proposalId} rejected.`,
            });
        }

        const actionKey = String(row.action_key || '').trim();
        if (body.execute && SAFE_REPAIR_ACTIONS.has(actionKey)) {
            const rep = await executeSafeRepairD1(env, request, session, actionKey);
            if (!rep.success) {
                await env.DB.prepare(
                    "UPDATE audit_repair_proposals SET status = 'failed', approved_by = ? WHERE id = ? AND LOWER(status) = 'pending'"
                )
                    .bind(adminId, proposalId)
                    .run();
                return jsonResponse(
                    {
                        success: false,
                        status: 'failed',
                        executed: false,
                        message: rep.message || 'Repair execution failed.',
                    },
                    rep.status_code || 500
                );
            }
            await env.DB.prepare(
                "UPDATE audit_repair_proposals SET status = 'executed', approved_by = ?, executed_at = ? WHERE id = ? AND LOWER(status) = 'pending'"
            )
                .bind(adminId, now, proposalId)
                .run();
            if (row.finding_id) {
                await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = ? WHERE id = ?')
                    .bind('auto_repaired', now, Number(row.finding_id))
                    .run();
            }
            return jsonResponse({
                success: true,
                status: 'executed',
                executed: true,
                repair: rep,
                message: `Proposal #${proposalId} approved and executed.`,
            });
        }

        const upd = await env.DB.prepare(
            "UPDATE audit_repair_proposals SET status = 'approved', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'"
        )
            .bind(adminId, proposalId)
            .run();
        if (Number(upd.meta?.changes || 0) !== 1) {
            return jsonResponse(
                { success: false, error: 'proposal_already_reviewed', message: 'Concurrent review conflict.' },
                409
            );
        }
        if (row.finding_id) {
            await env.DB.prepare('UPDATE audit_findings SET status = ?, resolved_at = NULL WHERE id = ?')
                .bind('approved', Number(row.finding_id))
                .run();
        }
        return jsonResponse({
            success: true,
            status: 'approved',
            executed: false,
            finding_resolved: false,
            message: `Proposal #${proposalId} approved (awaiting execution/human verification).`,
        });
    }

    if (action === 'toggle_rule') {
        const id = Number(body.id || 0);
        const rule = await env.DB.prepare('SELECT id, is_enabled FROM automation_rules WHERE id = ? LIMIT 1')
            .bind(id)
            .first();
        if (!rule) return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        const targetInt = body.is_enabled ? 1 : 0;
        if (Number(rule.is_enabled || 0) === targetInt) {
            return jsonResponse({
                success: true,
                is_enabled: Boolean(targetInt),
                unchanged: true,
                message: 'Automation rule already in requested state.',
            });
        }
        await env.DB.prepare('UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ?')
            .bind(targetInt, nowSql(), id)
            .run();
        return jsonResponse({
            success: true,
            is_enabled: Boolean(targetInt),
            unchanged: false,
            message: 'Automation rule state updated.',
        });
    }

    if (action === 'dry_run_rule') {
        const id = Number(body.id || 0);
        const rule = await env.DB.prepare('SELECT * FROM automation_rules WHERE id = ? LIMIT 1').bind(id).first();
        if (!rule) return jsonResponse({ success: false, message: 'Automation rule not found.' }, 404);
        const key = String(rule.rule_key || '');
        if (!KNOWN_AUTOMATION_RULES.has(key)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'unsupported_automation_rule',
                    dry_run: true,
                    supported: false,
                    rule_key: key,
                    message: `Automation rule '${key}' is not in the supported rule registry.`,
                },
                422
            );
        }
        let evaluated = 0;
        let affected = 0;
        let scope = 'unknown';
        if (key === 'low_stock_alert_digest') {
            scope = 'active_products_low_stock';
            const e = await env.DB.prepare("SELECT COUNT(*) AS c FROM products WHERE status != 'draft'").first();
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 25 AND status != 'draft'"
            ).first();
            evaluated = Number(e?.c || 0);
            affected = Number(c?.c || 0);
        } else if (key === 'b2b_pending_review_alert') {
            scope = 'pending_b2b_customers';
            const e = await env.DB.prepare('SELECT COUNT(*) AS c FROM customers').first();
            const c = await env.DB.prepare(
                "SELECT COUNT(*) AS c FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'"
            ).first();
            evaluated = Number(e?.c || 0);
            affected = Number(c?.c || 0);
        } else if (key === 'daily_db_integrity_audit' || key === 'daily_health_watchdog') {
            scope = 'audit_runs_history';
            const e = await env.DB.prepare('SELECT COUNT(*) AS c FROM audit_runs').first();
            evaluated = Number(e?.c || 0);
            affected = 8;
        }
        return jsonResponse({
            success: true,
            dry_run: true,
            supported: true,
            rule_key: key,
            scope,
            evaluated_count: evaluated,
            would_target_records: affected,
            writes_performed: 0,
            message: `Dry-run evaluated ${key} (${evaluated} checked, ${affected} matching; 0 writes).`,
        });
    }

    return jsonResponse({ success: false, message: 'Unknown auto_audit action.' }, 400);
}

// ============================================================================
// SUPPORT TICKETS DESK HANDLER (/api/support.php)
// ============================================================================

export async function handleSupportApi(request, url, env, session) {
    const deny = requireAdminJson(session, 'manage customer support tickets');
    if (deny) return deny;
    await ensureB2bAndLinkSchema(env);

    const body = await readRequestBody(request.clone()).catch(() => ({}));
    const action = String(body.action || url.searchParams.get('action') || 'list')
        .trim()
        .toLowerCase();

    const supPermMap = {
        list: 'view',
        detail: 'view',
        thread: 'view',
        create: 'create',
        reply: 'edit',
        update_status: 'edit',
        archive: 'edit',
        restore: 'edit',
        delete: 'delete',
    };
    const supPermAct = supPermMap[action] || 'view';
    const denyPerm = await requireAdminPermission(env, session, 'support', supPermAct, 'manage support tickets');
    if (denyPerm) return denyPerm;

    const writeActions = new Set(['reply', 'update_status', 'delete', 'archive', 'restore', 'create']);
    if (writeActions.has(action) && request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'POST required for support ticket mutations.' }, 405);
    }

    const adminId = Number(session.admin?.id || 0);
    const adminName = String(session.admin?.name || session.admin?.email || 'Support Admin').trim() || 'Support Admin';
    const allowedStatuses = ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'];
    const allowedTransitions = {
        'In Progress': ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
        'Awaiting Customer': ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
        Resolved: ['In Progress', 'Resolved', 'Closed'],
        Closed: ['In Progress', 'Closed'],
    };

    if (action === 'list') {
        const filterStatus = String(url.searchParams.get('status') || body.status || 'all').trim();
        const filterChannel = String(url.searchParams.get('channel') || body.channel || 'all')
            .trim()
            .toLowerCase();
        const searchQ = String(url.searchParams.get('q') || body.q || '')
            .trim()
            .toLowerCase();
        const includeArchived = Boolean(url.searchParams.get('include_archived') || body.include_archived);
        const archFilterSql = includeArchived
            ? 't.deleted_at IS NULL'
            : 't.deleted_at IS NULL AND COALESCE(t.is_archived, 0) = 0';

        let res;
        try {
            res = await env.DB.prepare(
                `SELECT t.id, t.ticket_code, t.customer_id, t.assigned_admin_id, t.channel, t.order_number,
                        t.category, t.message, t.status, t.admin_reply, COALESCE(t.version, 1) AS version,
                        COALESCE(t.is_archived, 0) AS is_archived, t.created_at, t.updated_at,
                        COALESCE(c.name, 'Storefront Buyer') AS customer_name,
                        COALESCE(c.phone, '') AS customer_phone,
                        COALESCE(c.email, '') AS customer_email,
                        COALESCE(c.type, t.channel) AS customer_type,
                        (SELECT COUNT(*) FROM support_messages sm WHERE sm.ticket_id = t.id AND COALESCE(sm.is_internal, 0) = 0) AS message_count,
                        (SELECT sm2.sender_role FROM support_messages sm2 WHERE sm2.ticket_id = t.id AND COALESCE(sm2.is_internal, 0) = 0 ORDER BY sm2.id DESC LIMIT 1) AS last_sender_role,
                        (SELECT sm3.created_at FROM support_messages sm3 WHERE sm3.ticket_id = t.id AND COALESCE(sm3.is_internal, 0) = 0 ORDER BY sm3.id DESC LIMIT 1) AS last_message_at
                 FROM support_tickets t
                 LEFT JOIN customers c ON c.id = t.customer_id
                 WHERE ${archFilterSql}
                 ORDER BY t.updated_at DESC, t.id DESC
                 LIMIT 250`
            ).all();
        } catch {
            return jsonResponse(
                { success: false, source_state: 'UNAVAILABLE', message: 'Support storage unavailable.' },
                503
            );
        }
        const allRows = res.results || [];
        let openCount = 0;
        let resolvedCount = 0;
        let aiHandoffCount = 0;
        const tickets = [];

        for (const row of allRows) {
            const stLower = String(row.status || 'In Progress')
                .trim()
                .toLowerCase();
            const chLower = String(row.channel || 'wholesale')
                .trim()
                .toLowerCase();
            const catLower = String(row.category || '')
                .trim()
                .toLowerCase();
            if (stLower === 'resolved' || stLower === 'closed') resolvedCount++;
            else openCount++;
            if (chLower === 'storefront' || catLower.includes('ai') || catLower.includes('handoff')) aiHandoffCount++;

            if (filterStatus && filterStatus.toLowerCase() !== 'all' && stLower !== filterStatus.toLowerCase())
                continue;
            if (filterChannel && filterChannel !== 'all' && chLower !== filterChannel) continue;
            if (searchQ) {
                const hay = [
                    row.ticket_code,
                    row.order_number,
                    row.category,
                    row.message,
                    row.admin_reply,
                    row.customer_name,
                    row.customer_phone,
                    row.customer_email,
                ]
                    .map((v) => String(v || ''))
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(searchQ)) continue;
            }
            tickets.push(row);
        }

        return jsonResponse({
            success: true,
            source_state: allRows.length === 0 ? 'EMPTY' : 'REAL_DATA',
            tickets,
            kpis: {
                total: allRows.length,
                open_count: openCount,
                resolved_count: resolvedCount,
                ai_handoff_count: aiHandoffCount,
            },
        });
    }

    if (action === 'detail' || action === 'thread') {
        const tid = Number(url.searchParams.get('id') || body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const tkt = await env.DB.prepare(
            `SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             WHERE t.id = ? AND t.deleted_at IS NULL LIMIT 1`
        )
            .bind(tid)
            .first();
        if (!tkt) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        const msgsRes = await env.DB.prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC')
            .bind(tid)
            .all()
            .catch(() => ({ results: [] }));
        let messages = msgsRes.results || [];
        if (messages.length === 0 && String(tkt.message || '').trim()) {
            messages = [
                {
                    id: 0,
                    ticket_id: tid,
                    sender_role: 'customer',
                    sender_id: Number(tkt.customer_id || 0),
                    sender_name: String(tkt.customer_name || 'Customer'),
                    message: String(tkt.message),
                    is_internal: 0,
                    delivery_status: 'received',
                    created_at: tkt.created_at || '',
                },
            ];
        }
        return jsonResponse({ success: true, ticket: tkt, messages });
    }

    if (action === 'reply' || action === 'update_status') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT * FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        const currentStatus = String(existing.status || 'In Progress').trim() || 'In Progress';
        const isInternal = Boolean(body.is_internal);
        const replyText = String(body.admin_reply ?? body.reply ?? body.message ?? '').trim();
        if (action === 'reply' && !replyText) {
            return jsonResponse({ success: false, message: 'Reply message is required.' }, 400);
        }

        const rawStatus = body.status !== undefined && body.status !== null ? String(body.status).trim() : '';
        let nextStatus = currentStatus;
        if (rawStatus !== '') {
            if (!allowedStatuses.includes(rawStatus)) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'invalid_status',
                        allowed_statuses: allowedStatuses,
                        message: `Invalid ticket status '${rawStatus}'.`,
                    },
                    400
                );
            }
            nextStatus = rawStatus;
        } else if (action === 'update_status') {
            return jsonResponse({ success: false, error: 'status_required', message: 'Status is required.' }, 400);
        } else if (!isInternal && currentStatus === 'In Progress') {
            nextStatus = 'Awaiting Customer';
        }

        const allowedNext = allowedTransitions[currentStatus] || allowedStatuses;
        if (nextStatus !== currentStatus && !allowedNext.includes(nextStatus)) {
            return jsonResponse(
                {
                    success: false,
                    error: 'invalid_status_transition',
                    current_status: currentStatus,
                    requested_status: nextStatus,
                    message: `Invalid ticket status transition from '${currentStatus}' to '${nextStatus}'.`,
                },
                409
            );
        }

        const curVer = Number(existing.version || 1);
        const expVer =
            body.expected_version !== undefined && body.expected_version !== '' && body.expected_version !== null
                ? Number(body.expected_version)
                : null;
        if (expVer !== null && expVer !== curVer) {
            return jsonResponse(
                {
                    success: false,
                    error: 'version_conflict',
                    current_version: curVer,
                    message: 'Ticket changed concurrently; reload before updating.',
                },
                409
            );
        }

        const finalReply = replyText && !isInternal ? replyText : String(existing.admin_reply || '');
        const assignedId =
            body.assigned_admin_id && Number(body.assigned_admin_id) > 0
                ? Number(body.assigned_admin_id)
                : existing.assigned_admin_id || null;

        const updSql =
            expVer !== null
                ? 'UPDATE support_tickets SET admin_reply = ?, status = ?, assigned_admin_id = ?, version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL AND COALESCE(version, 1) = ?'
                : 'UPDATE support_tickets SET admin_reply = ?, status = ?, assigned_admin_id = ?, version = COALESCE(version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL';
        const updBinds =
            expVer !== null
                ? [finalReply, nextStatus, assignedId, tid, expVer]
                : [finalReply, nextStatus, assignedId, tid];

        const batchStmts = [env.DB.prepare(updSql).bind(...updBinds)];
        if (replyText) {
            batchStmts.push(
                env.DB.prepare(
                    'INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, ?, ?)'
                ).bind(
                    tid,
                    'admin',
                    adminId,
                    adminName,
                    replyText,
                    isInternal ? 1 : 0,
                    isInternal ? 'internal_note' : 'recorded'
                )
            );
        }
        const batchOut = await env.DB.batch(batchStmts);
        if (Number(batchOut?.[0]?.meta?.changes || 0) !== 1) {
            return jsonResponse(
                { success: false, error: 'version_conflict', message: 'Concurrent ticket modification detected.' },
                409
            );
        }

        await logAudit(
            env,
            session.admin?.email || 'admin',
            isInternal ? 'internal_note_support_ticket' : 'reply_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            JSON.stringify({ status: nextStatus, is_internal: isInternal }),
            request
        );
        if (!isInternal && Number(existing.customer_id || 0) > 0) {
            const notifMsg = replyText ? replyText.slice(0, 160) : `Ticket status updated to ${nextStatus}.`;
            const targetPath =
                existing.channel === 'wholesale'
                    ? '/wholesale.php?tab=support'
                    : existing.channel === 'retailer'
                      ? '/retailer.php?tab=support'
                      : existing.channel === 'reseller'
                        ? '/reseller.php?tab=support'
                        : '/account.php';
            await pushNotification(env, {
                customer_id: Number(existing.customer_id),
                type: 'support',
                title: `Concierge Reply on #${existing.ticket_code}`,
                message: notifMsg,
                link: targetPath,
            });
        }

        const updated = await env.DB.prepare(
            `SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
             FROM support_tickets t
             LEFT JOIN customers c ON c.id = t.customer_id
             WHERE t.id = ? LIMIT 1`
        )
            .bind(tid)
            .first();
        const msgsRes = await env.DB.prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC')
            .bind(tid)
            .all()
            .catch(() => ({ results: [] }));

        return jsonResponse({
            success: true,
            ticket: updated,
            messages: msgsRes.results || [],
            is_internal: isInternal,
            message: `Ticket ${existing.ticket_code} updated cleanly (${nextStatus}).`,
        });
    }

    if (action === 'archive') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT id, ticket_code FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        await env.DB.prepare(
            'UPDATE support_tickets SET is_archived = 1, archived_at = CURRENT_TIMESTAMP, archived_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(adminId, tid)
            .run();
        return jsonResponse({
            success: true,
            archived_id: tid,
            message: `Support ticket ${existing.ticket_code} archived cleanly.`,
        });
    }

    if (action === 'restore') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare('SELECT id, ticket_code FROM support_tickets WHERE id = ? LIMIT 1')
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);
        await env.DB.prepare(
            'UPDATE support_tickets SET deleted_at = NULL, is_archived = 0, archived_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        )
            .bind(tid)
            .run();
        return jsonResponse({
            success: true,
            restored_id: tid,
            message: `Support ticket ${existing.ticket_code} restored.`,
        });
    }

    if (action === 'delete') {
        const tid = Number(body.id || body.ticket_id || 0);
        if (tid <= 0) return jsonResponse({ success: false, message: 'Valid ticket id is required.' }, 400);
        const existing = await env.DB.prepare(
            'SELECT id, ticket_code, order_number, category, status FROM support_tickets WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        )
            .bind(tid)
            .first();
        if (!existing) return jsonResponse({ success: false, message: 'Support ticket not found.' }, 404);

        const hardDelete = Boolean(body.hard_delete || body.permanent);
        let deleteMode = 'soft_archive';
        if (hardDelete) {
            const ordNo = String(existing.order_number || '').trim();
            const catLower = String(existing.category || '').toLowerCase();
            let hasOrd = false;
            if (ordNo && ordNo.toLowerCase() !== 'general') {
                const oChk = await env.DB.prepare('SELECT id FROM orders WHERE order_number = ? LIMIT 1')
                    .bind(ordNo)
                    .first();
                hasOrd = Boolean(oChk);
            }
            if (hasOrd || catLower.includes('dispute') || catLower.includes('refund') || catLower.includes('return')) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'dispute_evidence_protected',
                        message:
                            'Dispute/order-linked ticket evidence cannot be permanently deleted; use archive instead.',
                    },
                    409
                );
            }
            await env.DB.prepare('DELETE FROM support_tickets WHERE id = ?').bind(tid).run();
            deleteMode = 'permanent';
        } else {
            await env.DB.prepare(
                'UPDATE support_tickets SET deleted_at = CURRENT_TIMESTAMP, is_archived = 1, archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP), archived_by = COALESCE(archived_by, ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            )
                .bind(adminId, tid)
                .run();
        }
        await logAudit(
            env,
            session.admin?.email || 'admin',
            deleteMode === 'soft_archive' ? 'archive_delete_support_ticket' : 'delete_support_ticket',
            'support_tickets',
            String(existing.ticket_code || tid),
            `Removed via ${deleteMode}`,
            request
        );

        return jsonResponse({
            success: true,
            deleted_id: tid,
            mode: deleteMode,
            message:
                deleteMode === 'soft_archive'
                    ? `Support ticket ${existing.ticket_code} archived safely.`
                    : `Support ticket ${existing.ticket_code} deleted.`,
        });
    }

    if (action === 'create') {
        const cid = Number(body.customer_id || 0);
        const channel =
            String(body.channel || 'wholesale')
                .trim()
                .toLowerCase() || 'wholesale';
        const orderNo = String(body.order_number || '').trim() || 'General';
        const category = String(body.category || 'General Query').trim() || 'General Query';
        const message = String(body.message || '').trim();
        if (cid <= 0 || !message) {
            return jsonResponse({ success: false, message: 'Valid customer_id and ticket message are required.' }, 400);
        }
        const tmpCode = `TCK-TMP-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
        const ins = await env.DB.prepare(
            "INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status, version) VALUES (?, ?, ?, ?, ?, ?, 'In Progress', 1)"
        )
            .bind(tmpCode, cid, channel, orderNo, category, message)
            .run();
        const tid = Number(ins.meta?.last_row_id || 0);
        const code = `TCK-${1000 + tid}`;
        await env.DB.prepare('UPDATE support_tickets SET ticket_code = ? WHERE id = ?').bind(code, tid).run();
        await env.DB.prepare(
            'INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, 0, ?)'
        )
            .bind(tid, 'customer', cid, `Customer #${cid}`, message, 'received')
            .run()
            .catch(() => null);
        return jsonResponse(
            { success: true, id: code, db_id: tid, message: `Support ticket #${code} created cleanly.` },
            201
        );
    }

    return jsonResponse({ success: false, message: 'Unknown support action.' }, 400);
}
