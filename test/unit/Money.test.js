'use strict';

const Money = require('*/cartridge/scripts/qasimha/Money');

describe('Money', () => {
    test('converts numbers and strings with at most two decimals to halalas', () => {
        expect(Money.toHalalas(1200)).toBe(120000);
        expect(Money.toHalalas(0.1 + 0.2)).toBe(30);
        expect(Money.toHalalas('1302.10')).toBe(130210);
        expect(Money.toHalalas('-5.5')).toBe(-550);
    });

    test('refuses amounts with more than two decimals or that are not numbers', () => {
        expect(() => Money.toHalalas(1.005)).toThrow('more than two decimals');
        expect(() => Money.toHalalas('1.005')).toThrow('not a number');
        expect(() => Money.toHalalas('abc')).toThrow();
        expect(() => Money.toHalalas(NaN)).toThrow('finite');
        expect(() => Money.toHalalas(null)).toThrow('finite');
        expect(Money.isValidAmount(12.34)).toBe(true);
        expect(Money.isValidAmount(12.345)).toBe(false);
    });

    test('rounds store values to the halala and formats with two decimals', () => {
        expect(Money.roundToHalalas(33.335)).toBe(3334);
        expect(Money.roundToHalalas('99.999')).toBe(10000);
        expect(Money.format(120000)).toBe('1200.00');
        expect(Money.format(5)).toBe('0.05');
        expect(Money.format(-550)).toBe('-5.50');
        expect(Money.formatAmount(1362.1)).toBe('1362.10');
        expect(Money.toAmount(130210)).toBe(1302.1);
    });

    test('compares to the halala and divides rounding up', () => {
        expect(Money.equals(1200, '1200.00')).toBe(true);
        expect(Money.equals(1200, 1200.01)).toBe(false);
        expect(Money.ceilDiv(10000, 3)).toBe(3334);
        expect(Money.ceilDiv(9999, 3)).toBe(3333);
        expect(() => Money.ceilDiv(100, 0)).toThrow('Quantity');
    });
});
