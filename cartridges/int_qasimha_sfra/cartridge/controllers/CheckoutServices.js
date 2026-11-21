'use strict';

var server = require('server');

server.extend(module.superModule);

var METHOD_ID = 'QASIMHA';

function isQasimhaBasket(basket) {
    return !basket.getPaymentInstruments(METHOD_ID).empty;
}

server.prepend('PlaceOrder', server.middleware.https, function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var currentBasket = BasketMgr.getCurrentBasket();
    if (!currentBasket || !isQasimhaBasket(currentBasket)) {
        return next();
    }

    var Resource = require('dw/web/Resource');
    var Transaction = require('dw/system/Transaction');
    var URLUtils = require('dw/web/URLUtils');
    var OrderMgr = require('dw/order/OrderMgr');
    var PaymentMgr = require('dw/order/PaymentMgr');
    var HookMgr = require('dw/system/HookMgr');
    var CSRFProtection = require('dw/web/CSRFProtection');
    var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
    var validationHelpers = require('*/cartridge/scripts/helpers/basketValidationHelpers');
    var basketCalculationHelpers = require('*/cartridge/scripts/helpers/basketCalculationHelpers');
    var Logger = require('*/cartridge/scripts/qasimha/Logger');
    var Config = require('*/cartridge/scripts/qasimha/Config');
    var log = Logger.forCategory('payment');

    var basketTotal = currentBasket.getTotalGrossPrice();
    if (!basketTotal || basketTotal.available === false || !Config.isAvailableFor(currentBasket.getCurrencyCode(), basketTotal.value)) {
        res.json({
            error: true,
            errorStage: { stage: 'payment', step: 'paymentInstrument' },
            errorMessage: Resource.msg('qasimha.error.unavailable', 'qasimha', null)
        });
        return this.emit('route:Complete', req, res);
    }
    var validatedProducts = validationHelpers.validateProducts(currentBasket);
    if (validatedProducts.error) {
        res.json({ error: true, cartError: true, fieldErrors: [], serverErrors: [], redirectUrl: URLUtils.url('Cart-Show').toString() });
        return this.emit('route:Complete', req, res);
    }
    if (req.session.privacyCache.get('fraudDetectionStatus')) {
        res.json({ error: true, cartError: true, redirectUrl: URLUtils.url('Error-ErrorCode', 'err', '01').toString(), errorMessage: Resource.msg('error.technical', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }
    if (currentBasket.defaultShipment.shippingAddress === null) {
        res.json({ error: true, errorStage: { stage: 'shipping', step: 'address' }, errorMessage: Resource.msg('error.no.shipping.address', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }
    if (!currentBasket.billingAddress) {
        res.json({ error: true, errorStage: { stage: 'payment', step: 'billingAddress' }, errorMessage: Resource.msg('error.no.billing.address', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }
    Transaction.wrap(function () {
        basketCalculationHelpers.calculateTotals(currentBasket);
    });
    var validPayment = COHelpers.validatePayment(req, currentBasket);
    if (validPayment.error) {
        res.json({ error: true, errorStage: { stage: 'payment', step: 'paymentInstrument' }, errorMessage: Resource.msg('error.payment.not.valid', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }
    var calculatedPaymentTransactionTotal = COHelpers.calculatePaymentTransaction(currentBasket);
    if (calculatedPaymentTransactionTotal.error) {
        res.json({ error: true, errorMessage: Resource.msg('error.technical', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }
    var order = COHelpers.createOrder(currentBasket);
    if (!order) {
        res.json({ error: true, errorMessage: Resource.msg('error.technical', 'checkout', null) });
        return this.emit('route:Complete', req, res);
    }

    var instruments = order.getPaymentInstruments(METHOD_ID).toArray();
    var processor = PaymentMgr.getPaymentMethod(METHOD_ID).getPaymentProcessor();
    var result = instruments.length && HookMgr.hasHook('app.payment.processor.qasimha')
        ? HookMgr.callHook('app.payment.processor.qasimha', 'Authorize', order.getOrderNo(), instruments[0], processor)
        : { error: true };
    if (!result || result.error) {
        Transaction.wrap(function () {
            OrderMgr.failOrder(order, true);
        });
        log.info('[placeorder] session not created, order failed', { orderNo: order.getOrderNo(), declined: Boolean(result && result.declined) });
        res.json({
            error: true,
            errorStage: { stage: 'payment', step: 'paymentInstrument' },
            errorMessage: Resource.msg(result && result.declined ? 'qasimha.message.declined' : 'qasimha.message.not.completed', 'qasimha', null)
        });
        return this.emit('route:Complete', req, res);
    }

    res.json({
        error: false,
        orderID: order.getOrderNo(),
        orderToken: order.getOrderToken(),
        continueUrl: URLUtils.url('Qasimha-Start', CSRFProtection.getTokenName(), CSRFProtection.generateToken()).toString()
    });
    return this.emit('route:Complete', req, res);
});

module.exports = server.exports();
