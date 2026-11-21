'use strict';

var server = require('server');

server.extend(module.superModule);

server.append('Show', function (req, res, next) {
    var BasketMgr = require('dw/order/BasketMgr');
    var Config = require('*/cartridge/scripts/qasimha/Config');
    var Money = require('*/cartridge/scripts/qasimha/Money');
    var viewData = res.getViewData();
    var basket = BasketMgr.getCurrentBasket();
    var total = basket ? basket.getTotalGrossPrice() : null;
    var priced = Boolean(total) && total.available !== false && total.value > 0;
    viewData.qasimha = {
        show: priced && Config.isEnabled() && Config.widgetCart() && Boolean(Config.publishableKey())
            && Config.isCurrencySupported(basket.getCurrencyCode()),
        amount: priced ? Money.formatAmount(total.value) : null,
        lang: Config.language(req.locale.id)
    };
    res.setViewData(viewData);
    next();
});

module.exports = server.exports();
