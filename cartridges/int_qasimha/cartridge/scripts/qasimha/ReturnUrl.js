'use strict';

var STATUSES = ['confirmed', 'declined', 'expired', 'failed', 'cancelled'];
var OUTCOMES = ['success', 'failure', 'cancel'];
var TOKEN = /^[0-9a-f]{32,128}$/;

function read(params, name) {
    if (!params) {
        return null;
    }
    var value;
    if (typeof params.get === 'function') {
        value = params.get(name);
        if (value && typeof value === 'object' && 'stringValue' in value) {
            value = value.stringValue;
        }
    } else {
        value = params[name];
    }
    if (value === null || value === undefined) {
        return null;
    }
    var text = String(value).trim();
    return text === '' ? null : text;
}

function oneOf(value, allowed) {
    if (value === null) {
        return null;
    }
    var lower = value.toLowerCase();
    return allowed.indexOf(lower) === -1 ? null : lower;
}

function parse(params) {
    var token = read(params, 'token');
    return {
        order: read(params, 'order'),
        token: token !== null && TOKEN.test(token) ? token : null,
        outcome: oneOf(read(params, 'outcome'), OUTCOMES),
        status: oneOf(read(params, 'status'), STATUSES),
        orderId: read(params, 'orderId'),
        orderReferenceId: read(params, 'orderReferenceId')
    };
}

function append(url, params) {
    var base = String(url);
    var hash = base.indexOf('#');
    if (hash !== -1) {
        base = base.substring(0, hash);
    }
    var pairs = [];
    Object.keys(params || {}).forEach(function (key) {
        var value = params[key];
        if (value === null || value === undefined) {
            return;
        }
        pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    });
    if (pairs.length === 0) {
        return base;
    }
    var separator = '&';
    if (base.indexOf('?') === -1) {
        separator = '?';
    } else if (/[?&]$/.test(base)) {
        separator = '';
    }
    return base + separator + pairs.join('&');
}

function query(url) {
    var text = String(url);
    var hash = text.indexOf('#');
    if (hash !== -1) {
        text = text.substring(0, hash);
    }
    var mark = text.indexOf('?');
    var out = {};
    if (mark === -1) {
        return out;
    }
    text.substring(mark + 1).split('&').forEach(function (pair) {
        if (pair === '') {
            return;
        }
        var eq = pair.indexOf('=');
        var key = decodeURIComponent(eq === -1 ? pair : pair.substring(0, eq));
        var value = eq === -1 ? '' : decodeURIComponent(pair.substring(eq + 1).replace(/\+/g, ' '));
        out[key] = value;
    });
    return out;
}

function merchantUrls(makeUrl, orderNo, token) {
    return {
        success: makeUrl('Qasimha-Return', { order: orderNo, token: token, outcome: 'success' }),
        failure: makeUrl('Qasimha-Return', { order: orderNo, token: token, outcome: 'failure' }),
        cancel: makeUrl('Qasimha-Cancel', { order: orderNo, token: token, outcome: 'cancel' })
    };
}

module.exports = {
    STATUSES: STATUSES,
    OUTCOMES: OUTCOMES,
    parse: parse,
    append: append,
    query: query,
    merchantUrls: merchantUrls
};
