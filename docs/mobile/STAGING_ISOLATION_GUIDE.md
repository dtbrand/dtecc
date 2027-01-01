# Staging Isolation Guide (Resolves V6-005 Safety Gate)

> [!CAUTION]
> In the pinned `wrangler.jsonc` (`2227e9bbc1ee0eecb9b7969b134ca778a650ee5f`), the `previews` block references the **same** D1 database ID (`ed11de8d-e8bc-466d-84a4-06beb3d2e279`) and KV namespace ID (`54a6152fd12f47cb957ac5eea40cddca`) as production. **Do NOT deploy previews or run write tests until isolated staging bindings are provisioned.**

## 1. Provision Isolated Cloudflare Staging Resources
Run only with owner approval:
```sh
wrangler d1 create dt-brands-db-staging
wrangler kv namespace create KV_STAGING
```
Copy the newly generated staging IDs into a dedicated staging config (`wrangler.staging.jsonc`) with:
- `"name": "dt-staging"`
- `"ORIGIN_URL": "https://dt-staging.<account>.workers.dev"`
- Distinct `d1_databases[0].database_id` and `kv_namespaces[0].id`
- Distinct `SESSION_SECRET` (never reuse production secrets)

Apply `cloudflare/schema.sql` to `dt-brands-db-staging` only and seed sanitized synthetic fixtures (including at least one `single_piece` and one `full_set` SKU, plus test accounts for `guest`, `customer`, `reseller`, `retailer`, `wholesale`, and `admin`).

## 2. Explicit Mobile App Staging Base URL
Note: `mobile/lib/core/config/app_config.dart` currently defaults `DT_API_BASE_URL` to `https://dt.dt-brands.workers.dev`. Always pass the isolated staging URL explicitly during QA and CI builds:
```sh
flutter build apk --release \
  --dart-define=DT_ENV=staging \
  --dart-define=DT_API_BASE_URL=https://dt-staging.<account>.workers.dev
```

## 3. Observability Redaction Check (V6-011)
Before enabling production traffic logs at `head_sampling_rate: 1`, confirm with the owner whether query strings, session cookies, phone numbers, or UTR references can appear in logs, and lower sampling or redact query params as approved.
