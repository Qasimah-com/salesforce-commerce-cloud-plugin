'use strict';

var OrderOutcomeRule = require('./OrderOutcomeRule');

var VERSION = '0.1.0';
var API_PREFIX = '/api/v1';
var KEY_PATTERN = /^sk_(test|live)_[A-Za-z0-9]+$/;
var HOSTS = {
    production: 'https://api.qasimha.com',
    sandbox: 'https://api-uat.qasimha.com'
};

function qasimhaError(kind, message, details) {
    var error = new Error(message);
    error.name = 'QasimhaError';
    error.kind = kind;
    error.code = details && details.code ? details.code : null;
    error.httpStatus = details && typeof details.httpStatus === 'number' ? details.httpStatus : null;
    error.requestId = details && details.requestId ? details.requestId : null;
    error.errors = details && Array.isArray(details.errors) ? details.errors : [];
    error.data = details && details.data !== undefined ? details.data : null;
    return error;
}

function parseEnvelope(body) {
    if (typeof body !== 'string' || body.trim() === '') {
        return null;
    }
    try {
        var parsed = JSON.parse(body);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (e) {
        return null;
    }
}

function headerOf(response, name) {
    if (!response || !response.headers) {
        return null;
    }
    var headers = response.headers;
    if (typeof headers.get === 'function') {
        return headers.get(name) || headers.get(name.toLowerCase()) || null;
    }
    var keys = Object.keys(headers);
    for (var i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) {
            return headers[keys[i]];
        }
    }
    return null;
}

function kindFor(status, code) {
    if (status === 400) {
        return 'validation';
    }
    if (status === 401) {
        return 'authentication';
    }
    if (status === 403) {
        return 'permission';
    }
    if (status === 404) {
        return 'not_found';
    }
    if (status === 409) {
        return code === 'DUPLICATE_ORDER_REFERENCE' ? 'duplicate_reference' : 'conflict';
    }
    if (status === 422) {
        return code === 'ORDER_DECLINED' ? 'declined' : 'validation';
    }
    if (status === 429) {
        return 'rate_limit';
    }
    if (status >= 500) {
        return 'server';
    }
    return 'api';
}

function mapError(response, envelope, path) {
    var status = response.status;
    var code = envelope && typeof envelope.code === 'string' ? envelope.code : null;
    var message = envelope && typeof envelope.message === 'string' && envelope.message !== ''
        ? envelope.message
        : 'Qasimha API answered HTTP ' + status + ' on ' + path;
    var data = envelope && envelope.data !== undefined ? envelope.data : null;
    var error = qasimhaError(kindFor(status, code), message, {
        code: code,
        httpStatus: status,
        requestId: (envelope && envelope.uuid) || headerOf(response, 'X-Request-Id'),
        errors: envelope && Array.isArray(envelope.errors) ? envelope.errors : [],
        data: data
    });
    if (error.kind === 'duplicate_reference' && data && typeof data === 'object') {
        error.existingOrderId = data.installmentId || data.id || null;
        error.existingPaymentUrl = data.paymentUrl || null;
        error.existingStatus = OrderOutcomeRule.normaliseStatus(data.status);
    }
    if (error.kind === 'declined' && data && typeof data === 'object') {
        error.orderId = data.installmentId || data.id || null;
    }
    if (error.kind === 'rate_limit') {
        var retryAfter = headerOf(response, 'Retry-After');
        error.retryAfter = retryAfter && /^\d+$/.test(String(retryAfter)) ? parseInt(retryAfter, 10) : null;
    }
    return error;
}

function encodeSegments(reference) {
    return String(reference).split('/').map(encodeURIComponent).join('/');
}

function normaliseOrder(data) {
    if (!data || typeof data !== 'object') {
        return data;
    }
    data.status = OrderOutcomeRule.normaliseStatus(data.status);
    return data;
}

function create(deps) {
    if (!deps || typeof deps.call !== 'function') {
        throw new Error('QasimhaClient needs a call(request) transport');
    }
    var logger = deps.logger || null;
    var language = deps.language === 'ar' ? 'ar' : 'en';

    function log(level, message, fields) {
        if (logger && typeof logger[level] === 'function') {
            logger[level](message, fields);
        }
    }

    function send(method, path, body) {
        var started = Date.now();
        var request = {
            method: method,
            path: API_PREFIX + path,
            body: body === undefined ? null : body,
            language: language,
            userAgent: 'qasimha-sfcc/' + VERSION
        };
        var response;
        try {
            response = deps.call(request);
        } catch (e) {
            log('error', '[api] transport failure', { method: method, path: path, error: e && e.message ? e.message : String(e) });
            throw qasimhaError('connection', 'Could not reach the Qasimha API: ' + (e && e.message ? e.message : String(e)), {});
        }
        if (!response || typeof response.status !== 'number') {
            log('error', '[api] no response', { method: method, path: path });
            throw qasimhaError('connection', 'The Qasimha API did not answer', {});
        }
        var envelope = parseEnvelope(response.body);
        var requestId = (envelope && envelope.uuid) || headerOf(response, 'X-Request-Id') || null;
        var fields = {
            method: method,
            path: path,
            status: response.status,
            durationMs: Date.now() - started,
            requestId: requestId,
            code: envelope && envelope.code ? envelope.code : null
        };
        if (response.status < 200 || response.status >= 300 || !envelope || envelope.success !== true) {
            log(response.status >= 500 || response.status === 0 ? 'error' : 'warn', '[api] request failed', fields);
            if (response.status === 0) {
                throw qasimhaError('connection', response.body || 'The Qasimha API could not be reached', {});
            }
            if (response.status >= 200 && response.status < 300) {
                throw qasimhaError('api', (envelope && envelope.message) || 'The Qasimha API answered success=false', {
                    code: envelope ? envelope.code : null,
                    httpStatus: response.status,
                    requestId: requestId,
                    errors: envelope && Array.isArray(envelope.errors) ? envelope.errors : [],
                    data: envelope ? envelope.data : null
                });
            }
            throw mapError(response, envelope, path);
        }
        log('info', '[api] ok', fields);
        return {
            data: envelope.data === undefined ? null : envelope.data,
            code: envelope.code || null,
            message: envelope.message || null,
            requestId: requestId,
            replayed: String(headerOf(response, 'Idempotent-Replay') || '').toLowerCase() === 'true'
        };
    }

    return {
        createSession: function (request) {
            var result = send('POST', '/pay/session/create', request);
            var data = result.data || {};
            var orderId = data.installmentId || data.id || null;
            if (!orderId) {
                throw qasimhaError('api', 'The session response carries no order id', { requestId: result.requestId, data: data });
            }
            return {
                orderId: orderId,
                paymentUrl: typeof data.paymentUrl === 'string' && data.paymentUrl !== '' ? data.paymentUrl : null,
                providerSessionId: data.providerSessionId || null,
                status: OrderOutcomeRule.normaliseStatus(data.status),
                requestId: result.requestId,
                replayed: result.replayed
            };
        },
        getOrder: function (orderId) {
            var result = send('GET', '/merchant/orders/' + encodeURIComponent(orderId));
            return normaliseOrder(result.data);
        },
        getOrderByReference: function (reference) {
            var result = send('GET', '/merchant/orders/by-reference/' + encodeSegments(reference));
            return normaliseOrder(result.data);
        },
        fulfill: function (orderId, body) {
            return normaliseOrder(send('POST', '/merchant/orders/' + encodeURIComponent(orderId) + '/fulfill', body || {}).data);
        },
        cancel: function (orderId) {
            return normaliseOrder(send('POST', '/merchant/orders/' + encodeURIComponent(orderId) + '/cancel', {}).data);
        },
        refund: function (orderId, body) {
            return normaliseOrder(send('POST', '/merchant/orders/' + encodeURIComponent(orderId) + '/refund', body).data);
        },
        counts: function () {
            return send('GET', '/merchant/orders/counts').data;
        },
        send: send
    };
}

function isQasimhaError(value) {
    return Boolean(value) && value.name === 'QasimhaError';
}

function maskKey(key) {
    return require('./Logger').maskKey(key);
}

function environmentOfKey(key) {
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
        return null;
    }
    return key.indexOf('sk_live_') === 0 ? 'production' : 'sandbox';
}

module.exports = {
    VERSION: VERSION,
    API_PREFIX: API_PREFIX,
    HOSTS: HOSTS,
    KEY_PATTERN: KEY_PATTERN,
    create: create,
    parseEnvelope: parseEnvelope,
    mapError: mapError,
    isQasimhaError: isQasimhaError,
    maskKey: maskKey,
    environmentOfKey: environmentOfKey
};
