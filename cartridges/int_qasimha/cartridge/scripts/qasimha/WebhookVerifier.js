'use strict';

var DEFAULT_TOLERANCE_SECONDS = 300;
var HEX_64 = /^[0-9a-fA-F]{64}$/;
var TIMESTAMP = /^\d{1,12}$/;

var HEADER_NAMES = {
    signature: 'x-qasimha-signature',
    timestamp: 'x-qasimha-timestamp',
    eventId: 'x-qasimha-event-id',
    event: 'x-qasimha-event',
    attempt: 'x-qasimha-delivery-attempt'
};

function signatureError(message, reason) {
    var error = new Error(message);
    error.name = 'WebhookSignatureError';
    error.reason = reason;
    return error;
}

function flatten(value) {
    if (value === null || value === undefined) {
        return null;
    }
    var joined = Array.isArray(value) ? value.join(',') : String(value);
    var trimmed = joined.trim();
    return trimmed === '' ? null : trimmed;
}

function readHeader(headers, name) {
    var wanted = HEADER_NAMES[name] || String(name).toLowerCase();
    if (!headers) {
        return null;
    }
    if (typeof headers.get === 'function') {
        var direct = headers.get(wanted);
        if (direct === null || direct === undefined) {
            direct = headers.get(wanted.toUpperCase());
        }
        return flatten(direct);
    }
    var keys = Object.keys(headers);
    for (var i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === wanted) {
            return flatten(headers[keys[i]]);
        }
    }
    return null;
}

function constantTimeEquals(left, right) {
    var a = String(left);
    var b = String(right);
    var length = Math.max(a.length, b.length);
    var mismatch = a.length === b.length ? 0 : 1;
    for (var i = 0; i < length; i++) {
        var ca = i < a.length ? a.charCodeAt(i) : 0;
        var cb = i < b.length ? b.charCodeAt(i) : 0;
        mismatch |= ca ^ cb;
    }
    return mismatch === 0;
}

function hexEquals(expected, candidate) {
    return HEX_64.test(expected) && HEX_64.test(candidate) && constantTimeEquals(expected.toLowerCase(), candidate.toLowerCase());
}

function parseTimestamp(value, label) {
    if (!TIMESTAMP.test(value)) {
        throw signatureError(label + ' is not a unix timestamp in seconds', 'malformed_header');
    }
    return parseInt(value, 10);
}

function checkTolerance(now, timestamp, tolerance) {
    if (Math.abs(now - timestamp) > tolerance) {
        throw signatureError('Delivery timestamp ' + timestamp + ' is outside the ' + tolerance + ' s tolerance (now ' + now + ')',
            'timestamp_outside_tolerance');
    }
}

function nowSeconds(deps) {
    if (deps && typeof deps.now === 'number' && isFinite(deps.now)) {
        return Math.floor(deps.now);
    }
    if (deps && deps.now instanceof Date) {
        return Math.floor(deps.now.getTime() / 1000);
    }
    return Math.floor(Date.now() / 1000);
}

function verifyV0(header, body, secret, timestampHeader, deps, now, tolerance) {
    var given = header.substring('sha256='.length).trim();
    if (!HEX_64.test(given)) {
        throw signatureError('The sha256= signature is not a 64-character hex digest', 'malformed_header');
    }
    if (timestampHeader !== null) {
        checkTolerance(now, parseTimestamp(timestampHeader, 'X-Qasimha-Timestamp'), tolerance);
    }
    var expected = deps.hmacHex(secret, body);
    if (!hexEquals(expected, given)) {
        throw signatureError('The signature does not match the body', 'signature_mismatch');
    }
    return { format: 'v0', timestamp: timestampHeader === null ? null : parseInt(timestampHeader, 10) };
}

function verifyV1(header, body, secret, deps, now, tolerance) {
    var timestamp = null;
    var signatures = [];
    var elements = header.split(',');
    for (var i = 0; i < elements.length; i++) {
        var element = elements[i].trim();
        if (element === '') {
            continue;
        }
        var separator = element.indexOf('=');
        if (separator <= 0) {
            throw signatureError('Unreadable signature element "' + element + '"', 'malformed_header');
        }
        var key = element.substring(0, separator).trim();
        var value = element.substring(separator + 1).trim();
        if (key === 't') {
            if (timestamp !== null) {
                throw signatureError('More than one t= element', 'malformed_header');
            }
            timestamp = value;
        } else if (key === 'v1') {
            if (!HEX_64.test(value)) {
                throw signatureError('A v1= signature is not a 64-character hex digest', 'malformed_header');
            }
            signatures.push(value);
        }
    }
    if (timestamp === null) {
        throw signatureError('The signature header has no t= element', 'malformed_header');
    }
    if (signatures.length === 0) {
        throw signatureError('The signature header has no v1= element', 'malformed_header');
    }
    var seconds = parseTimestamp(timestamp, 't=');
    checkTolerance(now, seconds, tolerance);
    var expected = deps.hmacHex(secret, timestamp + '.' + body);
    var matched = false;
    for (var j = 0; j < signatures.length; j++) {
        if (hexEquals(expected, signatures[j])) {
            matched = true;
        }
    }
    if (!matched) {
        throw signatureError('No v1= signature matches the body', 'signature_mismatch');
    }
    return { format: 'v1', timestamp: seconds };
}

function verify(rawBody, headers, secret, deps) {
    if (!deps || typeof deps.hmacHex !== 'function') {
        throw new Error('WebhookVerifier needs an hmacHex(secret, message) function');
    }
    if (typeof secret !== 'string' || secret === '') {
        throw signatureError('No webhook secret is configured', 'missing_secret');
    }
    if (typeof rawBody !== 'string') {
        throw signatureError('The raw request body is required', 'missing_body');
    }
    var header = readHeader(headers, 'signature');
    if (header === null) {
        throw signatureError('The delivery carries no X-Qasimha-Signature header', 'missing_header');
    }
    var tolerance = typeof deps.tolerance === 'number' ? deps.tolerance : DEFAULT_TOLERANCE_SECONDS;
    var now = nowSeconds(deps);
    if (header.indexOf('sha256=') === 0) {
        return verifyV0(header, rawBody, secret, readHeader(headers, 'timestamp'), deps, now, tolerance);
    }
    if (/(^|,)\s*t=/.test(header)) {
        return verifyV1(header, rawBody, secret, deps, now, tolerance);
    }
    throw signatureError('The signature header is neither sha256= nor t=,v1=', 'malformed_header');
}

function text(source, key) {
    if (!source || typeof source !== 'object') {
        return null;
    }
    var value = source[key];
    return typeof value === 'string' && value !== '' ? value : null;
}

function number(source, key) {
    if (!source || typeof source !== 'object') {
        return null;
    }
    var value = source[key];
    return typeof value === 'number' && isFinite(value) ? value : null;
}

function constructEvent(rawBody, headers, secret, deps) {
    var verified = verify(rawBody, headers, secret, deps);
    var parsed;
    try {
        parsed = JSON.parse(rawBody);
    } catch (e) {
        throw signatureError('The webhook body is not valid JSON', 'malformed_body');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw signatureError('The webhook body is not a JSON object', 'malformed_body');
    }
    var order = parsed.data && typeof parsed.data === 'object' && parsed.data.order && typeof parsed.data.order === 'object'
        ? parsed.data.order : null;
    return {
        id: text(parsed, 'eventId') || text(parsed, 'id') || readHeader(headers, 'eventId'),
        type: text(parsed, 'eventType') || text(parsed, 'type') || readHeader(headers, 'event'),
        orderId: text(parsed, 'orderId') || text(order, 'id'),
        orderReferenceId: text(parsed, 'orderReferenceId') || text(order, 'orderReferenceId'),
        status: text(parsed, 'status') || text(order, 'status'),
        amount: number(parsed, 'amount') !== null ? number(parsed, 'amount') : number(order, 'totalAmount'),
        currency: text(parsed, 'currency') || text(order, 'currencyCode'),
        occurredAt: text(parsed, 'occurredAt') || text(parsed, 'createdAt'),
        attempt: readHeader(headers, 'attempt'),
        format: verified.format,
        raw: parsed
    };
}

module.exports = {
    DEFAULT_TOLERANCE_SECONDS: DEFAULT_TOLERANCE_SECONDS,
    HEADER_NAMES: HEADER_NAMES,
    readHeader: readHeader,
    constantTimeEquals: constantTimeEquals,
    verify: verify,
    constructEvent: constructEvent
};
