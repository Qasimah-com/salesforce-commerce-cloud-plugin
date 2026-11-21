'use strict';

var Config = require('*/cartridge/scripts/qasimha/Config');

var MESSAGES = {
    declined: 'qasimha.message.declined',
    not_completed: 'qasimha.message.not.completed',
    cancelled: 'qasimha.message.cancelled',
    unavailable: 'qasimha.message.unavailable'
};

function wantsWidget(action) {
    if (action === 'Product-Show') {
        return Config.widgetProduct();
    }
    if (action === 'Cart-Show') {
        return Config.widgetCart();
    }
    return action === 'Checkout-Begin' || action === 'Qasimha-Return' || action === 'Qasimha-Cancel';
}

function htmlHead(pdict) {
    var action = pdict && pdict.action ? String(pdict.action) : '';
    var publicKey = Config.publishableKey();
    if (!Config.isEnabled() || !publicKey || !wantsWidget(action)) {
        return;
    }
    var ISML = require('dw/template/ISML');
    ISML.renderTemplate('common/qasimhaScripts', {
        qasimha: {
            publicKey: publicKey,
            lang: Config.language(request.getLocale()),
            action: action
        }
    });
}

function afterHeader(pdict) {
    var action = pdict && pdict.action ? String(pdict.action) : '';
    if (action !== 'Checkout-Begin' && action !== 'Cart-Show') {
        return;
    }
    var code = request.httpParameterMap.get('qasimhaError').stringValue;
    if (!code || !MESSAGES[code]) {
        return;
    }
    var ISML = require('dw/template/ISML');
    ISML.renderTemplate('checkout/qasimhaMessage', { qasimhaMessageKey: MESSAGES[code], qasimhaMessageCode: code });
}

module.exports = {
    MESSAGES: MESSAGES,
    htmlHead: htmlHead,
    afterHeader: afterHeader
};
