'use strict';

var KEY_PATTERN = /\b(sk|pk|whsec)_[A-Za-z0-9_-]{4,}(?![A-Za-z0-9_\-\u2026])/g;
var PII_FIELDS = {
    name: true,
    firstName: true,
    lastName: true,
    customerName: true,
    phone: true,
    phoneNumber: true,
    customerPhone: true,
    email: true,
    customerEmail: true,
    nationalId: true,
    address: true,
    line1: true,
    line2: true,
    city: true,
    postalCode: true,
    consumer: true,
    customer: true,
    shippingAddress: true,
    billingAddress: true,
    password: true,
    secret: true,
    apiKey: true,
    webhookSecret: true
};

function maskKey(key) {
    if (typeof key !== 'string' || key.length === 0) {
        return '';
    }
    var underscore = key.lastIndexOf('_');
    var prefix = underscore > 0 ? key.substring(0, underscore + 1) : '';
    var tail = key.length > 4 ? key.substring(key.length - 4) : '';
    return prefix + '…' + tail;
}

function maskText(text) {
    return String(text).replace(KEY_PATTERN, function (match) {
        return maskKey(match);
    });
}

function redact(fields) {
    var out = {};
    if (!fields || typeof fields !== 'object') {
        return out;
    }
    Object.keys(fields).forEach(function (key) {
        if (PII_FIELDS[key]) {
            out[key] = '[redacted]';
            return;
        }
        var value = fields[key];
        if (value === null || value === undefined) {
            out[key] = '';
        } else if (typeof value === 'object') {
            out[key] = maskText(JSON.stringify(value));
        } else {
            out[key] = maskText(value);
        }
    });
    return out;
}

function format(message, fields) {
    var redacted = redact(fields);
    var parts = [maskText(message)];
    Object.keys(redacted).forEach(function (key) {
        var value = String(redacted[key]);
        if (/[\s"=]/.test(value)) {
            value = '"' + value.replace(/"/g, '\\"') + '"';
        }
        parts.push(key + '=' + value);
    });
    return parts.join(' ');
}

function create(sink) {
    function emit(level, message, fields) {
        var line = format(message, fields);
        if (sink && typeof sink[level] === 'function') {
            sink[level](line);
        }
        return line;
    }
    return {
        debug: function (message, fields) { return emit('debug', message, fields); },
        info: function (message, fields) { return emit('info', message, fields); },
        warn: function (message, fields) { return emit('warn', message, fields); },
        error: function (message, fields) { return emit('error', message, fields); }
    };
}

function forCategory(category) {
    var dwLogger = require('dw/system/Logger').getLogger('qasimha', category || 'qasimha');
    return create({
        debug: function (line) { dwLogger.debug(line); },
        info: function (line) { dwLogger.info(line); },
        warn: function (line) { dwLogger.warn(line); },
        error: function (line) { dwLogger.error(line); }
    });
}

module.exports = {
    create: create,
    forCategory: forCategory,
    format: format,
    redact: redact,
    maskKey: maskKey,
    maskText: maskText
};
