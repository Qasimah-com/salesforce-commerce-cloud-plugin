'use strict';

const path = require('path');

describe('qasimha-checkout.js', () => {
    let helpers;

    beforeAll(() => {
        global.window = {};
        global.document = { readyState: 'complete', querySelector: () => null, addEventListener: () => {} };
        require(path.resolve(__dirname, '../../cartridges/int_qasimha/cartridge/static/default/js/qasimha-checkout.js'));
        helpers = global.window.QasimhaCheckout;
    });

    afterAll(() => {
        delete global.window;
        delete global.document;
    });

    test('parses formatted totals into the strict widget amount', () => {
        expect(helpers.parseAmount('1,362.10')).toBe('1362.10');
        expect(helpers.parseAmount('1.362,10')).toBe('1362.10');
        expect(helpers.parseAmount('١٬٢٠٠٫٥٠'.replace('٬', ',').replace('٫', '.'))).toBe('1200.50');
        expect(helpers.parseAmount('Total: 250')).toBe('250');
        expect(helpers.parseAmount('')).toBeNull();
        expect(helpers.parseAmount(null)).toBeNull();
    });

    test('rewrites the serialized billing form to carry the Qasimha payment method', () => {
        expect(helpers.withQasimhaMethod('dwfrm_billing_paymentMethod=CREDIT_CARD&a=1&dwfrm_billing_paymentMethod=X')).toBe('a=1&dwfrm_billing_paymentMethod=QASIMHA');
        expect(helpers.withQasimhaMethod('')).toBe('dwfrm_billing_paymentMethod=QASIMHA');
    });

    test('redirects only to https URLs', () => {
        const assigned = [];
        global.window.location = { assign: (url) => assigned.push(url) };
        expect(helpers.redirect({ redirectUrl: 'http://evil.example/' })).toBe(false);
        expect(helpers.redirect({ redirectUrl: 'https://api-uat.qasimha.com/pay/1' })).toBe(true);
        expect(assigned).toEqual(['https://api-uat.qasimha.com/pay/1']);
    });
});
