'use strict';

const OrderSnapshot = require('*/cartridge/scripts/qasimha/OrderSnapshot');
const SessionRequestBuilder = require('*/cartridge/scripts/qasimha/SessionRequestBuilder');
const factories = require('../mocks/factories');

describe('OrderSnapshot', () => {
    test('reads a dw.order.Order into the plain snapshot the builder consumes', () => {
        const order = factories.order({
            lines: [
                factories.line({ id: 'SKU-A', name: 'A', quantity: 3, gross: 100, tax: 13.04 }),
                factories.line({ id: 'SKU-B', name: 'B', quantity: 1, gross: 57.5, tax: 7.5, image: false }),
                factories.line({ id: 'BONUS', name: 'Bonus', quantity: 1, gross: 0, tax: 0 })
            ],
            merchandise: 137.5, shipping: 25, total: 162.5, registered: true, orderCount: 4
        });
        const snapshot = OrderSnapshot.fromOrder(order, { locale: 'ar_SA', siteName: 'Test Site' });
        expect(snapshot).toMatchObject({
            reference: '00001234', currencyCode: 'SAR', totalGross: 162.5, merchandizeAdjustedGross: 137.5, shippingAdjustedGross: 25,
            consumer: { firstName: 'Noura', lastName: 'Al-Shammari', phone: '0512349999', email: 'shopper@example.com' },
            shippingAddress: { line1: 'King Fahd Road 12', city: 'Riyadh', countryCode: 'SA', phone: '0512349999' },
            description: 'Test Site - order 00001234', locale: 'ar_SA', orderCount: 4
        });
        expect(snapshot.lines).toEqual([
            { id: 'SKU-A', name: 'A', sku: 'SKU-A', quantity: 3, grossPrice: 100, tax: 13.04, digital: false, imageUrl: 'https://shop.example/images/SKU-A.jpg' },
            { id: 'SKU-B', name: 'B', sku: 'SKU-B', quantity: 1, grossPrice: 57.5, tax: 7.5, digital: false, imageUrl: null }
        ]);
        const request = SessionRequestBuilder.build(snapshot, { success: 'https://s', failure: 'https://f', cancel: 'https://c' });
        expect(SessionRequestBuilder.verifyIdentities(request)).toBe(true);
        expect(request.totalAmount).toBe(162.5);
        expect(request.discountAmount).toBe(20);
    });

    test('falls back to the shipping address for the consumer name and reports an unpriced line', () => {
        const order = factories.order({ billing: null, registered: false });
        const snapshot = OrderSnapshot.fromOrder(order, {});
        expect(snapshot.consumer.firstName).toBe('Noura');
        expect(snapshot.billingAddress).toBeNull();
        expect(snapshot.orderCount).toBeNull();
        expect(snapshot.locale).toBe('ar_SA');
        expect(() => OrderSnapshot.lineOf({ productID: 'X', grossPrice: { available: false } })).toThrow(expect.objectContaining({ field: 'items' }));
        expect(OrderSnapshot.addressOf(null)).toBeNull();
    });
});
