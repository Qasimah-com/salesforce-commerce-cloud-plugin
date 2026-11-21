'use strict';

const LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
const Uuid = require('*/cartridge/scripts/qasimha/Uuid');
const service = require('*/cartridge/scripts/services/qasimhaService');
const Api = require('*/cartridge/scripts/qasimha/Api');
const Site = require('dw/system/Site');
const dwLogger = require('dw/system/Logger');

describe('qasimhaService', () => {
    beforeEach(() => {
        LocalServiceRegistry.reset();
        Site.reset();
        dwLogger.reset();
    });

    test('builds the request from the service credential: URL from the credential, key from its password, no basic auth', () => {
        LocalServiceRegistry.setCredential({ url: 'https://api-uat.qasimha.com/', password: 'sk_test_abcdefghijklmnop1234' });
        LocalServiceRegistry.setHttp(() => ({ statusCode: 201, text: '{"success":true,"uuid":"u","code":"SESSION_CREATED","data":{"installmentId":"q-1","paymentUrl":"https://p/1"}}', headers: { 'X-Request-Id': 'x' } }));
        const response = service.call({ method: 'POST', path: '/api/v1/pay/session/create', body: { a: 1 }, language: 'ar', userAgent: 'qasimha-sfcc/0.1.0' });
        expect(response.status).toBe(201);
        expect(response.headers['X-Request-Id']).toBe('x');
        const request = LocalServiceRegistry.calls[0];
        expect(request.url).toBe('https://api-uat.qasimha.com/api/v1/pay/session/create');
        expect(request.method).toBe('POST');
        expect(request.body).toBe('{"a":1}');
        expect(request.authentication).toBe('NONE');
        expect(request.headers['X-Api-Key']).toBe('sk_test_abcdefghijklmnop1234');
        expect(request.headers.Accept).toBe('application/json');
        expect(request.headers['Accept-Language']).toBe('ar');
        expect(request.headers['Content-Type']).toBe('application/json; charset=utf-8');
        expect(request.headers['User-Agent']).toBe('qasimha-sfcc/0.1.0');
        expect(Uuid.isV4(request.headers['Idempotency-Key'])).toBe(true);
        expect(Uuid.isV4(request.headers['X-Correlation-Id'])).toBe(true);
    });

    test('GET requests carry no body, no content type and no idempotency key', () => {
        LocalServiceRegistry.setHttp(() => ({ statusCode: 200, text: '{"success":true,"data":{}}' }));
        service.call({ method: 'GET', path: '/api/v1/merchant/orders/counts' });
        const request = LocalServiceRegistry.calls[0];
        expect(request.body).toBeNull();
        expect(request.headers['Content-Type']).toBeUndefined();
        expect(request.headers['Idempotency-Key']).toBeUndefined();
    });

    test('HTTP errors come back as status + body; transport failures and an open circuit throw', () => {
        LocalServiceRegistry.setHttp(() => ({ statusCode: 401, text: '' }));
        expect(service.call({ method: 'GET', path: '/api/v1/x' })).toEqual({ status: 401, body: '', headers: {} });
        LocalServiceRegistry.setHttp(() => { throw new Error('Read timed out'); });
        expect(() => service.call({ method: 'GET', path: '/api/v1/x' })).toThrow('Read timed out');
        LocalServiceRegistry.setUnavailable('CIRCUIT_BROKEN');
        expect(() => service.call({ method: 'GET', path: '/api/v1/x' })).toThrow('service unavailable: CIRCUIT_BROKEN');
    });

    test('log filters never show the key or a body', () => {
        const definition = service.definition();
        expect(definition.filterLogMessage('X-Api-Key: sk_test_abcdefghijklmnop1234')).toBe('X-Api-Key: sk_test_…1234');
        expect(definition.getRequestLogMessage({ text: 'consumer data' })).toBe('[request body withheld]');
        expect(definition.getResponseLogMessage({ statusCode: 200, text: 'consumer data' })).toBe('HTTP 200');
        expect(service.maskedKey()).toBe('sk_test_…1234');
        expect(service.keyEnvironment()).toBe('sandbox');
    });

    test('Api.client warns when the key prefix disagrees with the environment preference', () => {
        Site.setPreferences({ qasimhaEnvironment: 'production' });
        LocalServiceRegistry.setHttp(() => ({ statusCode: 200, text: '{"success":true,"data":{"all":1}}' }));
        const client = Api.client({ language: 'en' });
        expect(client.counts()).toEqual({ all: 1 });
        const warning = dwLogger.lines.find((line) => line.level === 'warn');
        expect(warning.message).toContain('another environment');
        expect(warning.message).toContain('key=sk_test_…1234');
        expect(warning.message).not.toContain('abcdefghijklmnop');
    });
});
