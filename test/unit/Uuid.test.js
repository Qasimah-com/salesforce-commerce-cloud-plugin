'use strict';

const Uuid = require('*/cartridge/scripts/qasimha/Uuid');
const Crypto = require('*/cartridge/scripts/qasimha/Crypto');

describe('Uuid', () => {
    test('formats 32 hex characters as a version 4 UUID', () => {
        const id = Uuid.fromHex('0123456789abcdef0123456789abcdef');
        expect(id).toBe('01234567-89ab-4def-8123-456789abcdef');
        expect(Uuid.isV4(id)).toBe(true);
    });

    test('accepts a generator function', () => {
        expect(Uuid.isV4(Uuid.v4(() => 'ffffffffffffffffffffffffffffffff'))).toBe(true);
        expect(() => Uuid.v4('short')).toThrow('32 hex');
    });

    test('Crypto.uuid produces unique version 4 ids from dw.crypto.SecureRandom', () => {
        const a = Crypto.uuid();
        const b = Crypto.uuid();
        expect(Uuid.isV4(a)).toBe(true);
        expect(Uuid.isV4(b)).toBe(true);
        expect(a).not.toBe(b);
        expect(Crypto.randomHex(32)).toMatch(/^[0-9a-f]{64}$/);
    });
});
