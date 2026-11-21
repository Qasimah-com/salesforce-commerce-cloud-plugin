'use strict';

var METHOD_ID = 'QASIMHA';

var Logger = require('*/cartridge/scripts/qasimha/Logger');
var Config = require('*/cartridge/scripts/qasimha/Config');
var Money = require('*/cartridge/scripts/qasimha/Money');
var QasimhaClient = require('*/cartridge/scripts/qasimha/QasimhaClient');

function unavailable() {
    var Resource = require('dw/web/Resource');
    return { error: true, fieldErrors: [], serverErrors: [Resource.msg('qasimha.error.unavailable', 'qasimha', null)] };
}

function Handle(basket) {
    var Transaction = require('dw/system/Transaction');
    var log = Logger.forCategory('payment');
    var total = basket.getTotalGrossPrice();
    if (!total || total.available === false || !Config.isAvailableFor(basket.getCurrencyCode(), total.value)) {
        log.info('[payment] method not available for this basket', { currency: basket.getCurrencyCode(), amount: total ? Money.formatAmount(total.value) : null });
        return unavailable();
    }
    var instruments = basket.getPaymentInstruments().toArray();
    var hasGiftCertificate = instruments.some(function (instrument) {
        return instrument.getPaymentMethod() === 'GIFT_CERTIFICATE';
    });
    if (hasGiftCertificate) {
        log.info('[payment] method not available with gift certificates', {});
        return unavailable();
    }
    Transaction.wrap(function () {
        instruments.forEach(function (instrument) {
            basket.removePaymentInstrument(instrument);
        });
        basket.createPaymentInstrument(METHOD_ID, total);
    });
    return { fieldErrors: {}, serverErrors: [], error: false };
}

function Authorize(orderNumber, paymentInstrument, paymentProcessor) {
    var OrderMgr = require('dw/order/OrderMgr');
    var Transaction = require('dw/system/Transaction');
    var URLUtils = require('dw/web/URLUtils');
    var Site = require('dw/system/Site');
    var Crypto = require('*/cartridge/scripts/qasimha/Crypto');
    var ReturnUrl = require('*/cartridge/scripts/qasimha/ReturnUrl');
    var OrderSnapshot = require('*/cartridge/scripts/qasimha/OrderSnapshot');
    var SessionRequestBuilder = require('*/cartridge/scripts/qasimha/SessionRequestBuilder');
    var Api = require('*/cartridge/scripts/qasimha/Api');
    var log = Logger.forCategory('payment');

    var order = OrderMgr.getOrder(orderNumber);
    if (!order) {
        log.error('[payment] order not found', { orderNo: orderNumber });
        return { error: true, fieldErrors: [], serverErrors: [] };
    }
    var token = Crypto.randomHex(32);
    var urls = ReturnUrl.merchantUrls(function (action, params) {
        return URLUtils.https(action, 'order', params.order, 'token', params.token, 'outcome', params.outcome).toString();
    }, order.getOrderNo(), token);
    var locale = request.getLocale();
    var body;
    try {
        body = SessionRequestBuilder.build(OrderSnapshot.fromOrder(order, { locale: locale, siteName: Site.getCurrent().getName() }), urls);
    } catch (e) {
        log.error('[payment] the order cannot be expressed as a session request', { orderNo: order.getOrderNo(), field: e && e.field, error: e && e.message });
        return { error: true, fieldErrors: [], serverErrors: [] };
    }
    Transaction.wrap(function () {
        order.custom.qasimhaToken = token;
        order.custom.qasimhaReference = body.orderReferenceId;
    });
    var session;
    try {
        session = Api.client({ language: Config.language(locale) }).createSession(body);
    } catch (e) {
        if (QasimhaClient.isQasimhaError(e) && e.kind === 'duplicate_reference' && e.existingOrderId && e.existingPaymentUrl) {
            log.info('[payment] duplicate reference, reusing the existing session', { orderNo: order.getOrderNo(), qasimhaOrderId: e.existingOrderId });
            session = { orderId: e.existingOrderId, paymentUrl: e.existingPaymentUrl, status: e.existingStatus, requestId: e.requestId };
        } else {
            var kind = QasimhaClient.isQasimhaError(e) ? e.kind : 'unexpected';
            log.error('[payment] session not created', {
                orderNo: order.getOrderNo(), kind: kind, code: e && e.code, httpStatus: e && e.httpStatus, requestId: e && e.requestId,
                fields: e && e.errors ? e.errors.map(function (entry) { return entry.field; }).join(',') : ''
            });
            Transaction.wrap(function () {
                order.addNote('Qasimha session not created', 'kind=' + kind + ' code=' + (e && e.code) + ' request=' + (e && e.requestId));
            });
            return { error: true, declined: kind === 'declined', fieldErrors: [], serverErrors: [] };
        }
    }
    if (!session.paymentUrl) {
        log.error('[payment] session has no payment URL', { orderNo: order.getOrderNo(), qasimhaOrderId: session.orderId, requestId: session.requestId });
        return { error: true, fieldErrors: [], serverErrors: [] };
    }
    Transaction.wrap(function () {
        var transaction = paymentInstrument.getPaymentTransaction();
        transaction.setTransactionID(session.orderId);
        transaction.setPaymentProcessor(paymentProcessor);
        transaction.setType(require('dw/order/PaymentTransaction').TYPE_AUTH);
        order.custom.qasimhaOrderId = session.orderId;
        order.custom.qasimhaPaymentUrl = session.paymentUrl;
        order.custom.qasimhaStatus = session.status || 'AwaitingCheckout';
        order.custom.qasimhaFulfilled = false;
        order.addNote('Qasimha session created', 'Qasimha order ' + session.orderId + ' reference ' + body.orderReferenceId + ' request ' + (session.requestId || ''));
    });
    log.info('[payment] session created', { orderNo: order.getOrderNo(), qasimhaOrderId: session.orderId, requestId: session.requestId, status: session.status });
    return { authorized: true, error: false, redirectUrl: session.paymentUrl, fieldErrors: [], serverErrors: [] };
}

module.exports = {
    METHOD_ID: METHOD_ID,
    Handle: Handle,
    Authorize: Authorize
};
