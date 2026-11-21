'use strict';

var server = require('server');

server.extend(module.superModule);

server.append('Begin', function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var Config = require('*/cartridge/scripts/qasimha/Config');
    var Money = require('*/cartridge/scripts/qasimha/Money');
    var viewData = res.getViewData();
    var basket = BasketMgr.getCurrentBasket();
    if (!basket) {
        return next();
    }
    var total = basket.getTotalGrossPrice();
    var priced = Boolean(total) && total.available !== false;
    var available = priced && Config.isAvailableFor(basket.getCurrencyCode(), total.value);
    var payment = viewData.order && viewData.order.billing && viewData.order.billing.payment;
    if (!available && payment && Array.isArray(payment.applicablePaymentMethods)) {
        payment.applicablePaymentMethods = payment.applicablePaymentMethods.filter(function (method) {
            return method.ID !== 'QASIMHA';
        });
    }
    viewData.qasimha = {
        available: available,
        amount: priced ? Money.formatAmount(total.value) : null,
        publicKey: Config.publishableKey(),
        lang: Config.language(req.locale.id)
    };
    res.setViewData(viewData);
    return next();
});

module.exports = server.exports();
