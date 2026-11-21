'use strict';

const ReturnUrl = require('*/cartridge/scripts/qasimha/ReturnUrl');
const URLUtils = require('dw/web/URLUtils');

const TOKEN = 'a'.repeat(64);

describe('ReturnUrl', () => {
    test('parses every hosted-checkout status and the cartridge parameters', () => {
        ['confirmed', 'declined', 'expired', 'failed', 'cancelled'].forEach((status) => {
            const parsed = ReturnUrl.parse({ order: '00001234', token: TOKEN, outcome: 'success', status: status.toUpperCase(), orderId: 'q-1', orderReferenceId: '00001234' });
            expect(parsed).toEqual({ order: '00001234', token: TOKEN, outcome: 'success', status: status, orderId: 'q-1', orderReferenceId: '00001234' });
        });
    });

    test('drops unknown statuses, outcomes and malformed tokens', () => {
        const parsed = ReturnUrl.parse({ order: ' 1 ', token: 'not-hex', outcome: 'other', status: 'paid' });
        expect(parsed).toEqual({ order: '1', token: null, outcome: null, status: null, orderId: null, orderReferenceId: null });
        expect(ReturnUrl.parse(null).order).toBeNull();
    });

    test('reads SFCC-style parameter maps', () => {
        const values = { token: TOKEN, status: 'confirmed' };
        const map = { get: (name) => ({ stringValue: values[name] || null }) };
        const parsed = ReturnUrl.parse(map);
        expect(parsed.token).toBe(TOKEN);
        expect(parsed.status).toBe('confirmed');
        expect(parsed.order).toBeNull();
    });

    test('appends parameters while preserving the existing query, as the hosted checkout does', () => {
        const base = 'https://shop.example/Qasimha-Return?order=00001234&token=' + TOKEN + '&outcome=success';
        const url = ReturnUrl.append(base, { orderId: '9a2e6c4b-1111-4c2d-8a1f-000000000001', orderReferenceId: 'ORDER/2026 1', status: 'confirmed', skip: null });
        expect(url).toBe(base + '&orderId=9a2e6c4b-1111-4c2d-8a1f-000000000001&orderReferenceId=ORDER%2F2026%201&status=confirmed');
        const query = ReturnUrl.query(url);
        expect(query.order).toBe('00001234');
        expect(query.orderReferenceId).toBe('ORDER/2026 1');
        expect(ReturnUrl.parse(query)).toMatchObject({ order: '00001234', token: TOKEN, outcome: 'success', status: 'confirmed' });
        expect(ReturnUrl.append('https://shop.example/cart', { status: 'cancelled' })).toBe('https://shop.example/cart?status=cancelled');
        expect(ReturnUrl.append('https://shop.example/cart#frag', {})).toBe('https://shop.example/cart');
        expect(ReturnUrl.append('https://shop.example/cart?', { a: 1 })).toBe('https://shop.example/cart?a=1');
    });

    test('builds the three merchant URLs from the cartridge routes', () => {
        const urls = ReturnUrl.merchantUrls((action, params) => URLUtils.https(action, 'order', params.order, 'token', params.token, 'outcome', params.outcome).toString(), '00001234', TOKEN);
        expect(urls.success).toContain('/Qasimha-Return?order=00001234&token=' + TOKEN + '&outcome=success');
        expect(urls.failure).toContain('/Qasimha-Return?order=00001234&token=' + TOKEN + '&outcome=failure');
        expect(urls.cancel).toContain('/Qasimha-Cancel?order=00001234&token=' + TOKEN + '&outcome=cancel');
        expect(urls.success.indexOf('https://')).toBe(0);
    });
});
