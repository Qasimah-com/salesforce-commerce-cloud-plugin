'use strict';

var Logger = require('*/cartridge/scripts/qasimha/Logger');
var QasimhaClient = require('*/cartridge/scripts/qasimha/QasimhaClient');
var OrderState = require('*/cartridge/scripts/qasimha/OrderState');

var TERMINAL_KINDS = { validation: true, not_found: true, conflict: true, permission: true };

function fulfilmentBody(order) {
    var shipment = order.getDefaultShipment();
    var method = shipment ? shipment.getShippingMethod() : null;
    var body = {};
    if (method && method.getDisplayName()) {
        body.shippingCompany = String(method.getDisplayName()).substring(0, 100);
    }
    if (shipment && shipment.getTrackingNumber()) {
        body.trackingNumber = String(shipment.getTrackingNumber()).substring(0, 100);
    }
    return body;
}

function fulfilOne(order, client, log) {
    var qasimhaOrderId = order.custom.qasimhaOrderId;
    try {
        var result = client.fulfill(qasimhaOrderId, fulfilmentBody(order));
        OrderState.setCustom(order, {
            qasimhaFulfilled: true,
            qasimhaStatus: result && result.status ? result.status : order.custom.qasimhaStatus
        });
        OrderState.note(order, 'Qasimha fulfilment reported',
            'Qasimha order ' + qasimhaOrderId + ' fulfilled' + (result && result.status ? ' (' + result.status + ')' : '') + '.');
        log.info('[fulfilment] reported', { orderNo: order.getOrderNo(), qasimhaOrderId: qasimhaOrderId, status: result && result.status });
        return true;
    } catch (e) {
        var kind = QasimhaClient.isQasimhaError(e) ? e.kind : 'unexpected';
        log.error('[fulfilment] not reported', { orderNo: order.getOrderNo(), qasimhaOrderId: qasimhaOrderId, kind: kind, code: e && e.code, requestId: e && e.requestId });
        if (TERMINAL_KINDS[kind]) {
            OrderState.setCustom(order, { qasimhaFulfilled: true });
            OrderState.note(order, 'Qasimha fulfilment refused', 'Qasimha answered ' + (e.code || kind) + ' for order ' + qasimhaOrderId + '; not retried.');
            return true;
        }
        return false;
    }
}

function execute(parameters) {
    var OrderMgr = require('dw/order/OrderMgr');
    var Order = require('dw/order/Order');
    var Status = require('dw/system/Status');
    var Api = require('*/cartridge/scripts/qasimha/Api');
    var log = Logger.forCategory('fulfilment');
    var lookback = parseInt(parameters && parameters.LookbackDays, 10);
    if (!(lookback > 0)) {
        lookback = 30;
    }
    var since = new Date(Date.now() - lookback * 24 * 60 * 60 * 1000);
    var client = Api.client({ language: 'en' });
    var counts = { candidates: 0, fulfilled: 0, failed: 0 };
    OrderMgr.processOrders(function (order) {
        counts.candidates++;
        if (!OrderState.isPlaced(order) || order.custom.qasimhaFulfilled === true || !order.custom.qasimhaOrderId) {
            return;
        }
        if (fulfilOne(order, client, log)) {
            counts.fulfilled++;
        } else {
            counts.failed++;
        }
    }, 'custom.qasimhaOrderId != NULL AND (custom.qasimhaFulfilled = NULL OR custom.qasimhaFulfilled = {0}) AND shippingStatus = {1} AND lastModified >= {2}',
    false, Order.SHIPPING_STATUS_SHIPPED, since);
    log.info('[fulfilment] run finished', counts);
    var summary = counts.fulfilled + ' fulfilled, ' + counts.failed + ' failed of ' + counts.candidates + ' candidates';
    return counts.failed > 0 ? new Status(Status.ERROR, 'ERROR', summary) : new Status(Status.OK, 'OK', summary);
}

module.exports = {
    execute: execute,
    fulfilOne: fulfilOne,
    fulfilmentBody: fulfilmentBody
};
