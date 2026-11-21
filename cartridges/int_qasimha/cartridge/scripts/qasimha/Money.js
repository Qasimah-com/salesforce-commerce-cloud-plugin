'use strict';

var TWO_DECIMALS = /^-?\d{1,12}(\.\d{1,2})?$/;
var NOISE = 1e-6;

function fail(message) {
    var error = new Error(message);
    error.name = 'QasimhaMoneyError';
    return error;
}

function toHalalas(value) {
    if (typeof value === 'string') {
        var trimmed = value.trim();
        if (!TWO_DECIMALS.test(trimmed)) {
            throw fail('Amount "' + trimmed + '" is not a number with at most two decimals');
        }
        return Math.round(parseFloat(trimmed) * 100);
    }
    if (typeof value !== 'number' || !isFinite(value)) {
        throw fail('Amount must be a finite number');
    }
    var scaled = value * 100;
    var rounded = Math.round(scaled);
    if (Math.abs(scaled - rounded) > NOISE) {
        throw fail('Amount ' + value + ' has more than two decimals');
    }
    return rounded;
}

function roundToHalalas(value) {
    var number = typeof value === 'string' ? parseFloat(value) : value;
    if (typeof number !== 'number' || !isFinite(number)) {
        throw fail('Amount must be a finite number');
    }
    return Math.round(number * 100);
}

function toAmount(halalas) {
    return Number((halalas / 100).toFixed(2));
}

function format(halalas) {
    var negative = halalas < 0;
    var absolute = Math.abs(halalas);
    var whole = Math.floor(absolute / 100);
    var fraction = absolute % 100;
    return (negative ? '-' : '') + whole + '.' + (fraction < 10 ? '0' : '') + fraction;
}

function formatAmount(value) {
    return format(roundToHalalas(value));
}

function equals(left, right) {
    return toHalalas(left) === toHalalas(right);
}

function ceilDiv(halalas, quantity) {
    if (quantity < 1) {
        throw fail('Quantity must be at least 1');
    }
    return Math.floor((halalas + quantity - 1) / quantity);
}

function isValidAmount(value) {
    try {
        toHalalas(value);
        return true;
    } catch (e) {
        return false;
    }
}

module.exports = {
    toHalalas: toHalalas,
    roundToHalalas: roundToHalalas,
    toAmount: toAmount,
    format: format,
    formatAmount: formatAmount,
    equals: equals,
    ceilDiv: ceilDiv,
    isValidAmount: isValidAmount
};
