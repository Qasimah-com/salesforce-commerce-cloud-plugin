'use strict';

var Logger = require('./Logger');

function Order() {
    return require('dw/order/Order');
}

function statusValue(order) {
    var status = order.getStatus();
    return status && typeof status === 'object' && 'value' in status ? status.value : status;
}

function isCreated(order) {
    return statusValue(order) === Order().ORDER_STATUS_CREATED;
}

function isFailed(order) {
    return statusValue(order) === Order().ORDER_STATUS_FAILED;
}

function isCancelled(order) {
    return statusValue(order) === Order().ORDER_STATUS_CANCELLED;
}

function isPlaced(order) {
    var status = statusValue(order);
    var O = Order();
    return status === O.ORDER_STATUS_NEW || status === O.ORDER_STATUS_OPEN || status === O.ORDER_STATUS_COMPLETED;
}

function note(order, subject, text) {
    var Transaction = require('dw/system/Transaction');
    Transaction.wrap(function () {
        order.addNote(String(subject).substring(0, 250), String(text).substring(0, 3900));
    });
}

function setCustom(order, fields) {
    var Transaction = require('dw/system/Transaction');
    Transaction.wrap(function () {
        Object.keys(fields).forEach(function (key) {
            order.custom[key] = fields[key];
        });
    });
}

function markPaid(order, apiOrder, source) {
    var Transaction = require('dw/system/Transaction');
    var OrderMgr = require('dw/order/OrderMgr');
    var O = Order();
    var log = Logger.forCategory('order');
    var placed = false;
    Transaction.wrap(function () {
        var status = OrderMgr.placeOrder(order);
        if (status && status.error) {
            throw new Error('placeOrder failed: ' + (status.message || status.code || 'unknown'));
        }
        order.setConfirmationStatus(O.CONFIRMATION_STATUS_CONFIRMED);
        order.setExportStatus(O.EXPORT_STATUS_READY);
        order.setPaymentStatus(O.PAYMENT_STATUS_PAID);
        order.custom.qasimhaStatus = apiOrder.status;
        var instruments = order.getPaymentInstruments('QASIMHA').toArray();
        instruments.forEach(function (instrument) {
            var transaction = instrument.getPaymentTransaction();
            if (transaction) {
                transaction.setTransactionID(apiOrder.id);
                transaction.setType(require('dw/order/PaymentTransaction').TYPE_CAPTURE);
            }
        });
        order.addNote('Qasimha payment confirmed', 'Qasimha order ' + apiOrder.id + ' is ' + apiOrder.status + ' (' + source + ').');
        placed = true;
    });
    log.info('[order] placed', { orderNo: order.getOrderNo(), qasimhaOrderId: apiOrder.id, source: source });
    return placed;
}

function fail(order, reason, source) {
    var Transaction = require('dw/system/Transaction');
    var OrderMgr = require('dw/order/OrderMgr');
    var log = Logger.forCategory('order');
    if (!isCreated(order)) {
        return false;
    }
    Transaction.wrap(function () {
        order.custom.qasimhaStatus = reason;
        order.addNote('Qasimha payment not completed', reason + ' (' + source + ').');
        OrderMgr.failOrder(order, true);
    });
    log.info('[order] failed', { orderNo: order.getOrderNo(), reason: reason, source: source });
    return true;
}

function cancel(order, reason, source) {
    var Transaction = require('dw/system/Transaction');
    var OrderMgr = require('dw/order/OrderMgr');
    var log = Logger.forCategory('order');
    if (isCreated(order)) {
        return fail(order, reason, source);
    }
    if (!isPlaced(order)) {
        return false;
    }
    var cancelled = false;
    Transaction.wrap(function () {
        var status = OrderMgr.cancelOrder(order);
        cancelled = !(status && status.error);
        order.custom.qasimhaStatus = reason;
        order.addNote(cancelled ? 'Qasimha order voided' : 'Qasimha order voided - store order not cancelled',
            reason + ' (' + source + ').' + (cancelled ? '' : ' Review the order manually.'));
    });
    log.info('[order] cancel', { orderNo: order.getOrderNo(), cancelled: cancelled, reason: reason, source: source });
    return cancelled;
}

function sendConfirmation(order, localeId) {
    try {
        var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
        if (COHelpers && typeof COHelpers.sendConfirmationEmail === 'function') {
            COHelpers.sendConfirmationEmail(order, localeId || order.getCustomerLocaleID());
        }
    } catch (e) {
        Logger.forCategory('order').warn('[order] confirmation email not sent', { orderNo: order.getOrderNo(), error: e && e.message });
    }
}

module.exports = {
    statusValue: statusValue,
    isCreated: isCreated,
    isFailed: isFailed,
    isCancelled: isCancelled,
    isPlaced: isPlaced,
    note: note,
    setCustom: setCustom,
    markPaid: markPaid,
    fail: fail,
    cancel: cancel,
    sendConfirmation: sendConfirmation
};
