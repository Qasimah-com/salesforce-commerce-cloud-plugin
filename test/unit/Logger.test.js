'use strict';

const Logger = require('*/cartridge/scripts/qasimha/Logger');
const dwLogger = require('dw/system/Logger');

describe('Logger', () => {
    beforeEach(() => dwLogger.reset());

    test('masks keys and secrets wherever they appear', () => {
        expect(Logger.maskKey('sk_live_ABCDEFGHIJKLMNOP')).toBe('sk_live_…MNOP');
        expect(Logger.maskKey('')).toBe('');
        expect(Logger.maskText('key sk_test_abcdefgh1234 and whsec_test_0123456789abcdef')).toBe('key sk_test_…1234 and whsec_test_…cdef');
        expect(Logger.maskText('pk_live_ZZZZ9999')).toBe('pk_live_…9999');
    });

    test('redacts consumer PII fields and keeps operational fields', () => {
        const fields = Logger.redact({
            orderNo: '00001234', phone: '+966512349999', email: 'a@b.c', firstName: 'Noura', customer: { name: 'x' }, apiKey: 'sk_live_1234567890', status: 5, nothing: null
        });
        expect(fields).toEqual({
            orderNo: '00001234', phone: '[redacted]', email: '[redacted]', firstName: '[redacted]', customer: '[redacted]', apiKey: '[redacted]', status: '5', nothing: ''
        });
    });

    test('formats one structured line and writes it through the dw logger', () => {
        const line = Logger.format('[api] ok', { method: 'GET', path: '/merchant/orders/1', note: 'has space', key: 'sk_test_abcdefgh1234' });
        expect(line).toBe('[api] ok method=GET path=/merchant/orders/1 note="has space" key=sk_test_…1234');
        const log = Logger.forCategory('api');
        log.info('hello', { a: 1 });
        log.error('sk_live_SECRETSECRET leaked?', {});
        expect(dwLogger.lines).toEqual([
            { level: 'info', category: 'qasimha/api', message: 'hello a=1' },
            { level: 'error', category: 'qasimha/api', message: 'sk_live_…CRET leaked?' }
        ]);
    });
});
