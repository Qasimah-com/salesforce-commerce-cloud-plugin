'use strict';

const OrderMgr = require('dw/order/OrderMgr');
const Order = require('dw/order/Order');
const dwLogger = require('dw/system/Logger');
const checkoutHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
const ReturnHandler = require('*/cartridge/scripts/qasimha/ReturnHandler');
const factories = require('../mocks/factories');

const TOKEN = 'b'.repeat(64);
const QASIMHA_ORDER_ID = '9a2e6c4b-1111-4c2d-8a1f-000000000001';

function storeOrder(overrides) {
    return OrderMgr.register(factories.order(Object.assign({ orderNo: '00001234', total: 1200, custom: { qasimhaOrderId: QASIMHA_ORDER_ID, qasimhaReference: '00001234', qasimhaToken: TOKEN } }, overrides || {})));
}

function apiOrder(fields) {
    return Object.assign({ id: QASIMHA_ORDER_ID, status: 'Confirmed', orderReferenceId: '00001234', totalAmount: 1200 }, fields || {});
}

function client(getResponses, cancelResponses) {
    const calls = { get: [], cancel: [] };
    const take = (queue) => {
        const next = queue.shift();
        if (next instanceof Error) {
            throw next;
        }
        return next;
    };
    return {
        calls,
        getOrder: (id) => { calls.get.push(id); return take(getResponses); },
        cancel: (id) => { calls.cancel.push(id); return take(cancelResponses || []); }
    };
}

function params(extra) {
    return Object.assign({ order: '00001234', token: TOKEN, outcome: 'success', orderId: QASIMHA_ORDER_ID, orderReferenceId: '00001234', status: 'confirmed' }, extra || {});
}

const connectionError = () => Object.assign(new Error('down'), { name: 'QasimhaError', kind: 'connection' });

describe('ReturnHandler', () => {
    beforeEach(() => {
        OrderMgr.reset();
        dwLogger.reset();
        checkoutHelpers.reset();
    });

    test('rejects a missing, unknown or mismatched token without reading the API', () => {
        const order = storeOrder();
        const api = client([apiOrder()]);
        expect(ReturnHandler.handle(params({ token: 'c'.repeat(64) }), { client: api })).toEqual({ action: 'redirect', route: 'Cart-Show', params: { qasimhaError: 'not_completed' } });
        expect(ReturnHandler.handle(params({ token: null }), { client: api }).route).toBe('Cart-Show');
        expect(ReturnHandler.handle(params({ order: 'nope' }), { client: api }).route).toBe('Cart-Show');
        expect(api.calls.get).toHaveLength(0);
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
    });

    test('places the order only when the API says Confirmed with the same reference and total', () => {
        const order = storeOrder();
        const api = client([apiOrder()]);
        const result = ReturnHandler.handle(params(), { client: api, locale: 'ar_SA' });
        expect(result).toEqual({ action: 'confirm', orderNo: '00001234', orderToken: 'tok-1234' });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_NEW);
        expect(order.getPaymentStatus().value).toBe(Order.PAYMENT_STATUS_PAID);
        expect(checkoutHelpers.sent).toEqual([{ orderNo: '00001234', locale: 'ar_SA' }]);
        expect(ReturnHandler.handle(params(), { client: client([]) })).toEqual({ action: 'confirm', orderNo: '00001234', orderToken: 'tok-1234' });
    });

    test('a return that claims success is not trusted: the API total and status decide', () => {
        const order = storeOrder();
        expect(ReturnHandler.handle(params(), { client: client([apiOrder({ totalAmount: 1100 })]) })).toEqual({ action: 'pending', orderNo: '00001234' });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
        expect(order.notes[0].subject).toBe('Qasimha payment not applied');
        expect(ReturnHandler.handle(params(), { client: client([apiOrder({ status: 'AwaitingCheckout' })]) })).toEqual({ action: 'pending', orderNo: '00001234' });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
    });

    test('declined fails the order with the neutral decline code; expired gives the not-completed code', () => {
        const declined = storeOrder();
        expect(ReturnHandler.handle(params({ outcome: 'failure', status: 'declined' }), { client: client([apiOrder({ status: 'Declined' })]) }))
            .toEqual({ action: 'redirect', route: 'Checkout-Begin', params: { stage: 'payment', qasimhaError: 'declined' } });
        expect(declined.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);
        expect(declined.reopened).toBe(true);
        expect(declined.custom.qasimhaStatus).toBe('Declined');
        expect(ReturnHandler.handle(params({ outcome: 'failure', status: 'declined' }), { client: client([]) }).params.qasimhaError).toBe('declined');

        OrderMgr.reset();
        const expired = storeOrder();
        expect(ReturnHandler.handle(params({ outcome: 'failure', status: 'expired' }), { client: client([apiOrder({ status: 'Expired' })]) }).params.qasimhaError).toBe('not_completed');
        expect(expired.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);
    });

    test('the cancel route closes an open Qasimha order, fails the store order and sends the shopper to the cart', () => {
        const order = storeOrder();
        const api = client([apiOrder({ status: 'AwaitingCheckout' })], [{ id: QASIMHA_ORDER_ID, status: 'Cancelled' }]);
        expect(ReturnHandler.handle(params({ outcome: 'cancel', status: 'cancelled' }), { client: api, cancel: true }))
            .toEqual({ action: 'redirect', route: 'Cart-Show', params: { qasimhaError: 'cancelled' } });
        expect(api.calls.cancel).toEqual([QASIMHA_ORDER_ID]);
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);
        expect(order.reopened).toBe(true);

        OrderMgr.reset();
        const alreadyClosed = storeOrder();
        const refused = client([apiOrder({ status: 'AwaitingCheckout' })], [Object.assign(new Error('INVALID_STATUS'), { name: 'QasimhaError', kind: 'validation', code: 'INVALID_STATUS' })]);
        expect(ReturnHandler.handle(params({ outcome: 'failure', status: 'failed' }), { client: refused }).params.qasimhaError).toBe('not_completed');
        expect(alreadyClosed.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);

        OrderMgr.reset();
        const unreachable = storeOrder();
        expect(ReturnHandler.handle(params({ outcome: 'cancel', status: 'cancelled' }), { client: client([apiOrder({ status: 'AwaitingCheckout' })], [connectionError()]), cancel: true }))
            .toEqual({ action: 'pending', orderNo: '00001234' });
        expect(unreachable.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
    });

    test('a paid order whose cancel URL is hit is still confirmed', () => {
        storeOrder();
        expect(ReturnHandler.handle(params({ outcome: 'cancel' }), { client: client([apiOrder()]), cancel: true }).action).toBe('confirm');
    });

    test('an unreachable API on a success return keeps the order and shows the pending page', () => {
        const order = storeOrder();
        expect(ReturnHandler.handle(params(), { client: client([connectionError()]) })).toEqual({ action: 'pending', orderNo: '00001234' });
        expect(order.getStatus().value).toBe(Order.ORDER_STATUS_CREATED);
        expect(order.notes[0].subject).toBe('Qasimha status unknown');
        OrderMgr.reset();
        const missing = storeOrder({ custom: { qasimhaToken: TOKEN } });
        expect(ReturnHandler.handle(params(), { client: client([]) }).params.qasimhaError).toBe('not_completed');
        expect(missing.getStatus().value).toBe(Order.ORDER_STATUS_FAILED);
    });
});
