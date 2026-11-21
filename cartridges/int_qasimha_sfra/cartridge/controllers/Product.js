'use strict';

var server = require('server');

server.extend(module.superModule);

function displayedAmount(price) {
    if (!price || typeof price !== 'object') {
        return null;
    }
    var sales = price.type === 'range' && price.min ? price.min.sales : price.sales;
    if (!sales || typeof sales.value !== 'number' || sales.value <= 0) {
        return null;
    }
    return { value: sales.value, currency: sales.currency };
}

server.append('Show', function (req, res, next) {
    var Config = require('*/cartridge/scripts/qasimha/Config');
    var Money = require('*/cartridge/scripts/qasimha/Money');
    var viewData = res.getViewData();
    var amount = displayedAmount(viewData.product && viewData.product.price);
    viewData.qasimha = {
        show: Boolean(amount) && Config.isEnabled() && Config.widgetProduct() && Boolean(Config.publishableKey())
            && Config.isCurrencySupported(amount ? amount.currency : null),
        amount: amount ? Money.formatAmount(amount.value) : null,
        lang: Config.language(req.locale.id)
    };
    res.setViewData(viewData);
    next();
});

module.exports = server.exports();
