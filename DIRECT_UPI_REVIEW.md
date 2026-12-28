# Direct UPI payment review

This change targets the Cloudflare Worker storefront and admin panel. It uses the existing D1 schema. The merchant keeps their configured receiving address. No payment provider credentials are required for this flow.

## Review a payment

1. The buyer opens **Track Order → Check UPI / Submit UTR**, uses the same button in **My Orders**, or returns to the checkout. Sign in to the original buyer account to submit a reference. After a debit, enter the 12-digit bank reference once. Keep any leading zeroes. Do not pay again.
2. The operator opens **Payments → Pending UTR Verification** at `/admin/payments/pending.php`. Search by order number or UTR. The queue includes older authorized submissions and open Direct UPI orders with a missing UTR. Viewing requires `payments.view`. Approval also requires `orders.approve`.
3. Check the receiving bank or merchant statement. Match the settled INR credit, amount, payer, time and UTR to this specific order. If the buyer has not entered a UTR, independently establish the link with the order before entering the bank UTR. A screenshot, matching amount or app return alone is insufficient.
4. Choose **Review credit**. Enter the exact amount and the 12 digits from the bank. Confirm the match and choose **Confirm payment**. If the submitted reference differs, use **Request correction** and keep the order unpaid. Escalate uncertain, reversed or conflicting credits to support.
5. The open checkout checks the server and shows success after confirmation. It also checks when the app returns or reconnects. After 30 minutes of checks, use **Check status** to resume. A five-minute QR timeout hides the links but does not cancel the order or invalidate an already shared UPI link.

An optional CSV suggests matches in the operator's browser. Use only settled INR credits from the receiving account. The file stays on the device. Approval still requires an operator. The normalized format accepts up to 5,000 rows and 512,000 bytes. Use a decimal point and no currency symbols or thousands separators. Leave the final field empty only when a submitted UTR already identifies the order.

```csv
UTR,Credit,Order
012345678901,100.00,DT-ORD-880001
012345678902,220.50,
```

## Tracking a pending order

The tracking page refreshes while visible and when the connection returns. For Direct UPI it shows a separate payment status, withholds the default shipping timeline while an unshipped order awaits credit, and offers a link to correct a missing or returned reference. The link contains the order number only and opens the existing review without starting a new payment. The public tracking response excludes the buyer profile, UTR, gateway identifiers and session ID. The original buyer session must pass a server check before the reference form opens.

## What the server checks

The signed-in buyer submits a reference to `/api/payment/verify.php` with `review_version: 2`. A saved claim stays pending. Only the owner or an authorized operator can query `/api/payments/upi_status.php`. Success requires agreement between the order and the captured INR transaction, including the amount and reference. The review endpoint checks permissions, CSRF, order state and duplicate references. One guarded D1 batch updates the transaction, order, audit trail and existing stock hold. Approval sends no money.

## Validation

Use Node 24 from the repository root. The API tests run against an isolated in-memory SQLite database initialized from `cloudflare/schema.sql`.

```sh
npm run lint:worker
node --check cloudflare/lib/direct-upi.js
node --check cloudflare/admin-modules/upi-review.js
node --check assets/js/dt-shared-checkout-modal.js
node --test tests/direct-upi.test.mjs
```

The optional DOM tests use `linkedom/worker` in a disposable test environment. With that module available, run the following command.

```sh
node --experimental-vm-modules --test tests/direct-upi.test.mjs tests/direct-upi-ui.mjs
```

Before production, build assets with `node cloudflare/prepare-assets.mjs` in a clean checkout and verify the customer and admin flows together on a staging Worker with a separate test database. Check an app return, reload, lost connection, UTR correction, duplicate approval, order history and cart preservation. Release Worker code and static assets together. No D1 migration or automatic approval of historical entries is included.

The local QR renderer is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator/tree/83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8/js), v2.0.4, distributed with its MIT license under `assets/vendor/upi-qr`.
