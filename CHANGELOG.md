# Changelog

All notable changes to the Qasimha cartridge for Salesforce B2C Commerce Cloud are documented
here. The format follows Keep a Changelog; the project uses semantic versioning.

## [Unreleased]

## [0.1.0] - 2026-09-26

### Added

- LINK cartridges `int_qasimha` (services, hooks, controllers, templates, bundled widget) and
  `int_qasimha_sfra` (SFRA overlay for the billing step, `CheckoutServices-PlaceOrder`,
  `Checkout-Begin`, `Cart-Show`, `Product-Show` and the PDP price template).
- `dw.svc` service `qasimha.merchant.api` whose credential carries the base URL and, as its
  password, the merchant's secret key; `X-Api-Key`, `Idempotency-Key` (UUID v4),
  `X-Correlation-Id`, `Accept-Language` and `User-Agent` on every call; masked service logs.
- Payment processor `QASIMHA` with `Handle` (payment instrument, availability by currency and
  amount range) and `Authorize` (checkout session from the order with both basket identities
  kept to the halala, return URLs with a per-order token, session id and hosted URL stored on the
  order).
- `Qasimha-Start` (POST, CSRF), `Qasimha-Return` and `Qasimha-Cancel` (read the order back
  from the API; place it only on `Confirmed` with a matching reference and total) and
  `Qasimha-Webhook` (HMAC verification for the `sha256=` and `t=,v1=` formats, rotated secrets,
  5-minute tolerance, constant-time compare, `QasimhaWebhookEvent` de-duplication, same order rule;
  refunds noted, voids cancelled).
- Job `Qasimha-Fulfilment`: reports shipped orders once and purges old webhook records.
- Site preferences group *Qasimha*, order custom attributes, custom object, payment method,
  service and job definitions as a site-import package.
- Bundled instalment widget on product, cart and checkout pages; Arabic and English resources.
