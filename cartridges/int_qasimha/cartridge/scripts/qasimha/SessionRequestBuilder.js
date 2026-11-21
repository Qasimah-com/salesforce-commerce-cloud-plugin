'use strict';

var Money = require('./Money');

var LIMITS = { name: 500, text: 100, line: 255, email: 255, description: 1000, url: 2048, sku: 255, reference: 255 };

function validationError(field, message) {
    var error = new Error(field + ': ' + message);
    error.name = 'QasimhaValidationError';
    error.field = field;
    return error;
}

function text(value, limit) {
    if (value === null || value === undefined) {
        return '';
    }
    var trimmed = String(value).replace(/\s+/g, ' ').trim();
    return trimmed.length > limit ? trimmed.substring(0, limit) : trimmed;
}

function optional(value, limit) {
    var trimmed = text(value, limit);
    return trimmed === '' ? null : trimmed;
}

function required(field, value, limit) {
    var trimmed = text(value, limit);
    if (trimmed === '') {
        throw validationError(field, 'is required');
    }
    return trimmed;
}

function phone(value) {
    var digits = String(value || '').replace(/\D+/g, '');
    if (digits === '') {
        return '';
    }
    if (digits.indexOf('00') === 0) {
        digits = digits.substring(2);
    }
    if (digits.length === 10 && digits.indexOf('05') === 0) {
        return '+966' + digits.substring(1);
    }
    if (digits.length === 9 && digits.charAt(0) === '5') {
        return '+966' + digits;
    }
    return '+' + digits;
}

function language(locale) {
    return /^ar/i.test(String(locale || '')) ? 'ar' : 'en';
}

function address(field, source, fallbackPhone) {
    if (!source) {
        return null;
    }
    return {
        firstName: required(field + '.firstName', source.firstName, LIMITS.text),
        lastName: required(field + '.lastName', source.lastName, LIMITS.text),
        line1: required(field + '.line1', source.line1, LIMITS.line),
        line2: optional(source.line2, LIMITS.line),
        city: required(field + '.city', source.city, LIMITS.text),
        region: optional(source.region, LIMITS.text),
        postalCode: optional(source.postalCode, 20),
        countryCode: (optional(source.countryCode, 2) || 'SA').toUpperCase(),
        phoneNumber: optional(phone(source.phone || fallbackPhone), 20)
    };
}

function consumer(source) {
    if (!source) {
        throw validationError('consumer', 'is required');
    }
    return {
        firstName: required('consumer.firstName', source.firstName, LIMITS.text),
        lastName: required('consumer.lastName', source.lastName, LIMITS.text),
        phoneNumber: required('consumer.phoneNumber', phone(source.phone), 20),
        email: optional(source.email, LIMITS.email),
        nationalId: null
    };
}

function item(line, index) {
    var field = 'items[' + index + ']';
    var quantity = parseInt(line.quantity, 10);
    if (!(quantity >= 1)) {
        throw validationError(field + '.quantity', 'must be at least 1');
    }
    var gross = Money.roundToHalalas(line.grossPrice);
    if (gross < 0) {
        throw validationError(field + '.totalAmount', 'is negative');
    }
    var unit = Money.ceilDiv(gross, quantity);
    var residual = unit * quantity - gross;
    return {
        request: {
            referenceId: required(field + '.referenceId', line.id, LIMITS.reference),
            name: required(field + '.name', line.name, LIMITS.name),
            type: line.digital ? 'digital' : 'physical',
            sku: optional(line.sku, LIMITS.sku),
            quantity: quantity,
            unitPrice: Money.toAmount(unit),
            totalAmount: Money.toAmount(gross),
            taxAmount: Money.toAmount(Math.max(0, Money.roundToHalalas(line.tax || 0))),
            discountAmount: Money.toAmount(residual),
            imageUrl: optional(line.imageUrl, LIMITS.url)
        },
        halalas: gross
    };
}

function build(snapshot, urls) {
    if (!snapshot || typeof snapshot !== 'object') {
        throw validationError('order', 'is required');
    }
    var lines = Array.isArray(snapshot.lines) ? snapshot.lines : [];
    if (lines.length === 0) {
        throw validationError('items', 'the order has no product lines');
    }
    var items = [];
    var itemsSum = 0;
    var allDigital = true;
    lines.forEach(function (line, index) {
        var built = item(line, index);
        items.push(built.request);
        itemsSum += built.halalas;
        allDigital = allDigital && Boolean(line.digital);
    });

    var total = Money.roundToHalalas(snapshot.totalGross);
    var merchandise = Money.roundToHalalas(snapshot.merchandizeAdjustedGross);
    var shipping = Money.roundToHalalas(snapshot.shippingAdjustedGross || 0);
    var discount = itemsSum - merchandise;
    if (discount < 0) {
        throw validationError('discountAmount', 'the adjusted merchandise total exceeds the sum of the lines');
    }
    if (shipping < 0) {
        throw validationError('shippingAmount', 'is negative');
    }
    var tax = total - itemsSum - shipping + discount;
    if (tax < 0) {
        throw validationError('totalAmount', 'the order totals do not reconcile (total ' + Money.format(total) + ', items ' + Money.format(itemsSum)
            + ', shipping ' + Money.format(shipping) + ', discount ' + Money.format(discount) + ')');
    }
    if (total <= 0) {
        throw validationError('totalAmount', 'must be positive');
    }

    var billingPhone = snapshot.consumer ? snapshot.consumer.phone : null;
    var shippingAddress = address('shippingAddress', snapshot.shippingAddress || snapshot.billingAddress, billingPhone);
    if (!shippingAddress) {
        throw validationError('shippingAddress', 'is required');
    }
    var risk = { orderIsDigital: allDigital };
    if (typeof snapshot.orderCount === 'number' && snapshot.orderCount >= 0) {
        risk.isExistingCustomer = snapshot.orderCount > 0;
        risk.totalOrderCount = snapshot.orderCount;
    }
    if (!urls || !urls.success || !urls.failure) {
        throw validationError('merchantUrl', 'success and failure URLs are required');
    }

    return {
        orderReferenceId: required('orderReferenceId', snapshot.reference, LIMITS.reference),
        totalAmount: Money.toAmount(total),
        taxAmount: Money.toAmount(tax),
        shippingAmount: Money.toAmount(shipping),
        discountAmount: Money.toAmount(discount),
        currencyCode: optional(snapshot.currencyCode, 3) || 'SAR',
        countryCode: 'SA',
        description: optional(snapshot.description, LIMITS.description),
        paymentType: 'pay_by_instalments',
        instalments: 4,
        language: language(snapshot.locale),
        items: items,
        consumer: consumer(snapshot.consumer),
        shippingAddress: shippingAddress,
        billingAddress: address('billingAddress', snapshot.billingAddress, billingPhone),
        riskAssessment: risk,
        merchantUrl: {
            success: String(urls.success),
            failure: String(urls.failure),
            cancel: urls.cancel ? String(urls.cancel) : String(urls.failure)
        }
    };
}

function verifyIdentities(request) {
    var sum = 0;
    request.items.forEach(function (entry, index) {
        var expected = entry.quantity * Money.toHalalas(entry.unitPrice) - Money.toHalalas(entry.discountAmount);
        var actual = Money.toHalalas(entry.totalAmount);
        if (expected !== actual) {
            throw validationError('items[' + index + '].totalAmount', 'must equal quantity x unitPrice - discountAmount');
        }
        sum += actual;
    });
    var expectedTotal = sum + Money.toHalalas(request.taxAmount) + Money.toHalalas(request.shippingAmount)
        - Money.toHalalas(request.discountAmount);
    if (expectedTotal !== Money.toHalalas(request.totalAmount)) {
        throw validationError('totalAmount', 'must equal the sum of item totals + taxAmount + shippingAmount - discountAmount');
    }
    return true;
}

module.exports = {
    build: build,
    verifyIdentities: verifyIdentities,
    phone: phone,
    language: language,
    text: text
};
