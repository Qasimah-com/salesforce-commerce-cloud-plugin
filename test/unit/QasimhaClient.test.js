'use strict';

const QasimhaClient = require('*/cartridge/scripts/qasimha/QasimhaClient');
const Logger = require('*/cartridge/scripts/qasimha/Logger');
const declined = require('../fixtures/order-detail.declined.json');
const list = require('../fixtures/orders-list.json');

function transport(responses) {
    const calls = [];
    const queue = responses.slice();
    return {
        calls,
        call: (request) => {
            calls.push(request);
            const next = queue.shift();
            if (next instanceof Error) {
                throw next;
            }
            return next;
        }
    };
}

function envelope(overrides) {
    return JSON.stringify(Object.assign({ success: true, uuid: 'req-1', code: 'OK', message: 'ok', data: null, errors: null }, overrides));
}

describe('QasimhaClient', () => {
    test('createSession posts to /pay/session/create with the API prefix and returns the session', () => {
        const t = transport([{ status: 201, body: envelope({ code: 'SESSION_CREATED', data: { installmentId: 'q-1', paymentUrl: 'https://pay.example/pay/q-1', providerSessionId: null, status: 'AwaitingCheckout' } }), headers: { 'X-Request-Id': 'x-1' } }]);
        const lines = [];
        const client = QasimhaClient.create({ call: t.call, language: 'ar', logger: Logger.create({ info: (l) => lines.push(l), warn: (l) => lines.push(l), error: (l) => lines.push(l) }) });
        const session = client.createSession({ orderReferenceId: '1', totalAmount: 10 });
        expect(session).toEqual({ orderId: 'q-1', paymentUrl: 'https://pay.example/pay/q-1', providerSessionId: null, status: 'AwaitingCheckout', requestId: 'req-1', replayed: false });
        expect(t.calls[0]).toMatchObject({ method: 'POST', path: '/api/v1/pay/session/create', body: { orderReferenceId: '1' }, language: 'ar', userAgent: 'qasimha-sfcc/' + QasimhaClient.VERSION });
        expect(lines[0]).toContain('[api] ok method=POST path=/pay/session/create status=201');
        expect(lines[0]).toContain('requestId=req-1');
        expect(lines[0]).toContain('code=SESSION_CREATED');
    });

    test('a 2xx with success=false, a missing order id and a replayed response are handled', () => {
        const client = QasimhaClient.create({ call: transport([
            { status: 200, body: envelope({ success: false, code: 'WEIRD', message: 'no' }) },
            { status: 201, body: envelope({ data: { paymentUrl: 'x' } }) },
            { status: 201, body: envelope({ data: { installmentId: 'q-2', paymentUrl: 'https://p/2' } }), headers: { 'idempotent-replay': 'true' } }
        ]).call });
        expect(() => client.createSession({})).toThrow(expect.objectContaining({ name: 'QasimhaError', kind: 'api', code: 'WEIRD', httpStatus: 200 }));
        expect(() => client.createSession({})).toThrow('no order id');
        expect(client.createSession({}).replayed).toBe(true);
    });

    test('maps every error status to a kind and keeps code, request id and field errors', () => {
        const t = transport([
            { status: 400, body: envelope({ success: false, code: 'VALIDATION_ERROR', message: 'Validation failed', errors: [{ field: 'Items[0].Quantity', message: 'must be >= 1' }] }) },
            { status: 401, body: '', headers: { 'WWW-Authenticate': 'ApiKey realm="merchant-api"' } },
            { status: 403, body: '' },
            { status: 404, body: envelope({ success: false, code: 'NOT_FOUND', message: 'Order not found' }) },
            { status: 409, body: envelope({ success: false, code: 'DUPLICATE_ORDER_REFERENCE', message: 'dup', data: { installmentId: 'q-9', paymentUrl: 'https://p/9', status: 12 } }) },
            { status: 409, body: envelope({ success: false, code: 'MERCHANT_SUSPENDED', message: 'suspended' }) },
            { status: 422, body: envelope({ success: false, code: 'ORDER_DECLINED', message: 'declined', data: { installmentId: 'q-5' } }) },
            { status: 429, body: envelope({ success: false, code: 'RATE_LIMITED', message: 'slow down' }), headers: { 'Retry-After': '7' } },
            { status: 502, body: '<html>bad gateway</html>' },
            new Error('connect ECONNREFUSED'),
            { status: 0, body: 'timeout' }
        ]);
        const client = QasimhaClient.create({ call: t.call });
        const expectError = (fn, expected) => {
            let caught = null;
            try { fn(); } catch (e) { caught = e; }
            expect(caught).not.toBeNull();
            expect(caught.name).toBe('QasimhaError');
            expect(caught).toMatchObject(expected);
            return caught;
        };
        const validation = expectError(() => client.createSession({}), { kind: 'validation', code: 'VALIDATION_ERROR', httpStatus: 400, requestId: 'req-1' });
        expect(validation.errors).toEqual([{ field: 'Items[0].Quantity', message: 'must be >= 1' }]);
        expectError(() => client.getOrder('a'), { kind: 'authentication', httpStatus: 401, code: null });
        expectError(() => client.getOrder('a'), { kind: 'permission', httpStatus: 403 });
        expectError(() => client.getOrder('a'), { kind: 'not_found', code: 'NOT_FOUND' });
        expectError(() => client.createSession({}), { kind: 'duplicate_reference', existingOrderId: 'q-9', existingPaymentUrl: 'https://p/9', existingStatus: 'AwaitingCheckout' });
        expectError(() => client.createSession({}), { kind: 'conflict', code: 'MERCHANT_SUSPENDED' });
        expectError(() => client.createSession({}), { kind: 'declined', orderId: 'q-5' });
        expectError(() => client.getOrder('a'), { kind: 'rate_limit', retryAfter: 7 });
        expectError(() => client.getOrder('a'), { kind: 'server', httpStatus: 502, message: 'Qasimha API answered HTTP 502 on /merchant/orders/a' });
        expectError(() => client.getOrder('a'), { kind: 'connection', message: 'Could not reach the Qasimha API: connect ECONNREFUSED' });
        expectError(() => client.getOrder('a'), { kind: 'connection', message: 'timeout' });
        expect(QasimhaClient.isQasimhaError(new Error('x'))).toBe(false);
    });

    test('getOrder returns the recorded declined order with a normalised status', () => {
        const client = QasimhaClient.create({ call: transport([{ status: 200, body: JSON.stringify(declined) }]).call });
        const order = client.getOrder('5c4a3eb5-c2b1-4d0f-b32a-062c379cfeac');
        expect(order.status).toBe('Declined');
        expect(order.orderReferenceId).toBe('CART-101412-9299-G');
        expect(order.totalAmount).toBe(250);
        expect(order.items[0].name).toBe('سماعات لاسلكية');
    });

    test('integer statuses are normalised and references are encoded per segment', () => {
        const t = transport([
            { status: 200, body: envelope({ data: { id: 'q', status: 5, orderReferenceId: 'ORDER/2026/1', totalAmount: 1 } }) },
            { status: 200, body: envelope({ data: { id: 'q', status: 6 } }) },
            { status: 200, body: envelope({ data: { id: 'q', status: 'Voided' } }) },
            { status: 200, body: JSON.stringify(list) }
        ]);
        const client = QasimhaClient.create({ call: t.call });
        expect(client.getOrderByReference('ORDER/2026 1').status).toBe('Confirmed');
        expect(t.calls[0].path).toBe('/api/v1/merchant/orders/by-reference/ORDER/2026%201');
        expect(client.fulfill('q', { trackingNumber: 'T' }).status).toBe('FullyFulfilled');
        expect(t.calls[1]).toMatchObject({ method: 'POST', path: '/api/v1/merchant/orders/q/fulfill', body: { trackingNumber: 'T' } });
        expect(client.cancel('q').status).toBe('Voided');
        expect(t.calls[2].body).toEqual({});
        const page = client.send('GET', '/merchant/orders?page=1');
        expect(page.data.data[1].totalAmount).toBe(1302.1);
        expect(page.data.pagination.totalItems).toBe(19);
    });

    test('never logs the key or consumer data and classifies keys by prefix', () => {
        const lines = [];
        const sink = { info: (l) => lines.push(l), warn: (l) => lines.push(l), error: (l) => lines.push(l) };
        const client = QasimhaClient.create({ call: transport([{ status: 500, body: 'sk_live_LEAKEDKEY123 boom' }]).call, logger: Logger.create(sink) });
        expect(() => client.createSession({ consumer: { firstName: 'Noura', phoneNumber: '+966512349999' } })).toThrow();
        expect(lines.join('\n')).not.toContain('Noura');
        expect(lines.join('\n')).not.toContain('sk_live_LEAKEDKEY123');
        expect(QasimhaClient.environmentOfKey('sk_live_abc123')).toBe('production');
        expect(QasimhaClient.environmentOfKey('sk_test_abc123')).toBe('sandbox');
        expect(QasimhaClient.environmentOfKey('pk_test_abc123')).toBeNull();
        expect(QasimhaClient.maskKey('sk_live_ABCDEFGH1234')).toBe('sk_live_…1234');
        expect(QasimhaClient.HOSTS).toEqual({ production: 'https://api.qasimha.com', sandbox: 'https://api-uat.qasimha.com' });
        expect(() => QasimhaClient.create({})).toThrow('transport');
    });
});
