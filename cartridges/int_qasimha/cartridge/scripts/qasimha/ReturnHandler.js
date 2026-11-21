'use strict';

var Logger = require('./Logger');
var ReturnUrl = require('./ReturnUrl');
var WebhookVerifier = require('./WebhookVerifier');
var OrderOutcomeRule = require('./OrderOutcomeRule');
var OrderState = require('./OrderState');
var QasimhaClient = require('./QasimhaClient');

function checkoutError(code) {
    return { action: 'redirect', route: 'Checkout-Begin', params: { stage: 'payment', qasimhaError: code } };
}

function cartError(code) {
    return { action: 'redirect', route: 'Cart-Show', params: { qasimhaError: code } };
}

function confirm(order) {
    return { action: 'confirm', orderNo: order.getOrderNo(), orderToken: order.getOrderToken() };
}

function pending(order) {
    return { action: 'pending', orderNo: order.getOrderNo() };
}

function loadOrder(parsed, log) {
    var OrderMgr = require('dw/order/OrderMgr');
    if (!parsed.order || !parsed.token) {
        log.warn('[return] rejected: missing order or token', {});
        return null;
    }
    var order = OrderMgr.getOrder(parsed.order);
    if (!order) {
        log.warn('[return] rejected: unknown order', { orderNo: parsed.order });
        return null;
    }
    var stored = order.custom.qasimhaToken;
    if (!stored || !WebhookVerifier.constantTimeEquals(String(stored), parsed.token)) {
        log.warn('[return] rejected: token mismatch', { orderNo: parsed.order });
        return null;
    }
    return order;
}

function readBack(order, client, log) {
    var qasimhaOrderId = order.custom.qasimhaOrderId;
    if (!qasimhaOrderId) {
        return { order: null, reachable: true };
    }
    try {
        return { order: client.getOrder(qasimhaOrderId), reachable: true };
    } catch (e) {
        var kind = QasimhaClient.isQasimhaError(e) ? e.kind : 'unexpected';
        log.error('[return] could not read the order back', {
            orderNo: order.getOrderNo(), qasimhaOrderId: qasimhaOrderId, kind: kind, code: e && e.code, requestId: e && e.requestId
        });
        return { order: null, reachable: kind === 'not_found' || kind === 'authentication' || kind === 'permission' };
    }
}

function closeOpenOrder(order, client, log) {
    var qasimhaOrderId = order.custom.qasimhaOrderId;
    if (!qasimhaOrderId) {
        return true;
    }
    try {
        client.cancel(qasimhaOrderId);
        return true;
    } catch (e) {
        var kind = QasimhaClient.isQasimhaError(e) ? e.kind : 'unexpected';
        if (kind === 'validation' || kind === 'conflict' || kind === 'not_found') {
            return true;
        }
        log.warn('[return] could not cancel the open Qasimha order', { orderNo: order.getOrderNo(), qasimhaOrderId: qasimhaOrderId, kind: kind });
        return false;
    }
}

function handle(params, context) {
    var log = Logger.forCategory('return');
    var ctx = context || {};
    var parsed = ReturnUrl.parse(params);
    var order = loadOrder(parsed, log);
    if (!order) {
        return cartError('not_completed');
    }
    var source = ctx.cancel ? 'cancel route' : 'return route';
    if (OrderState.isPlaced(order)) {
        return confirm(order);
    }
    if (OrderState.isFailed(order) || OrderState.isCancelled(order)) {
        return checkoutError(order.custom.qasimhaStatus === 'Declined' ? 'declined' : 'not_completed');
    }
    if (!order.custom.qasimhaOrderId) {
        OrderState.fail(order, 'no Qasimha order', source);
        return checkoutError('not_completed');
    }
    var client = ctx.client || require('./Api').client({ language: ctx.language || 'en' });
    var read = readBack(order, client, log);
    var apiOrder = read.order;
    var outcome = OrderOutcomeRule.evaluate(apiOrder, {
        reference: order.custom.qasimhaReference || order.getOrderNo(),
        totalAmount: order.getTotalGrossPrice().value
    });
    var status = apiOrder ? OrderOutcomeRule.normaliseStatus(apiOrder.status) : null;
    var kind = OrderOutcomeRule.classify(status);
    log.info('[return] evaluated', {
        orderNo: order.getOrderNo(), qasimhaOrderId: order.custom.qasimhaOrderId, status: status, returnStatus: parsed.status,
        outcome: parsed.outcome, paid: outcome.paid, reason: outcome.reason
    });

    if (outcome.paid) {
        OrderState.markPaid(order, apiOrder, source);
        OrderState.sendConfirmation(order, ctx.locale);
        return confirm(order);
    }
    if (kind === 'confirmed') {
        OrderState.note(order, 'Qasimha payment not applied', 'Qasimha order ' + apiOrder.id + ' is Confirmed but the ' + outcome.reason
            + ' does not match the store order (' + source + '). Review it manually.');
        log.error('[return] confirmed order does not match the store order', { orderNo: order.getOrderNo(), reason: outcome.reason });
        return pending(order);
    }
    if (kind === 'declined') {
        OrderState.fail(order, 'Declined', source);
        return checkoutError('declined');
    }
    if (kind === 'closed') {
        OrderState.fail(order, status, source);
        return ctx.cancel || parsed.outcome === 'cancel' ? cartError('cancelled') : checkoutError('not_completed');
    }
    var shopperGaveUp = ctx.cancel || parsed.outcome === 'cancel' || parsed.outcome === 'failure'
        || parsed.status === 'cancelled' || parsed.status === 'failed' || parsed.status === 'expired' || parsed.status === 'declined';
    if (kind === 'open' && shopperGaveUp) {
        if (closeOpenOrder(order, client, log)) {
            OrderState.fail(order, parsed.status || 'cancelled', source);
            return ctx.cancel || parsed.outcome === 'cancel' || parsed.status === 'cancelled' ? cartError('cancelled') : checkoutError('not_completed');
        }
        return pending(order);
    }
    if (!read.reachable) {
        OrderState.note(order, 'Qasimha status unknown', 'The Qasimha API could not be reached when the shopper returned (' + source + ').');
        return pending(order);
    }
    if (kind === 'open' || kind === 'unknown' || kind === 'after_payment') {
        OrderState.note(order, 'Qasimha payment not confirmed', 'Qasimha order ' + order.custom.qasimhaOrderId + ' is ' + (status || 'unknown')
            + ' when the shopper returned (' + source + ').');
        return pending(order);
    }
    OrderState.fail(order, status || 'unknown', source);
    return checkoutError('not_completed');
}

module.exports = {
    handle: handle
};
