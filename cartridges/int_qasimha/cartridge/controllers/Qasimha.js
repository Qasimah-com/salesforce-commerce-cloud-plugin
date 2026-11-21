'use strict';

var server = require('server');
var csrfProtection = require('*/cartridge/scripts/middleware/csrf');

var Logger = require('*/cartridge/scripts/qasimha/Logger');

function respond(res, result) {
    var URLUtils = require('dw/web/URLUtils');
    if (result.action === 'confirm') {
        res.render('checkout/qasimhaConfirm', {
            orderID: result.orderNo,
            orderToken: result.orderToken,
            continueUrl: URLUtils.url('Order-Confirm').toString()
        });
        return;
    }
    if (result.action === 'pending') {
        res.render('checkout/qasimhaPending', {
            orderNo: result.orderNo,
            continueUrl: URLUtils.url('Home-Show').toString()
        });
        return;
    }
    var params = result.params || {};
    var args = [result.route];
    Object.keys(params).forEach(function (key) {
        args.push(key);
        args.push(params[key]);
    });
    res.redirect(URLUtils.url.apply(URLUtils, args).toString());
}

server.post('Start', server.middleware.https, csrfProtection.validateRequest, function (req, res, next) {
    var OrderMgr = require('dw/order/OrderMgr');
    var URLUtils = require('dw/web/URLUtils');
    var OrderState = require('*/cartridge/scripts/qasimha/OrderState');
    var log = Logger.forCategory('payment');
    var orderNo = req.form.orderID;
    var orderToken = req.form.orderToken;
    var order = orderNo && orderToken ? OrderMgr.getOrder(orderNo, orderToken) : null;
    var currentCustomer = req.currentCustomer && req.currentCustomer.raw ? req.currentCustomer.raw : null;
    var ownedBySession = order && order.getCustomer() && currentCustomer && order.getCustomer().getID() === currentCustomer.getID();
    if (!order || !ownedBySession || !OrderState.isCreated(order) || !order.custom.qasimhaPaymentUrl) {
        log.warn('[start] rejected', { orderNo: orderNo || '', found: Boolean(order), owned: Boolean(ownedBySession) });
        res.redirect(URLUtils.url('Checkout-Begin', 'stage', 'payment', 'qasimhaError', 'not_completed').toString());
        return next();
    }
    log.info('[start] redirecting to the hosted checkout', { orderNo: order.getOrderNo(), qasimhaOrderId: order.custom.qasimhaOrderId });
    if (req.httpHeaders && String(req.httpHeaders.get('x-requested-with') || '').toLowerCase() === 'xmlhttprequest') {
        res.json({ error: false, redirectUrl: order.custom.qasimhaPaymentUrl });
        return next();
    }
    res.redirect(order.custom.qasimhaPaymentUrl);
    return next();
});

server.get('Return', server.middleware.https, function (req, res, next) {
    var ReturnHandler = require('*/cartridge/scripts/qasimha/ReturnHandler');
    var Config = require('*/cartridge/scripts/qasimha/Config');
    respond(res, ReturnHandler.handle(req.querystring, { cancel: false, locale: req.locale.id, language: Config.language(req.locale.id) }));
    next();
});

server.get('Cancel', server.middleware.https, function (req, res, next) {
    var ReturnHandler = require('*/cartridge/scripts/qasimha/ReturnHandler');
    var Config = require('*/cartridge/scripts/qasimha/Config');
    respond(res, ReturnHandler.handle(req.querystring, { cancel: true, locale: req.locale.id, language: Config.language(req.locale.id) }));
    next();
});

server.post('Webhook', function (req, res, next) {
    var WebhookHandler = require('*/cartridge/scripts/qasimha/WebhookHandler');
    var result = WebhookHandler.handle({
        body: request.httpParameterMap.requestBodyAsString,
        headers: request.httpHeaders
    });
    res.setStatusCode(result.status);
    res.json(result.body);
    next();
});

module.exports = server.exports();
