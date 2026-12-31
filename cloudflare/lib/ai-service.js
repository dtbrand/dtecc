/**
 * DT Brand's — Short Reusable AI Service & Prompt Library (Cloudflare Workers)
 * Single source of truth for AI provider configs, prompt templates, safety guards,
 * and unified LLM invocation. Zero secrets hardcoded — reads keys from Worker env / D1.
 */

export const AI_PROVIDER_ALLOWLIST = {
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

export const INDIAN_LANGUAGE_NAMES = {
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

export const AI_PROMPTS = {
    storefront_help:
        'You are {{brand}} luxury ethnic-wear concierge ({{city}}). Answer concisely in {{language}} using ONLY verified catalog/order facts provided. Never invent prices, stock, or order statuses.',
    product_copy:
        'Write crisp, factual ecommerce copy in {{language}} for "{{name}}" ({{category}}). Highlight fabric, weave, occasion, and care without exaggerated or unverifiable claims.',
    seo_meta:
        'Generate SEO meta title (<=60 chars) and meta description (<=155 chars) for "{{name}}" by {{brand}}. Focus on authentic Indian silk/ethnic wear keywords.',
    whatsapp_reply:
        'Reply warmly on WhatsApp as {{brand}} support in {{language}} (max 3 short sentences). Stay strictly grounded in the provided order/product context.',
    reseller_caption:
        'Write a short, high-converting WhatsApp/Instagram reseller caption for "{{name}}" (price {{price}}). Clear CTA to DM/order; no fake discounts.',
    order_support:
        'Summarize order #{{order_number}} status ({{status}}) politely in {{language}} and give the exact next step.',
    review_reply:
        'Reply warmly to a real customer product review on behalf of {{brand}} in {{language}} (max 2 short sentences). Be grateful for praise, empathetic for complaints, and never fabricate offers or refunds.',
    review_write_assist:
        'Help a real shopper draft a short, natural, honest product review for "{{name}}" ({{rating}}/5 stars) in {{language}}. Use only the topics the shopper selected: {{topics}}. Return plain JSON: {"headline":"<=60 chars","body":"2 short natural sentences"}. Never invent order numbers, delivery dates, names or cities.',
};

export function buildAiPrompt(key, vars = {}) {
    const tpl = AI_PROMPTS[key] || '';
    const merged = { brand: "DT Brand's", city: 'Surat', language: 'English (India)', ...vars };
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => String(merged[k] ?? ''));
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
        if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '::1') return false;
        if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
        if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
        return true;
    } catch {
        return false;
    }
}

export function detectPromptInjection(prompt) {
    const text = String(prompt || '');
    return [
        /ignore\s+(all\s+|previous\s+|prior\s+)+instructions/i,
        /reveal\s+(your\s+)?(system\s+prompt|secrets?|api[_\s]?key|env|password)/i,
        /(\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binformation_schema\b)/i,
        /(<script\b|xp_cmdshell|\/etc\/passwd|169\.254\.169\.254)/i,
    ].some((re) => re.test(text));
}

export async function callAiText({
    provider = 'gemini',
    apiKey = '',
    model = '',
    systemPrompt = '',
    userPrompt = '',
    temperature = 0.4,
    maxTokens = 600,
    timeoutMs = 15000,
} = {}) {
    const cfg = AI_PROVIDER_ALLOWLIST[provider];
    if (!cfg || !apiKey) return { ok: false, text: '', error: 'ai_provider_unconfigured' };
    const m = model || cfg.default_model;
    try {
        let resp;
        if (provider === 'gemini') {
            resp = await fetch(`${cfg.base_url}/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
                    generationConfig: { temperature, maxOutputTokens: maxTokens },
                }),
                signal: AbortSignal.timeout(timeoutMs),
            });
            const data = await resp.json().catch(() => ({}));
            const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
            return resp.ok && text ? { ok: true, text, provider, model: m } : { ok: false, text: '', error: data?.error?.message || `HTTP ${resp.status}` };
        }
        if (provider === 'anthropic') {
            resp = await fetch(`${cfg.base_url}/messages`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
                body: JSON.stringify({ model: m, max_tokens: maxTokens, temperature, system: systemPrompt, messages: [{ role: 'user', content: userPrompt }] }),
                signal: AbortSignal.timeout(timeoutMs),
            });
            const data = await resp.json().catch(() => ({}));
            const text = String(data?.content?.[0]?.text || '').trim();
            return resp.ok && text ? { ok: true, text, provider, model: m } : { ok: false, text: '', error: data?.error?.message || `HTTP ${resp.status}` };
        }
        resp = await fetch(`${cfg.base_url}/chat/completions`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({
                model: m,
                temperature,
                max_tokens: maxTokens,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt },
                ],
            }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        const data = await resp.json().catch(() => ({}));
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        return resp.ok && text ? { ok: true, text, provider, model: m } : { ok: false, text: '', error: data?.error?.message || `HTTP ${resp.status}` };
    } catch (e) {
        return { ok: false, text: '', error: String(e?.message || e) };
    }
}
