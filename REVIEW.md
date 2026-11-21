# LINK certification checklist

How the cartridge meets the Salesforce B2C Commerce LINK technical requirements and the security
requirements every Qasimha package meets (`../../SECURITY.md`), with the evidence a reviewer can
reproduce.

## LINK technical requirements

| Requirement | How it is met |
|---|---|
| No hard-coded credentials | The secret key is the **password of the service credential** `qasimha.merchant.api.*` and is read with `svc.getConfiguration().getCredential().getPassword()` inside `createRequest` (`scripts/services/qasimhaService.js`). The publishable key and the webhook secret are site preferences (`password` type for the secret). Nothing in code, templates, custom objects or metadata carries a key; `services.xml` ships the credentials without a password. |
| Outbound calls through the Service Framework | Every API call goes through `dw.svc.LocalServiceRegistry.createService('qasimha.merchant.api', …)`; timeouts, circuit breaker and rate limits come from the service profile. No `dw.net.HTTPClient` is used directly. Basic auth is disabled (`setAuthentication('NONE')`) so the credential password is sent only as `X-Api-Key`. |
| Idempotent, correlated requests | `Idempotency-Key` (UUID v4 from `dw.crypto.SecureRandom`, `UUIDUtils` fallback) on every POST, `X-Correlation-Id` on every call, `X-Request-Id` read back into the log line. |
| CSRF | `Qasimha-Start` is `server.post` with `csrfProtection.validateRequest`; the token is issued by the `PlaceOrder` overlay through `dw.web.CSRFProtection`. `Qasimha-Return` / `Qasimha-Cancel` are `GET`s that select an order by number + random 64-hex token (constant-time compare) and change it only after reading the Qasimha order from the API. `Qasimha-Webhook` is exempt by design (machine-to-machine) and protected by the HMAC signature, the timestamp tolerance and the event-id de-duplication. |
| Logging without PII or secrets | `scripts/qasimha/Logger.js` redacts consumer fields (`name`, `phone`, `email`, addresses, `customer` …) and masks any `sk_` / `pk_` / `whsec_` value; the service definition withholds request bodies and prints only the HTTP status for responses; `LoggerTest` and `qasimhaService.test.js` assert it. Logs go to `custom-qasimha-*`. |
| Metadata import | `metadata/site_import/`: `meta/system-objecttype-extensions.xml` (Order attributes, SitePreferences group *Qasimha*), `meta/custom-objecttype-definitions.xml` (`QasimhaWebhookEvent`), `sites/RefArch/payment-methods.xml` (`QASIMHA` method + processor, `SAR` only), `sites/RefArch/preferences.xml` (defaults, disabled), `services.xml`, `jobs.xml`. Custom job steps are declared in `cartridges/int_qasimha/steptypes.json`. |
| Hooks registered, not monkey-patched | `cartridges/int_qasimha/hooks.json`: `app.payment.processor.qasimha`, `app.payment.form.processor.qasimha`, `app.template.htmlHead`, `app.template.afterHeader`. SFRA controllers are extended with `server.extend` / `server.prepend` / `server.append` in `int_qasimha_sfra`; the only template overrides are the three payment-option templates and `product/components/pricing/main.isml`. |
| No remote scripts, no `eval` | The widget is bundled in `static/default/js/qasimha-widget.js`; the checkout helper is plain ES5. No `innerHTML` from data, no inline handlers. |
| Transactions | Every write is inside `Transaction.wrap`; the webhook and return routes place the order with `OrderMgr.placeOrder` and set the payment status in one transaction (`OrderState.markPaid`). |
| Localisation | `templates/resources/qasimha.properties` and `qasimha_ar.properties`; payment-method names in `x-default` and `ar`. Money in templates is rendered by the widget (riyal symbol left of the number) or by `dw.util.StringUtils.formatMoney`; the cartridge never prints a currency code or word next to an amount. |
| Coding standard | `eslint` with `airbnb-base/legacy` and the SFRA rule overrides; `npm run lint` is clean. Scripts under `scripts/qasimha/` are pure CommonJS testable on Node. |

## Security review (SECURITY.md §1–§5)

| Item | Where |
|---|---|
| Secret key only in the platform's protected store | Service credential password; never a site preference. `Api.js` warns (masked) when the key prefix and the *Environment* preference disagree. |
| Consumer PII beyond the order id and reference | None added: order attributes are `qasimhaOrderId`, `qasimhaReference`, `qasimhaToken`, `qasimhaPaymentUrl`, `qasimhaStatus`, `qasimhaFulfilled`; the webhook custom object holds event id, type, reference, Qasimha order id, time and outcome. |
| Webhook signature | `WebhookVerifier.js`: both formats, several `v1=` during rotation, 300 s tolerance, manual constant-time compare, reasons `missing_header` / `malformed_header` / `timestamp_outside_tolerance` / `signature_mismatch`; HMAC through `dw.crypto.Mac('HmacSHA256')` (`Crypto.js`). The shared vectors verify through both the Node HMAC and the `dw.crypto` adapter. |
| Return parameters never trusted | `ReturnHandler.test.js`: a success return with a mismatching API total or an open API status does not place the order. |
| TLS, hostnames | Only `https://api.qasimha.com` and `https://api-uat.qasimha.com` appear in the cartridge (`services.xml`). No certificate option exists. |
| Widget | Bundled, publishable key only, strict amount attribute, renders nothing when the API gives nothing. |

## Evidence

| Check | Result |
|---|---|
| `npm test` (Jest 29, Node 22) | `Test Suites: 15 passed, 15 total` · `Tests: 70 passed, 70 total` |
| `npm run lint` (eslint 8, airbnb-base/legacy) | clean, 0 problems |
| Webhook vectors (`test/fixtures/webhook-signature.json`) | `v0` and `v1` headers verify, the rotated header verifies, `nowOutsideTolerance` is rejected, every malformed case is rejected with its reason |
| Basket identities (`SessionRequestBuilder.test.js`) | three lines with 15 % VAT, 25.00 shipping and a 50.00 promotion: both identities hold to the halala; the `3 × 33.34 − 0.02 = 100.00` residual case is covered |
| Hostnames | no hostname other than the two API hosts in code (the SFCC XML namespaces `www.demandware.com` in `metadata/` are the platform's fixed schema identifiers) |

## Not verified here

- **No SFCC sandbox was available**, so nothing in this checklist was exercised on a running
  instance: the metadata import, the payment-option templates against a real SFRA version, the
  `PlaceOrder` overlay, the job steps and the `app.template.*` hooks are reviewed by reading only.
  Before submission, run the end-to-end checkout against the Qasimha sandbox with an `sk_test_` key
  on a sandbox instance and record the screenshot set here (service credential, site preferences,
  product widget, Qasimha tab, hosted checkout, thank-you page, order notes, webhook custom object,
  fulfilment job history).
- The SFRA templates overridden by `int_qasimha_sfra` (`paymentOptionsTabs`,
  `paymentOptionsContent`, `paymentOptionsSummary`, `product/components/pricing/main`) mirror
  SFRA 6.x; check them against the target SFRA version.
- The `jobs.xml` trigger is disabled; enable and schedule it in Business Manager after the import.

## Deploy

1. `npm install`, `cp dw.json.example dw.json`, fill in the sandbox host, user and password or
   token, then `npm run uploadCartridge` (sgmf-scripts over WebDAV), or upload the two cartridge folders with
   any WebDAV client to `/Cartridges/<code version>/`.
2. `npm run release:metadata` → `build/site_import.zip` (rename `sites/RefArch` first);
   *Administration → Site Development → Site Import & Export → Upload → Import*.
3. *Administration → Sites → Manage Sites → <site> → Settings*: cartridge path
   `int_qasimha_sfra:int_qasimha:app_storefront_base` (in front of the existing path).
4. *Administration → Operations → Services*: put the secret key in the credential password, select
   the environment's credential on `qasimha.merchant.api`.
5. *Merchant Tools → Site Preferences → Custom Preferences → Qasimha*: enable, environment,
   publishable key, webhook secret, amount range, widget switches.
6. *Merchant Tools → Ordering → Payment Methods*: `QASIMHA` enabled.
7. Register `…/Qasimha-Webhook` in the Merchant Portal; enable the `Qasimha-Fulfilment` job.
