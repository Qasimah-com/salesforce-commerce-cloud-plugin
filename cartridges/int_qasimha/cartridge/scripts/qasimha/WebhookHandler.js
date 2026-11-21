'use strict';

var Logger = require('./Logger');
var Config = require('./Config');
var Crypto = require('./Crypto');
var WebhookVerifier = require('./WebhookVerifier');
var OrderOutcomeRule = require('./OrderOutcomeRule');
var OrderState = require('./OrderState');
var QasimhaClient = require('./QasimhaClient');

var EVENT_OBJECT = 'QasimhaWebhookEvent';
var REFUND_EVENTS = { 'order.reversed': true, 'order.refunded': true, 'order.partially_refunded': true };
var VOID_EVENTS = { 'order.voided': true, 'order.cancelled': true };
var FULFIL_EVENTS = { 'order.fulfilled': true, 'order.partially_fulfilled': true };

function answer(status, body) {
    return { status: status, body: body };
}

function remember(event) {
    var CustomObjectMgr = require('dw/object/CustomObjectMgr');
    var Transaction = require('dw/system/Transaction');
    if (CustomObjectMgr.getCustomObject(EVENT_OBJECT, event.id)) {
        return null;
    }
    var record = null;
    try {
        Transaction.wrap(function () {
            record = CustomObjectMgr.createCustomObject(EVENT_OBJECT, event.id);
            record.custom.eventType = event.type || '';
            record.custom.orderReferenceId = event.orderReferenceId || '';
            record.custom.qasimhaOrderId = event.orderId || '';
            record.custom.receivedAt = new Date();
            record.custom.outcome = 'received';
        });
    } catch (e) {
        return null;
    }
    return record;
}

function conclude(record, outcome) {
    var Transaction = require('dw/system/Transaction');
    if (!record) {
        return;
    }
    try {
        Transaction.wrap(function () {
            record.custom.outcome = String(outcome).substring(0, 250);
        });
    } catch (e) {
        Logger.forCategory('webhook').warn('[webhook] could not record the outcome', { error: e && e.message });
    }
}

function findOrder(event, log) {
    var OrderMgr = require('dw/order/OrderMgr');
    if (!event.orderReferenceId) {
        return null;
    }
    var order = OrderMgr.getOrder(event.orderReferenceId);
    if (!order) {
        log.info('[webhook] no store order for the reference', { reference: event.orderReferenceId, eventId: event.id });
        return null;
    }
    if (order.custom.qasimhaReference && order.custom.qasimhaReference !== event.orderReferenceId) {
        log.warn('[webhook] reference mismatch', { orderNo: order.getOrderNo(), eventId: event.id });
        return null;
    }
    if (event.orderId && order.custom.qasimhaOrderId && order.custom.qasimhaOrderId !== event.orderId) {
        log.warn('[webhook] qasimha order id mismatch', { orderNo: order.getOrderNo(), eventId: event.id, qasimhaOrderId: event.orderId });
        return null;
    }
    return order;
}

function apply(order, apiOrder, event, log) {
    var status = OrderOutcomeRule.normaliseStatus(apiOrder.status);
    var outcome = OrderOutcomeRule.evaluate(apiOrder, {
        reference: order.custom.qasimhaReference || order.getOrderNo(),
        totalAmount: order.getTotalGrossPrice().value
    });
    var kind = OrderOutcomeRule.classify(status);
    var type = event.type || '';
    var source = 'webhook ' + type + ' ' + event.id;

    if (REFUND_EVENTS[type]) {
        OrderState.note(order, 'Qasimha refund', 'Qasimha reported a refund of ' + (event.amount !== null ? event.amount : '?')
            + ' ' + (event.currency || '') + ' on order ' + apiOrder.id + ' (status ' + status + ', ' + source + ').');
        OrderState.setCustom(order, { qasimhaStatus: status });
        return 'refund_noted';
    }
    if (VOID_EVENTS[type] || kind === 'closed') {
        if (OrderState.isCreated(order)) {
            OrderState.fail(order, status, source);
            return 'failed';
        }
        if (OrderState.isPlaced(order)) {
            return OrderState.cancel(order, status, source) ? 'cancelled' : 'cancel_refused';
        }
        return 'ignored';
    }
    if (outcome.paid) {
        if (OrderState.isCreated(order)) {
            OrderState.markPaid(order, apiOrder, source);
            OrderState.sendConfirmation(order, order.getCustomerLocaleID());
            return 'placed';
        }
        if (OrderState.isFailed(order)) {
            OrderState.note(order, 'Qasimha payment confirmed after the store order failed',
                'Qasimha order ' + apiOrder.id + ' is Confirmed but the store order was already failed. Review it manually (' + source + ').');
            log.error('[webhook] confirmed payment on a failed store order', { orderNo: order.getOrderNo(), qasimhaOrderId: apiOrder.id });
            return 'confirmed_on_failed_order';
        }
        OrderState.setCustom(order, { qasimhaStatus: status });
        return 'already_placed';
    }
    if (kind === 'declined') {
        if (OrderState.isCreated(order)) {
            OrderState.fail(order, status, source);
            return 'failed';
        }
        return 'ignored';
    }
    if (kind === 'confirmed') {
        OrderState.note(order, 'Qasimha payment not applied', 'Qasimha order ' + apiOrder.id + ' is Confirmed but the '
            + outcome.reason + ' does not match the store order (' + source + '). Review it manually.');
        log.error('[webhook] confirmed order does not match the store order', {
            orderNo: order.getOrderNo(), qasimhaOrderId: apiOrder.id, reason: outcome.reason
        });
        return 'mismatch_' + outcome.reason;
    }
    if (FULFIL_EVENTS[type] || kind === 'after_payment') {
        OrderState.note(order, 'Qasimha status update', 'Qasimha order ' + apiOrder.id + ' is ' + status + ' (' + source + ').');
        OrderState.setCustom(order, { qasimhaStatus: status });
        return 'noted';
    }
    OrderState.setCustom(order, { qasimhaStatus: status });
    return 'no_change';
}

function handle(delivery, deps) {
    var log = Logger.forCategory('webhook');
    var secret = Config.webhookSecret();
    if (!secret) {
        log.error('[webhook] rejected: no webhook secret configured', {});
        return answer(401, { received: false, error: 'no_secret' });
    }
    var event;
    try {
        event = WebhookVerifier.constructEvent(delivery.body, delivery.headers, secret, {
            hmacHex: Crypto.hmacSha256Hex,
            tolerance: WebhookVerifier.DEFAULT_TOLERANCE_SECONDS,
            now: deps && deps.now
        });
    } catch (e) {
        var reason = e && e.reason ? e.reason : 'invalid';
        log.warn('[webhook] rejected', { reason: reason });
        return answer(reason === 'malformed_body' ? 400 : 401, { received: false, error: reason });
    }
    if (!event.id) {
        log.warn('[webhook] rejected: no event id', {});
        return answer(400, { received: false, error: 'missing_event_id' });
    }
    var record = remember(event);
    if (!record) {
        log.info('[webhook] duplicate delivery ignored', { eventId: event.id, type: event.type });
        return answer(200, { received: true, duplicate: true });
    }
    if (event.type === 'ping' || !event.orderReferenceId) {
        conclude(record, 'ignored');
        return answer(200, { received: true, ignored: event.type === 'ping' ? 'ping' : 'no_reference' });
    }
    var order = findOrder(event, log);
    if (!order) {
        conclude(record, 'order_not_found');
        return answer(200, { received: true, ignored: 'order_not_found' });
    }
    var qasimhaOrderId = order.custom.qasimhaOrderId || event.orderId;
    if (!qasimhaOrderId) {
        conclude(record, 'no_qasimha_order_id');
        return answer(200, { received: true, ignored: 'no_qasimha_order_id' });
    }
    var apiOrder;
    try {
        apiOrder = (deps && deps.client ? deps.client : require('./Api').client({ language: 'en' })).getOrder(qasimhaOrderId);
    } catch (e) {
        var kind = QasimhaClient.isQasimhaError(e) ? e.kind : 'unexpected';
        log.error('[webhook] could not read the order back', {
            eventId: event.id,
            orderNo: order.getOrderNo(),
            qasimhaOrderId: qasimhaOrderId,
            kind: kind,
            code: e && e.code,
            requestId: e && e.requestId
        });
        var retry = kind === 'connection' || kind === 'server' || kind === 'rate_limit' || kind === 'unexpected';
        conclude(record, retry ? 'retry' : 'api_' + kind);
        if (retry) {
            var Transaction = require('dw/system/Transaction');
            var CustomObjectMgr = require('dw/object/CustomObjectMgr');
            try {
                Transaction.wrap(function () { CustomObjectMgr.remove(record); });
            } catch (removeError) {
                log.warn('[webhook] could not release the event record', { eventId: event.id });
            }
            return answer(503, { received: false, error: 'order_unavailable' });
        }
        return answer(200, { received: true, ignored: 'api_' + kind });
    }
    var outcome;
    try {
        outcome = apply(order, apiOrder, event, log);
    } catch (e) {
        log.error('[webhook] applying the event failed', { eventId: event.id, orderNo: order.getOrderNo(), error: e && e.message });
        conclude(record, 'error');
        return answer(500, { received: false, error: 'apply_failed' });
    }
    conclude(record, outcome);
    log.info('[webhook] processed', {
        eventId: event.id, type: event.type, orderNo: order.getOrderNo(), qasimhaOrderId: qasimhaOrderId, outcome: outcome
    });
    return answer(200, { received: true, outcome: outcome });
}

module.exports = {
    EVENT_OBJECT: EVENT_OBJECT,
    handle: handle,
    apply: apply
};
