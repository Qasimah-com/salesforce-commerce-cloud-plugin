'use strict';

const crypto = require('crypto');
const Site = require('dw/system/Site');
const OrderMgr = require('dw/order/OrderMgr');
const Order = require('dw/order/Order');
const CustomObjectMgr = require('dw/object/CustomObjectMgr');
const dwLogger = require('dw/system/Logger');
const checkoutHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
const WebhookHandler = require('*/cartridge/scripts/qasimha/WebhookHandler');
const factories = require('../mocks/factories');
const vectors = require('../fixtures/webhook-signature.json');

const QASIMHA_ORDER_ID = '9a2e6c4b-1111-4c2d-8a1f-000000000001';

function signed(body, overrides) {
    const signature = crypto.createHmac('sha256', vectors.secret).update(vectors.timestamp + '.' + body, 'utf8').digest('hex');
    return { body, headers: Object.assign({ 'x-qasimha-signature': 't=' + vectors.timestamp + ',v1=' + signature, 'x-qasimha-timestamp': String(vectors.timestamp) }, overrides || {}) };
}

function event(fields) {
    return JSON.stringify(Object.assign({ id: 'evt_' + Math.random().toString(16).slice(2), type: 'order.confirmed', orderId: QASIMHA_ORDER_ID, orderReferenceId: 'ORDER-1', status: 'Confirmed', amount: 1200, currency: 'SAR' }, fields || {}));
}

function apiOrder(fields) {
    return Object.assign({ id: QASIMHA_ORDER_ID, status: 'Confirmed', orderReferenceId: 'ORDER-1', totalAmount: 1200 }, fields || {});
}

function storeOrder(overrides) {
    return OrderMgr.register(factories.order(Object.assign({ orderNo: 'ORDER-1', total: 1200, custom: { qasimhaOrderId: QASIMHA_ORDER_ID, qasimhaReference: 'ORDER-1', qasimhaToken: 'a'.repeat(64) } }, overrides || {})));
}

function client(responses) {
    const calls = [];
    return {
        calls,
        getOrder: (id) => {
            calls.push(id);
            const next = responses.shift();
            if (next instanceof Error) {
                throw next;
            }
            return next;
        }
    };
}

const deps = (responses) => ({ client: client(responses), now: vectors.nowWithinTolerance });

describe('WebhookHandler', () => {
    beforeEach(() => {
        Site.reset();
        OrderMgr.reset();
        CustomObjectMgr.reset();
        dwLogger.reset();
        checkoutHelpers.reset();
        Site.setPreferences({ qasimhaWebhookSecret: vectors.secret });
    });

    test('answers 401 without a configured secret and for a bad signature, 400 for a signed non-JSON body', () => {
        Site.reset();
        expect(WebhookHandler.handle(signed(event()), deps([]))).toEqual({ status: 401, body: { received: false, error: 'no_secret' } });
        Site.setPreferences({ qasimhaWebhookSecret: vectors.secret });
        const tampered = signed(event());
        tampered.body = tampered.body.replace('1200', '1');
        expect(WebhookHandler.handle(tampered, deps([])).status).toBe(401);
        expect(WebhookHandler.handle({ body: event(), headers: {} }, deps([]))).toEqual({ status: 401, body: { received: false, error: 'missing_header' } });
        expect(WebhookHandler.handle(signed('not json'), deps([])).status).toBe(400);
        expect(WebhookHandler.handle(signed(event({ id: null, eventId: null })), deps([]))).toEqual({ status: 400, body: { received: false, error: 'missing_event_id' } });
        expect(CustomObjectMgr.all('QasimhaWebhookEvent')).toHaveLength(0);
    });

    test('the recorded v1 vector places a CREATED order once and a redelivery is a no-op', () => {
        const order = storeOrder();
        const delivery = { body: vectors.v1.body, headers: vectors.v1.headers };
        const first = WebhookHandler.handle(delivery, deps([apiOrder()]));
        expect(first).toEqual({ status: 200, body: { received: true, outcome: 'placed' } });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_NEW);
        expect(order.getPaymentStatus().value).toBe(Order.PAYMENT_STATUS_PAID);
        expect(order.getConfirmationStatus().value).toBe(Order.CONFIRMATION_STATUS_CONFIRMED);
        expect(order.transaction.transactionID).toBe(QASIMHA_ORDER_ID);
        expect(order.custom.qasimhaStatus).toBe('Confirmed');
        expect(checkoutHelpers.sent).toEqual([{ orderNo: 'ORDER-1', locale: 'ar_SA' }]);
        const record = CustomObjectMgr.getCustomObject('QasimhaWebhookEvent', 'evt_1');
        expect(record.custom).toMatchObject({ eventType: 'order.confirmed', orderReferenceId: 'ORDER-1', qasimhaOrderId: QASIMHA_ORDER_ID, outcome: 'placed' });
        const again = WebhookHandler.handle(delivery, deps([apiOrder()]));
        expect(again).toEqual({ status: 200, body: { received: true, duplicate: true } });
        const v0 = WebhookHandler.handle({ body: vectors.v0.body, headers: vectors.v0.headers }, deps([apiOrder()]));
        expect(v0).toEqual({ status: 200, body: { received: true, outcome: 'already_placed' } });
    });

    test('the store order is placed only on the API status, never on the event body', () => {
        const order = storeOrder();
        const lying = signed(event({ status: 'Confirmed' }));
        expect(WebhookHandler.handle(lying, deps([apiOrder({ status: 'AwaitingCheckout' })])).body.outcome).toBe('no_change');
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
        expect(order.custom.qasimhaStatus).toBe('AwaitingCheckout');
        expect(WebhookHandler.handle(signed(event()), deps([apiOrder({ totalAmount: 1199.99 })])).body.outcome).toBe('mismatch_total');
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
        expect(order.notes.some((note) => note.subject === 'Qasimha payment not applied')).toBe(true);
    });

    test('declined and expired fail a CREATED order; voided cancels a placed order; reversed adds a note', () => {
        const created = storeOrder();
        expect(WebhookHandler.handle(signed(event({ type: 'order.declined', status: 'Declined' })), deps([apiOrder({ status: 'Declined' })])).body.outcome).toBe('failed');
        expect(created.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);
        expect(created.reopened).toBe(true);

        OrderMgr.reset();
        const expired = storeOrder();
        expect(WebhookHandler.handle(signed(event({ type: 'order.expired', status: 4 })), deps([apiOrder({ status: 4 })])).body.outcome).toBe('failed');
        expect(expired.custom.qasimhaStatus).toBe('Expired');

        OrderMgr.reset();
        const placed = storeOrder({ status: Order.ORDER_STATUS_NEW });
        expect(WebhookHandler.handle(signed(event({ type: 'order.voided', status: 'Voided' })), deps([apiOrder({ status: 'Voided' })])).body.outcome).toBe('cancelled');
        expect(placed.getStatus().value).toBe(Order.ORDER_STATUS_CANCELLED);

        OrderMgr.reset();
        const shipped = storeOrder({ status: Order.ORDER_STATUS_OPEN });
        expect(WebhookHandler.handle(signed(event({ type: 'order.reversed', status: 'PartiallyReversed', amount: 300 })), deps([apiOrder({ status: 'PartiallyReversed' })])).body.outcome).toBe('refund_noted');
        expect(shipped.getStatus().value).toBe(Order.ORDER_STATUS_OPEN);
        expect(shipped.notes[0]).toEqual({ subject: 'Qasimha refund', text: expect.stringContaining('refund of 300 SAR') });
        expect(shipped.custom.qasimhaStatus).toBe('PartiallyReversed');

        OrderMgr.reset();
        const done = storeOrder({ status: Order.ORDER_STATUS_COMPLETED });
        expect(WebhookHandler.handle(signed(event({ type: 'order.voided', status: 'Voided' })), deps([apiOrder({ status: 'Voided' })])).body.outcome).toBe('cancel_refused');
        expect(done.notes[0].subject).toContain('not cancelled');
    });

    test('ignores pings, unknown orders and mismatched ids without touching anything', () => {
        expect(WebhookHandler.handle(signed(event({ type: 'ping', orderReferenceId: null })), deps([])).body).toEqual({ received: true, ignored: 'ping' });
        expect(WebhookHandler.handle(signed(event({ orderReferenceId: 'NOPE' })), deps([])).body).toEqual({ received: true, ignored: 'order_not_found' });
        const order = storeOrder();
        const mismatched = WebhookHandler.handle(signed(event({ orderId: 'someone-elses-order' })), deps([apiOrder()]));
        expect(mismatched.body).toEqual({ received: true, ignored: 'order_not_found' });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
        expect(WebhookHandler.handle(signed(event()), deps([apiOrder({ orderReferenceId: 'OTHER' })])).body.outcome).toBe('mismatch_reference');
    });

    test('answers 503 and releases the event record when the API cannot be read, so the platform retries', () => {
        storeOrder();
        const failure = Object.assign(new Error('down'), { name: 'QasimhaError', kind: 'connection' });
        const first = signed(event());
        expect(WebhookHandler.handle(first, deps([failure]))).toEqual({ status: 503, body: { received: false, error: 'order_unavailable' } });
        expect(CustomObjectMgr.all('QasimhaWebhookEvent')).toHaveLength(0);
        expect(WebhookHandler.handle(first, deps([apiOrder()])).body.outcome).toBe('placed');
        const notFound = Object.assign(new Error('gone'), { name: 'QasimhaError', kind: 'not_found', code: 'NOT_FOUND' });
        OrderMgr.reset();
        storeOrder();
        expect(WebhookHandler.handle(signed(event()), deps([notFound]))).toEqual({ status: 200, body: { received: true, ignored: 'api_not_found' } });
    });

    test('a confirmed payment on an already failed store order is flagged for review', () => {
        const order = storeOrder({ status: Order.ORDER_STATUS_FAILED });
        expect(WebhookHandler.handle(signed(event()), deps([apiOrder()])).body.outcome).toBe('confirmed_on_failed_order');
        expect(order.notes[0].subject).toContain('after the store order failed');
        expect(dwLogger.lines.some((line) => line.level === 'error')).toBe(true);
    });
});
