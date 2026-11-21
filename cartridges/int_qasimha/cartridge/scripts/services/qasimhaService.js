'use strict';

var SERVICE_ID = 'qasimha.merchant.api';

var Logger = require('*/cartridge/scripts/qasimha/Logger');
var Crypto = require('*/cartridge/scripts/qasimha/Crypto');
var QasimhaClient = require('*/cartridge/scripts/qasimha/QasimhaClient');

function definition() {
    return {
        createRequest: function (svc, params) {
            var credential = svc.getConfiguration().getCredential();
            var base = String(credential.getURL() || QasimhaClient.HOSTS.sandbox).replace(/\/+$/, '');
            svc.setAuthentication('NONE');
            svc.setEncoding('UTF-8');
            svc.setRequestMethod(params.method);
            svc.setURL(base + params.path);
            svc.addHeader('X-Api-Key', credential.getPassword());
            svc.addHeader('Accept', 'application/json');
            svc.addHeader('Accept-Language', params.language || 'en');
            svc.addHeader('User-Agent', params.userAgent || 'qasimha-sfcc/' + QasimhaClient.VERSION);
            svc.addHeader('X-Correlation-Id', Crypto.uuid());
            if (params.method === 'POST' || params.method === 'PUT') {
                svc.addHeader('Content-Type', 'application/json; charset=utf-8');
                svc.addHeader('Idempotency-Key', Crypto.uuid());
                return params.body === null || params.body === undefined ? '{}' : JSON.stringify(params.body);
            }
            return null;
        },
        parseResponse: function (svc, client) {
            return {
                status: client.statusCode,
                body: client.text,
                headers: {
                    'X-Request-Id': client.getResponseHeader('X-Request-Id'),
                    'Idempotent-Replay': client.getResponseHeader('Idempotent-Replay'),
                    'Retry-After': client.getResponseHeader('Retry-After')
                }
            };
        },
        filterLogMessage: function (message) {
            return Logger.maskText(message);
        },
        getRequestLogMessage: function () {
            return '[request body withheld]';
        },
        getResponseLogMessage: function (response) {
            return 'HTTP ' + (response && response.statusCode !== undefined ? response.statusCode : '?');
        }
    };
}

function service() {
    return require('dw/svc/LocalServiceRegistry').createService(SERVICE_ID, definition());
}

function call(request) {
    var result = service().call(request);
    if (result.ok) {
        return result.object;
    }
    if (result.status === 'SERVICE_UNAVAILABLE') {
        throw new Error('service unavailable: ' + (result.unavailableReason || 'unknown'));
    }
    if (typeof result.error === 'number' && result.error > 0) {
        return { status: result.error, body: result.errorMessage, headers: {} };
    }
    throw new Error(result.errorMessage || result.msg || 'service call failed');
}

function secretKey() {
    try {
        return service().getConfiguration().getCredential().getPassword() || '';
    } catch (e) {
        return '';
    }
}

function keyEnvironment() {
    return QasimhaClient.environmentOfKey(secretKey());
}

function maskedKey() {
    return Logger.maskKey(secretKey());
}

module.exports = {
    SERVICE_ID: SERVICE_ID,
    definition: definition,
    service: service,
    call: call,
    keyEnvironment: keyEnvironment,
    maskedKey: maskedKey
};
