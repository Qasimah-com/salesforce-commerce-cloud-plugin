'use strict';

const SessionRequestBuilder = require('*/cartridge/scripts/qasimha/SessionRequestBuilder');

const URLS = { success: 'https://shop.example/Qasimha-Return?outcome=success', failure: 'https://shop.example/Qasimha-Return?outcome=failure', cancel: 'https://shop.example/Qasimha-Cancel' };

function basket(overrides) {
    return Object.assign({
        reference: '00001234',
        currencyCode: 'SAR',
        lines: [
            { id: 'SKU-A', name: 'سماعات لاسلكية', sku: 'SKU-A', quantity: 3, grossPrice: 100.00, tax: 13.04, digital: false, imageUrl: 'https://shop.example/a.jpg' },
            { id: 'SKU-B', name: 'Charger', sku: 'SKU-B', quantity: 1, grossPrice: 57.50, tax: 7.50, digital: false },
            { id: 'SKU-C', name: 'Warranty', sku: null, quantity: 2, grossPrice: 230.00, tax: 30.00, digital: true }
        ],
        merchandizeAdjustedGross: 337.50,
        shippingAdjustedGross: 25.00,
        totalGross: 362.50,
        consumer: { firstName: 'Noura', lastName: 'Al-Shammari', phone: '0512349999', email: 'shopper@example.com' },
        shippingAddress: { firstName: 'Noura', lastName: 'Al-Shammari', line1: 'King Fahd Road 12', line2: '', city: 'Riyadh', region: 'Riyadh', postalCode: '12345', countryCode: 'sa', phone: '' },
        billingAddress: { firstName: 'Noura', lastName: 'Al-Shammari', line1: 'King Fahd Road 12', city: 'Riyadh', countryCode: 'SA', phone: '0512349999' },
        description: 'Test Site - order 00001234',
        locale: 'ar_SA',
        orderCount: 2
    }, overrides || {});
}

describe('SessionRequestBuilder', () => {
    test('maps a three-line basket with tax, shipping and a 50.00 promotion and satisfies both identities', () => {
        const request = SessionRequestBuilder.build(basket(), URLS);
        expect(SessionRequestBuilder.verifyIdentities(request)).toBe(true);
        expect(request).toMatchObject({
            orderReferenceId: '00001234',
            totalAmount: 362.5,
            taxAmount: 0,
            shippingAmount: 25,
            discountAmount: 50,
            currencyCode: 'SAR',
            countryCode: 'SA',
            instalments: 4,
            language: 'ar',
            consumer: { firstName: 'Noura', lastName: 'Al-Shammari', phoneNumber: '+966512349999', email: 'shopper@example.com', nationalId: null },
            shippingAddress: { line1: 'King Fahd Road 12', line2: null, city: 'Riyadh', region: 'Riyadh', postalCode: '12345', countryCode: 'SA', phoneNumber: '+966512349999' },
            riskAssessment: { orderIsDigital: false, isExistingCustomer: true, totalOrderCount: 2 },
            merchantUrl: URLS
        });
        expect(request).not.toHaveProperty('paymentType');
        expect(request.items).toEqual([
            { referenceId: 'SKU-A', name: 'سماعات لاسلكية', type: 'physical', sku: 'SKU-A', quantity: 3, unitPrice: 33.34, totalAmount: 100, taxAmount: 13.04, discountAmount: 0.02, imageUrl: 'https://shop.example/a.jpg' },
            { referenceId: 'SKU-B', name: 'Charger', type: 'physical', sku: 'SKU-B', quantity: 1, unitPrice: 57.5, totalAmount: 57.5, taxAmount: 7.5, discountAmount: 0, imageUrl: null },
            { referenceId: 'SKU-C', name: 'Warranty', type: 'digital', sku: null, quantity: 2, unitPrice: 115, totalAmount: 230, taxAmount: 30, discountAmount: 0, imageUrl: null }
        ]);
        const itemSum = request.items.reduce((sum, item) => sum + Math.round(item.totalAmount * 100), 0);
        const halalas = (amount) => Math.round(amount * 100);
        const total = itemSum + halalas(request.taxAmount) + halalas(request.shippingAmount) - halalas(request.discountAmount);
        expect(total).toBe(36250);
        request.items.forEach((item) => {
            const lineTotal = item.quantity * Math.round(item.unitPrice * 100) - Math.round(item.discountAmount * 100);
            expect(lineTotal).toBe(Math.round(item.totalAmount * 100));
        });
    });

    test('keeps a residual rounding difference as order-level tax so the total always reconciles', () => {
        const request = SessionRequestBuilder.build(basket({ totalGross: 362.53 }), URLS);
        expect(request.taxAmount).toBe(0.03);
        expect(SessionRequestBuilder.verifyIdentities(request)).toBe(true);
    });

    test('defaults the language to English, the shipping address to billing and all-digital baskets to orderIsDigital', () => {
        const request = SessionRequestBuilder.build(basket({
            locale: 'en_US', shippingAddress: null, orderCount: undefined,
            lines: [{ id: 'D', name: 'Gift', quantity: 1, grossPrice: 100, tax: 13.04, digital: true }], merchandizeAdjustedGross: 100, shippingAdjustedGross: 0, totalGross: 100
        }), URLS);
        expect(request.language).toBe('en');
        expect(request.shippingAddress.line1).toBe('King Fahd Road 12');
        expect(request.riskAssessment).toEqual({ orderIsDigital: true });
        expect(request.shippingAmount).toBe(0);
    });

    test('refuses baskets that cannot be expressed and names the field', () => {
        expect(() => SessionRequestBuilder.build(basket({ lines: [] }), URLS)).toThrow(expect.objectContaining({ name: 'QasimhaValidationError', field: 'items' }));
        expect(() => SessionRequestBuilder.build(basket({ totalGross: 300 }), URLS)).toThrow(expect.objectContaining({ field: 'totalAmount' }));
        expect(() => SessionRequestBuilder.build(basket({ merchandizeAdjustedGross: 400 }), URLS)).toThrow(expect.objectContaining({ field: 'discountAmount' }));
        expect(() => SessionRequestBuilder.build(basket({ consumer: { firstName: '', lastName: 'x', phone: '05' } }), URLS)).toThrow(expect.objectContaining({ field: 'consumer.firstName' }));
        expect(() => SessionRequestBuilder.build(basket({ shippingAddress: null, billingAddress: null }), URLS)).toThrow(expect.objectContaining({ field: 'shippingAddress' }));
        expect(() => SessionRequestBuilder.build(basket(), { success: URLS.success })).toThrow(expect.objectContaining({ field: 'merchantUrl' }));
        expect(() => SessionRequestBuilder.build(basket({ lines: [{ id: 'X', name: 'x', quantity: 0, grossPrice: 10 }] }), URLS)).toThrow(expect.objectContaining({ field: 'items[0].quantity' }));
    });

    test('normalises Saudi phone numbers and trims text', () => {
        expect(SessionRequestBuilder.phone('0512349999')).toBe('+966512349999');
        expect(SessionRequestBuilder.phone('512349999')).toBe('+966512349999');
        expect(SessionRequestBuilder.phone('00966 51 234 9999')).toBe('+966512349999');
        expect(SessionRequestBuilder.phone('+971501234567')).toBe('+971501234567');
        expect(SessionRequestBuilder.phone('')).toBe('');
        expect(SessionRequestBuilder.text('  a   b  ', 3)).toBe('a b');
        expect(SessionRequestBuilder.language('ar_SA')).toBe('ar');
        expect(SessionRequestBuilder.language(null)).toBe('en');
    });

    test('verifyIdentities catches a request that breaks either identity', () => {
        const request = SessionRequestBuilder.build(basket(), URLS);
        request.items[0].totalAmount = 99;
        expect(() => SessionRequestBuilder.verifyIdentities(request)).toThrow('items[0].totalAmount');
        const other = SessionRequestBuilder.build(basket(), URLS);
        other.discountAmount = 0;
        expect(() => SessionRequestBuilder.verifyIdentities(other)).toThrow('totalAmount');
    });
});
