'use strict';

const crypto = require('crypto');
const WebhookVerifier = require('*/cartridge/scripts/qasimha/WebhookVerifier');
const Crypto = require('*/cartridge/scripts/qasimha/Crypto');
const vectors = require('../fixtures/webhook-signature.json');

const nodeHmac = (secret, message) => crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
const deps = (extra) => Object.assign({ hmacHex: nodeHmac, now: vectors.nowWithinTolerance, tolerance: vectors.tolerance }, extra || {});

describe('WebhookVerifier', () => {
    test('the recorded vectors verify with the Node HMAC and with the dw.crypto adapter', () => {
        [nodeHmac, Crypto.hmacSha256Hex].forEach((hmacHex) => {
            expect(WebhookVerifier.verify(vectors.v0.body, vectors.v0.headers, vectors.secret, deps({ hmacHex }))).toEqual({ format: 'v0', timestamp: vectors.timestamp });
            expect(WebhookVerifier.verify(vectors.v1.body, vectors.v1.headers, vectors.secret, deps({ hmacHex }))).toEqual({ format: 'v1', timestamp: vectors.timestamp });
        });
        expect(nodeHmac(vectors.secret, vectors.v0.body)).toBe(vectors.v0.signatureHeader.substring('sha256='.length));
        expect(Crypto.hmacSha256Hex(vectors.secret, vectors.timestamp + '.' + vectors.v1.body)).toBe(vectors.v1.signatureHeader.split('v1=')[1]);
    });

    test('a rotated secret header with two v1 values verifies when either matches', () => {
        const headers = Object.assign({}, vectors.v1.headers, { 'X-Qasimha-Signature': vectors.v1.rotated });
        expect(WebhookVerifier.verify(vectors.v1.body, headers, vectors.secret, deps()).format).toBe('v1');
        const reversed = Object.assign({}, vectors.v1.headers, { 'X-Qasimha-Signature': vectors.v1.rotated.split(',').reverse().join(',') });
        expect(WebhookVerifier.verify(vectors.v1.body, reversed, vectors.secret, deps()).format).toBe('v1');
        const withoutTimestamp = Object.assign({}, vectors.v1.headers, { 'X-Qasimha-Signature': vectors.v1.rotated.split(',').slice(1).join(',') });
        expect(() => WebhookVerifier.verify(vectors.v1.body, withoutTimestamp, vectors.secret, deps())).toThrow(expect.objectContaining({ reason: 'malformed_header' }));
    });

    test('rejects deliveries outside the timestamp tolerance in both formats', () => {
        expect(() => WebhookVerifier.verify(vectors.v1.body, vectors.v1.headers, vectors.secret, deps({ now: vectors.nowOutsideTolerance }))).toThrow(expect.objectContaining({ reason: 'timestamp_outside_tolerance' }));
        expect(() => WebhookVerifier.verify(vectors.v0.body, vectors.v0.headers, vectors.secret, deps({ now: vectors.nowOutsideTolerance }))).toThrow(expect.objectContaining({ reason: 'timestamp_outside_tolerance' }));
        const noTimestamp = { 'x-qasimha-signature': vectors.v0.signatureHeader };
        const verified = WebhookVerifier.verify(vectors.v0.body, noTimestamp, vectors.secret, deps({ now: vectors.nowOutsideTolerance }));
        expect(verified).toEqual({ format: 'v0', timestamp: null });
    });

    test('rejects a wrong secret, a tampered body and a rotated header with no match', () => {
        expect(() => WebhookVerifier.verify(vectors.v1.body, vectors.v1.headers, 'whsec_other', deps())).toThrow(expect.objectContaining({ reason: 'signature_mismatch' }));
        expect(() => WebhookVerifier.verify(vectors.v0.body.replace('1200.00', '1.00'), vectors.v0.headers, vectors.secret, deps())).toThrow(expect.objectContaining({ reason: 'signature_mismatch' }));
        const zeroOnly = { 'X-Qasimha-Signature': 't=' + vectors.timestamp + ',v1=' + '0'.repeat(64) };
        expect(() => WebhookVerifier.verify(vectors.v1.body, zeroOnly, vectors.secret, deps())).toThrow(expect.objectContaining({ reason: 'signature_mismatch' }));
    });

    test('rejects malformed and missing headers with a reason', () => {
        const cases = [
            [{ }, 'missing_header'],
            [{ 'X-Qasimha-Signature': '' }, 'missing_header'],
            [{ 'X-Qasimha-Signature': 'md5=abc' }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 'sha256=abc' }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 'sha256=' + 'g'.repeat(64) }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 't=abc,v1=' + 'a'.repeat(64) }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 't=1,t=2,v1=' + 'a'.repeat(64) }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 't=1758790800' }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 't=1758790800,v1=short' }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': 't=1758790800,=x' }, 'malformed_header'],
            [{ 'X-Qasimha-Signature': vectors.v0.signatureHeader, 'X-Qasimha-Timestamp': 'yesterday' }, 'malformed_header']
        ];
        cases.forEach(([headers, reason]) => {
            expect(() => WebhookVerifier.verify(vectors.v0.body, headers, vectors.secret, deps()))
                .toThrow(expect.objectContaining({ reason }));
        });
        expect(() => WebhookVerifier.verify(vectors.v0.body, vectors.v0.headers, '', deps())).toThrow(expect.objectContaining({ reason: 'missing_secret' }));
        expect(() => WebhookVerifier.verify(null, vectors.v0.headers, vectors.secret, deps())).toThrow(expect.objectContaining({ reason: 'missing_body' }));
        expect(() => WebhookVerifier.verify(vectors.v0.body, vectors.v0.headers, vectors.secret, {})).toThrow('hmacHex');
    });

    test('reads headers from plain objects, arrays and dw.util.Map-like objects', () => {
        expect(WebhookVerifier.readHeader({ 'X-QASIMHA-EVENT-ID': ['evt_1'] }, 'eventId')).toBe('evt_1');
        expect(WebhookVerifier.readHeader({ get: (name) => (name === 'x-qasimha-event' ? 'order.confirmed' : null) }, 'event')).toBe('order.confirmed');
        expect(WebhookVerifier.readHeader(null, 'event')).toBeNull();
    });

    test('constant-time comparison handles equal, unequal and different-length inputs', () => {
        expect(WebhookVerifier.constantTimeEquals('abc', 'abc')).toBe(true);
        expect(WebhookVerifier.constantTimeEquals('abc', 'abd')).toBe(false);
        expect(WebhookVerifier.constantTimeEquals('abc', 'abcd')).toBe(false);
        expect(WebhookVerifier.constantTimeEquals('', '')).toBe(true);
    });

    test('constructEvent normalises both body shapes', () => {
        const v0 = WebhookVerifier.constructEvent(vectors.v0.body, vectors.v0.headers, vectors.secret, deps());
        expect(v0).toMatchObject({
            id: 'evt_0123456789abcdef0123456789abcdef', type: 'order.completed', orderId: null, orderReferenceId: 'ORDER-1', status: 'Confirmed', amount: 1200, currency: 'SAR', occurredAt: '2026-09-25T09:00:00Z', format: 'v0'
        });
        const v1 = WebhookVerifier.constructEvent(vectors.v1.body, vectors.v1.headers, vectors.secret, deps());
        expect(v1).toMatchObject({
            id: 'evt_1', type: 'order.confirmed', orderId: '9a2e6c4b-1111-4c2d-8a1f-000000000001', orderReferenceId: 'ORDER-1', status: 'Confirmed', amount: 1200, currency: 'SAR', occurredAt: '2026-09-25T09:00:00Z', format: 'v1'
        });
        expect(v1.raw.data.order.totalAmount).toBe(1200);
    });

    test('constructEvent refuses a signed body that is not a JSON object', () => {
        ['not json', '[1,2]'].forEach((body) => {
            const headers = { 'X-Qasimha-Signature': 'sha256=' + nodeHmac(vectors.secret, body) };
            expect(() => WebhookVerifier.constructEvent(body, headers, vectors.secret, deps())).toThrow(expect.objectContaining({ reason: 'malformed_body' }));
        });
    });
});
