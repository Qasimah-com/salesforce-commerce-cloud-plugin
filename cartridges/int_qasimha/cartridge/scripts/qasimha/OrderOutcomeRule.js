'use strict';

var Money = require('./Money');

var STATUS_NAMES = ['Draft', 'New', 'Approved', 'Declined', 'Expired', 'Confirmed', 'FullyFulfilled', 'PartiallyFulfilled',
    'FullyReversed', 'PartiallyReversed', 'Voided', 'Updated', 'AwaitingCheckout', 'Cancelled', 'Settled', 'WrittenOff'];

var CLASSES = {
    Confirmed: 'confirmed',
    FullyFulfilled: 'after_payment',
    PartiallyFulfilled: 'after_payment',
    FullyReversed: 'after_payment',
    PartiallyReversed: 'after_payment',
    Settled: 'after_payment',
    WrittenOff: 'after_payment',
    Declined: 'declined',
    Expired: 'closed',
    Voided: 'closed',
    Cancelled: 'closed',
    Draft: 'open',
    New: 'open',
    Approved: 'open',
    Updated: 'open',
    AwaitingCheckout: 'open'
};

function normaliseStatus(value) {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'number') {
        return STATUS_NAMES[value] || String(value);
    }
    var text = String(value).trim();
    if (/^\d+$/.test(text)) {
        return STATUS_NAMES[parseInt(text, 10)] || text;
    }
    for (var i = 0; i < STATUS_NAMES.length; i++) {
        if (STATUS_NAMES[i].toLowerCase() === text.toLowerCase()) {
            return STATUS_NAMES[i];
        }
    }
    return text;
}

function classify(status) {
    var name = normaliseStatus(status);
    if (name === null) {
        return 'unknown';
    }
    return CLASSES[name] || 'unknown';
}

function evaluate(apiOrder, expected) {
    if (!apiOrder || typeof apiOrder !== 'object') {
        return { paid: false, status: null, reason: 'no_order' };
    }
    var status = normaliseStatus(apiOrder.status);
    var result = { paid: false, status: status, reason: 'status' };
    if (status !== 'Confirmed') {
        return result;
    }
    var reference = expected && expected.reference;
    if (!reference || apiOrder.orderReferenceId !== reference) {
        result.reason = 'reference';
        return result;
    }
    var total = expected.totalAmount;
    if (apiOrder.totalAmount === null || apiOrder.totalAmount === undefined || total === null || total === undefined) {
        result.reason = 'total';
        return result;
    }
    try {
        if (Money.roundToHalalas(apiOrder.totalAmount) !== Money.roundToHalalas(total)) {
            result.reason = 'total';
            return result;
        }
    } catch (e) {
        result.reason = 'total';
        return result;
    }
    result.paid = true;
    result.reason = 'confirmed';
    return result;
}

module.exports = {
    STATUS_NAMES: STATUS_NAMES,
    normaliseStatus: normaliseStatus,
    classify: classify,
    evaluate: evaluate
};
