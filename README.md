# Qasimha for Salesforce B2C Commerce Cloud (SFRA)

New to Qasimha? Start with [Getting started](../../docs/getting-started.md). [Installation](../../docs/installation.md)
compares every package, and [Configuration](../../docs/configuration.md) explains keys and environments.

Accept Qasimha — pay in instalments — on a Salesforce B2C Commerce storefront built on SFRA.
There is no Qasimha SDK for the B2C Commerce script runtime, so the cartridge calls the merchant
API itself through a `dw.svc` service, holds the merchant's secret key only in the Business
Manager service credential, and does nothing in the shopper's browser except load the bundled
instalment widget with the publishable key.

- Cartridges: `int_qasimha` (core) and `int_qasimha_sfra` (SFRA overlay)
- Requires SFRA 5.1 or later (uses the `app.template.htmlHead` / `app.template.afterHeader`
  hooks and the `checkout:serializeBilling` client event), a `SAR` site currency and HTTPS
- License: MIT (see `LICENSE`)

## Minimum setup

These five steps are all that is **Required** to take a first payment in the sandbox. The level
of every other setting is in the settings table below; the labels (Required, Conditional,
Recommended, Optional) are defined in [Integration requirements](../../docs/integration-requirements.md).

1. Create a secret key (`sk_test_…`) with the `orders:write` scope in the sandbox Merchant Portal,
   **Settings → API Keys**.
2. Upload both cartridges and put them on the cartridge path ([Install](#install), steps 1 to 3).
3. Import the metadata (step 4). It creates the `QASIMHA` payment method (enabled), the service
   (using the sandbox credential) and the site preferences.
4. Paste the key into the **password** of the credential `qasimha.merchant.api.sandbox`.
5. Set the *Enabled* site preference to `true`. *Environment* is already `sandbox`.

The site needs an `SAR` currency and HTTPS.

Fulfilment is **Required** once you ship, and here it is reported only by the `Qasimha-Fulfilment`
job: enable its trigger before go-live. A first test payment works without it.

| You can skip this for a first payment | Required |
|---|---|
| Register the webhook and save the webhook secret | **Recommended**: do it before go-live. Without it, an order whose shopper closes the browser before returning is never placed |
| The cart include in `cart/cartTotals.isml` | **Conditional**: required only for the cart widget |
| Publishable key | **Conditional**: required only if you show the instalment widget |
| Amount limits, widget switches | **Optional** |

## Install

The cartridges are **not yet on the Salesforce AppExchange** and are not a certified LINK
cartridge yet. Install them from your copy of this repository. You need Node.js 18 or later,
`zip`, and a Business Manager user with WebDAV access to the instance. Steps are **Required**
unless marked.

1. **Tools.** In `plugins/salesforce-commerce-cloud`, run `npm install` (not `npm ci`: the lock
   file is not in sync with `package.json`).
2. **Code.** `cp dw.json.example dw.json` and fill in the instance host, the Business Manager user
   and password (or access key) and the code version. Then `npm run uploadCartridge` uploads both
   cartridges over WebDAV. Any WebDAV client works too: upload the two folders under
   `cartridges/` to `/Cartridges/<code version>/`. There is no compile step: the two client
   scripts are plain ES5 and shipped as static files.
3. **Cartridge path.** *Administration → Sites → Manage Sites → <site> → Settings*: put the two
   cartridges in front of the SFRA base, for example
   `int_qasimha_sfra:int_qasimha:app_storefront_base`.
4. **Metadata.** Rename `metadata/site_import/sites/RefArch` to your site id, run
   `npm run release:metadata` (it zips `metadata/site_import` into `build/site_import.zip`), and
   import the zip in *Administration → Site Development → Site Import & Export*. It creates the
   *Qasimha* site-preference group, the order attributes, the `QasimhaWebhookEvent` custom object,
   the `QASIMHA` payment method and processor, the `qasimha.merchant.api` service with its two
   credentials, and the `Qasimha-Fulfilment` job.
5. **Secret key** — see [Configure](#configure).
6. **Payment method.** *Merchant Tools → Ordering → Payment Methods*: check that `QASIMHA` is
   enabled (the import creates it enabled, restricted to `SAR`).
7. **Job.** (Required before go-live; a first test payment works without it.) *Administration → Operations → Jobs → Qasimha-Fulfilment*: set the site and enable the
   recurring trigger (hourly is a good default). The import leaves the trigger disabled.

These steps have not yet been run on a live B2C Commerce instance; check them on a sandbox
instance first.

## Configure

### Secret key and environment (service credential)

*Administration → Operations → Services*:

1. *Credentials*: open `qasimha.merchant.api.sandbox` (URL `https://api-uat.qasimha.com`)
   or `qasimha.merchant.api.production` (URL `https://api.qasimha.com`) and paste the secret key
   (`sk_test_…` or `sk_live_…`) into the **password** field. The user id is unused (the service
   sends `X-Api-Key`, never Basic auth). The key is entered nowhere else.
2. *Services*: open `qasimha.merchant.api` and select the credential of the environment you use.
   The import selects the sandbox credential.

The credential's URL decides which API is called, so the key prefix must match it: `sk_test_` →
sandbox credential, `sk_live_` → production credential.

The secret key is **Required** in the credential the service uses. Selecting the credential is
needed only to go live (the import selects sandbox).

### Site preferences

*Merchant Tools → Site Preferences → Custom Preferences → Qasimha*:

| Preference | Required | Default | Notes |
|---|---|---|---|
| Enabled | **Required** | `false` | Offers the method and renders the widget. Set it to `true`. |
| Environment | **Required** (default `sandbox`) | `sandbox` | `sandbox` or `production`; must agree with the credential selected on the service and with the key prefix. A mismatch is logged as a warning and the API refuses the key. Change it only to go live. |
| Webhook secret | **Recommended** | Empty | `whsec_…` of the endpoint registered for `Qasimha-Webhook` (below). Empty: payments still work; webhook deliveries are answered `401`. |
| Publishable key | **Conditional**: required when you show the instalment widget | Empty | `pk_test_…` / `pk_live_…`, used only by the widget. Must belong to the same environment. Empty: no widget. |
| Minimum order amount / Maximum order amount | **Optional** | Empty (no limit) | Hide the method outside the range. |
| Widget on product pages / Widget on the cart page | **Optional** | `true` | See [Widget](#widget). Needs the publishable key. |

### Keys

Get the keys in the Qasimha Merchant Portal for that environment: **Settings → API Keys** (create
a *secret* key with the `orders:write` scope, and a *publishable* key if you show the widget; a new
key is shown once). See
[Configuration](../../docs/configuration.md) for the portal of each environment.

### Webhook

**Recommended.** Payments work without it; it places an order when the shopper closes the browser
before returning.

Register `https://<your host>/on/demandware.store/Sites-<site>-Site/<locale>/Qasimha-Webhook` in
the Merchant Portal, **Settings → Webhooks**, and paste the signing secret (`whsec_…`, shown once)
into the *Webhook secret* preference.

### Return URLs

Nothing to configure. For each order the cartridge sends Qasimha the URLs of its `Qasimha-Return`
(success and failure) and `Qasimha-Cancel` controllers on the storefront, with the order number
and a one-time token.

### Switching to production

Steps are **Required** unless marked.

1. In the production Merchant Portal create an `sk_live_` secret key (and a `pk_live_` publishable
   key if you show the widget).
2. Paste the secret key into the password of `qasimha.merchant.api.production` and select that
   credential on the `qasimha.merchant.api` service.
3. Set the *Environment* preference to `production` and the *Publishable key* to the `pk_live_` key.
4. (Recommended) Register the production storefront's `Qasimha-Webhook` URL in the production Merchant Portal and
   replace the *Webhook secret* preference with the production `whsec_…` secret.
5. Check that the `Qasimha-Fulfilment` job is enabled for the production site.
6. (Recommended) Place one small real order, ship it, and check the order notes and the `custom-qasimha` logs.

## How it works

1. **Billing step.** The overlay adds the *Qasimha* tab to the payment options
   (`paymentOptionsTabs`, `paymentOptionsContent`, `paymentOptionsSummary`). `Checkout-Begin` hides
   the method when the basket is not in `SAR` or outside the amount range; the form processor hook
   and the `Handle` hook create the `QASIMHA` payment instrument for the basket total.
   The method is unavailable when a gift certificate is applied.
2. **Place order.** `CheckoutServices-PlaceOrder` is prepended: for a Qasimha basket it runs the
   SFRA validations, creates the order, and calls the processor's `Authorize` hook.
   `Authorize` builds the session request from the order (see [Basket mapping](#basket-mapping)),
   stores a random return token and the order number as `orderReferenceId`, calls
   `POST /api/v1/pay/session/create`, and stores the Qasimha order id, the hosted checkout URL
   and the status on the order (`custom.qasimhaOrderId`, `custom.qasimhaPaymentUrl`,
   `custom.qasimhaStatus`). The response's `continueUrl` is `Qasimha-Start`; SFRA's checkout
   script posts the order id and token there, `Qasimha-Start` checks the CSRF token, the order
   token and the session owner, and redirects to the hosted checkout.
   - `409 DUPLICATE_ORDER_REFERENCE` with an existing `paymentUrl` → the shopper is sent to it.
   - `422 ORDER_DECLINED` → the order is failed and the shopper sees one neutral line — the same
     line for every decline, never a reason.
   - Any other error → the order is failed, a note carries the code and request id, and the shopper
     sees "payment not completed".
3. **Return.** The hosted checkout sends the shopper to `Qasimha-Return` (success and failure) or
   `Qasimha-Cancel` with the cartridge's own parameters (`order`, `token`, `outcome`) plus the
   platform's `orderId`, `orderReferenceId`, `status`. The route compares the token with the
   order's (constant time), reads the order back with `GET /api/v1/merchant/orders/{id}`, and
   places it — `OrderMgr.placeOrder`, payment status `PAID`, confirmation email — only when the
   Qasimha order is `Confirmed`, its `orderReferenceId` matches and its `totalAmount` equals the
   order total to the halala. Nothing changes on the strength of URL parameters.
   - `Declined` → the order is failed (basket reopened) and the neutral decline line is shown on
     the payment step.
   - `Expired`, `Cancelled`, `Voided` → failed, "payment not completed".
   - Cancel route, or a failure return, on an order that is still open at Qasimha → the cartridge
     cancels the Qasimha order, fails the store order and sends the shopper to the cart.
   - Anything the API cannot settle yet (order still open on a success return, API unreachable)
     → the store order is kept in `CREATED` and a "we are confirming your payment" page is shown;
     the webhook completes it.
4. **Webhook.** `Qasimha-Webhook` reads the raw body, verifies the signature (both header formats,
   rotated secrets, 300 s tolerance), de-duplicates on the event id with a `QasimhaWebhookEvent`
   custom object, finds the order by `orderReferenceId` (checked against the stored reference and
   Qasimha order id), reads it back from the API and applies the same rule as the return route.
   `order.reversed` / `order.refunded` add a note; `order.voided` / `order.cancelled` fail an
   unplaced order or cancel a placed one; declined and expired fail an unplaced order. Answers
   `200` (received, duplicate or ignored), `400` (bad body), `401` (bad signature or no secret) or
   `503` (API unreachable — the platform retries and the event record is released).
5. **Fulfilment.** The `Qasimha-Fulfilment` job calls `POST /api/v1/merchant/orders/{id}/fulfill`
   once for every shipped order with a Qasimha order id (carrier and tracking number from the
   default shipment), marks it with `custom.qasimhaFulfilled`, and gives up with a note when the
   API refuses (already fulfilled, not found). Transport failures are retried on the next run.
   The second step purges webhook records older than 30 days.

Each step writes an order note with the Qasimha order id, the reference and the request id, and a
structured log line in the `custom-qasimha-*` log files.

## Basket mapping

The API enforces two identities to the halala:

```
item.totalAmount == quantity × unitPrice − item.discountAmount
totalAmount      == Σ item.totalAmount + taxAmount + shippingAmount − discountAmount
```

`SessionRequestBuilder` keeps both exact whatever the platform rounded:

- Items carry **tax-inclusive** line prices (`ProductLineItem.grossPrice`, before promotions).
  `unitPrice` is the line gross ÷ quantity rounded **up** to the halala; the rounding residual goes
  into the item's `discountAmount`, so `3 × 33.34 − 0.02 = 100.00`. The line tax is reported on
  the item.
- The order-level `discountAmount` is Σ line gross − `adjustedMerchandizeTotalGrossPrice`, i.e.
  every product-level and order-level promotion.
- `shippingAmount` is `adjustedShippingTotalGrossPrice`; `totalAmount` is `totalGrossPrice`.
- Because the lines already include VAT, the order-level `taxAmount` is the reconciliation
  residual (normally `0.00`); a negative result means the order cannot be expressed and the payment
  is refused before anything is sent.
- Zero-priced lines (bonus products) are left out; gift certificates make the method unavailable.

Consumer: billing first and last name, phone (Saudi mobiles normalised to `+9665…`), the order
email. Shipping address: the default shipment's address, else billing. `riskAssessment` carries
only `orderIsDigital` and, for registered customers, `isExistingCustomer` and `totalOrderCount`.
`orderReferenceId` is the order number; SFRA creates a new order (and number) for every attempt,
so a retry never collides.

## Widget

`static/default/js/qasimha-widget.js` is the `@qasimha/widget` bundle, shipped inside the
cartridge (LINK cartridges must not load remote scripts). The `app.template.htmlHead` hook prints

```js
window.qasimhaWidgetConfig = { publicKey: "pk_…", lang: "ar" | "en", country: "SA" };
```

and the two script tags on the product, cart and checkout pages when the module is enabled.

- **Product page:** the overlay's `product/components/pricing/main.isml` includes
  `product/qasimhaWidget.isml` under the price on `Product-Show`.
- **Cart page:** add `<isinclude template="cart/qasimhaWidget" />` where you want the badge in
  your site's `cart/cartTotals.isml` (SFRA's cart totals template differs between versions, so the
  cartridge does not override it). The client script keeps the amount in sync on `cart:update`.
- **Checkout:** the Qasimha tab shows a summary badge for the order total and the card snippet.

The amount attribute is the displayed price; the widget fetches the plans from the API with the
publishable key and renders the riyal symbol to the left of every number. The cartridge never
computes an instalment and never prints an amount with currency text; order totals in its own
templates go through `dw.util.StringUtils.formatMoney`. To refresh the bundle: `npm run build` in
`../../widget` and copy `dist/qasimha-widget.js`.

## Security

- The secret key lives only in the service credential's password; it is never in code, site
  preferences, templates, custom objects or logs (`Logger` masks `sk_`/`pk_`/`whsec_` values as
  `sk_live_…AbCd` and redacts consumer fields; the service's `getRequestLogMessage` withholds the
  body and `filterLogMessage` masks headers).
- `Qasimha-Start` is a POST guarded by `csrfProtection.validateRequest`, the order token and the
  session owner. The return routes are `GET`s that only select an order and ask the API; the webhook
  route is exempt from CSRF and protected by the HMAC signature instead.
- TLS only: the service URL is `https://` and there is no option to disable certificate
  validation. Hostnames in the cartridge are limited to the two API hosts in `services.xml`
  (`api.qasimha.com`, `api-uat.qasimha.com`); Business Manager can point the credential
  elsewhere for a local API.
- PCI DSS: no card data touches the storefront; the merchant stays in SAQ-A scope.
- Consumer PII stored on the order is what the platform already holds; the cartridge adds only the
  Qasimha order id, reference, status, hosted URL, return token and fulfilment flag.

Report vulnerabilities privately to Qasimha Integration Support (customercare@qasimha.com, see `../../SECURITY.md`); do
not open a public issue.

## Logging

`dw.system.Logger.getLogger('qasimha', <category>)` — categories `payment`, `return`, `webhook`,
`api`, `order`, `fulfilment`. Lines are `message key=value …` with order numbers, Qasimha order
ids, references, statuses, error codes, request ids and durations. Set the `custom-qasimha`
category to DEBUG in *Administration → Operations → Custom Log Settings* for the API call lines.

## Development

```sh
npm install               # not npm ci: the lock file is not in sync with package.json
npm test                  # Jest, pure scripts against a minimal dw.* mock set (test/mocks/dw)
npm run lint              # eslint, airbnb-base/legacy (SFRA style)
npm run uploadCartridge   # sgmf-scripts WebDAV upload of both cartridges (needs dw.json)
npm run release:metadata  # build/site_import.zip for Business Manager
```

The scripts under `cartridge/scripts/qasimha/` are plain CommonJS with no `dw.*` at module scope
(`dw.*` is required lazily or passed in), so Jest runs them on Node with the mocks in
`test/mocks/dw/`. `test/fixtures/` holds verbatim copies of the contract fixtures
(`webhook-signature.json`, `orders-list.json`, `order-detail.declined.json`, `widget-plans.json`);
the webhook vectors must verify unchanged. No SFCC sandbox is used by the test suite.
